#!/usr/bin/env bash
# Exercise a clean migration and a logical restore with synthetic rows only.
set -euo pipefail
cd "$(dirname "$0")/../backend"
export POSTGRES_PASSWORD="$(.venv/bin/python -c 'import secrets; print(secrets.token_hex(24))')"
container=$(docker run --rm --detach -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
trap 'docker stop "$container" >/dev/null' EXIT
for attempt in {1..40}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
port=$(docker port "$container" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql+psycopg://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/postgres"
export MIGRATION_DATABASE_URL="$DATABASE_URL"
.venv/bin/alembic upgrade head
docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
CREATE ROLE dealer_app LOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS;
GRANT dealer_runtime TO dealer_app;
CREATE DATABASE restored;
SELECT set_config('app.subject','drill:owner',false);
SELECT new_dealer('Restore fixture');
INSERT INTO cash_entries(dealer_id,id,day,category,cents,memo)
SELECT id,gen_random_uuid(),current_date,'Rent',12500,'Fixture payment' FROM dealerships;
INSERT INTO bank_lines(dealer_id,reference,day,description,cents,entry_id)
SELECT dealer_id,'restore-test',day,'Fixture statement',-12500,id FROM cash_entries;
SQL
docker exec "$container" pg_dump -Fc -U postgres postgres |
  docker exec -i "$container" pg_restore --exit-on-error -U postgres -d restored
docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U dealer_app -d restored <<'SQL'
BEGIN;
SET LOCAL ROLE dealer_runtime;
SELECT set_config('app.subject','drill:owner',true);
DO $$ BEGIN
  IF (SELECT count(*) FROM dealerships WHERE name='Restore fixture') <> 1
    THEN RAISE EXCEPTION 'Restore failed'; END IF;
END $$;
SELECT set_config('app.subject','drill:other',true);
DO $$ BEGIN
  IF EXISTS (SELECT FROM dealerships) THEN RAISE EXCEPTION 'Isolation failed'; END IF;
END $$;
ROLLBACK;
SQL
printf "ALTER ROLE dealer_app PASSWORD '%s';\n" "$POSTGRES_PASSWORD" | docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U postgres
unset MIGRATION_DATABASE_URL
export DATABASE_URL="postgresql+psycopg://dealer_app:$POSTGRES_PASSWORD@127.0.0.1:$port/restored"
export ENVIRONMENT=production AUTH_ISSUER=https://issuer.example/ AUTH_AUDIENCE=drill
export LOCAL_DEMO_TOKEN= DAILY_AI_CALLS=0 DAILY_MARKET_CHECKS=0 REDIS_URL=redis://127.0.0.1:6379/0
.venv/bin/python - <<'PYTHON'
from uuid import uuid4
from fastapi.testclient import TestClient
from app.serve import app
from app.auth import identity

client = TestClient(app)
ready = client.get("/ready")
assert ready.status_code == 200 and ready.headers["X-Request-ID"]
assert client.get("/api/v1/dealerships").status_code == 401
app.dependency_overrides[identity] = lambda: "drill:owner"
dealer, = client.get("/api/v1/dealerships").json()
base = "/api/v1/dealerships/"+dealer["id"]
report = client.get(base+"/accounting").json()
assert report["entries"][0]["lines"]["Cash"] == -12500
assert report["bank"][0]["entry_id"] == report["entries"][0]["id"]
for route in ("operations", "titles", "catalog", "team", "usage", "compliance", "inventory", "crm", "sales"):
    assert client.get(base+"/"+route).status_code==200, route
data = dict(id=str(uuid4()),category="Utilities",day=report["today"],memo="Drill",cents=100)
assert client.post(base+"/accounting",json=data).status_code==200
app.dependency_overrides[identity] = lambda: "drill:other"
assert client.get(base+"/accounting").status_code==404
PYTHON
echo "Synthetic restore, restricted-role isolation and runtime readiness passed."
