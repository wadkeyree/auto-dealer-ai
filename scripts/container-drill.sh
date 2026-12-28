#!/usr/bin/env bash
# Run only the local verification images on an isolated Docker network.
set -euo pipefail
name="dealer-check-$$"
net=$(docker network create --internal "$name")
services=()
cleanup(){
  for id in "${services[@]}"; do docker stop -t 3 "$id" >/dev/null || true; done
  docker network rm "$net" >/dev/null
}
trap cleanup EXIT
start_service(){
  local id
  id=$(docker run --rm -d --network "$net" "$@")
  services+=("$id")
}
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
app_password="$(openssl rand -hex 24)"
start_service --network-alias db -e POSTGRES_PASSWORD postgres:17-alpine
db=${services[0]}
start_service --network-alias cache redis:7-alpine
for attempt in {1..40}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
export MIGRATION_DATABASE_URL="postgresql+psycopg://postgres:$POSTGRES_PASSWORD@db/postgres"
docker run --rm --network "$net" -e MIGRATION_DATABASE_URL auto-dealer-api:verify alembic upgrade head
unset MIGRATION_DATABASE_URL
printf "CREATE ROLE dealer_app LOGIN NOINHERIT PASSWORD '%s'; GRANT dealer_runtime TO dealer_app;\n" "$app_password" |
  docker exec -i "$db" psql -v ON_ERROR_STOP=1 -U postgres
export DATABASE_URL="postgresql+psycopg://dealer_app:$app_password@db/postgres"
start_service --network-alias api -e DATABASE_URL -e REDIS_URL=redis://cache:6379/0 \
  -e AUTH_ISSUER=https://issuer.example/ -e AUTH_AUDIENCE=dealer auto-dealer-api:verify
start_service -e API_ORIGIN=http://api:8000 auto-dealer-web:verify
docker exec -i "${services[3]}" node <<'JS'
const req=async (url,status)=>{
 for(let i=0;i<30;i++){
  try {
    const r=await fetch(url)
    if(r.status===status)return await r.text()
  } catch{}
  await new Promise(r=>setTimeout(r,500))
 }
 throw Error("Missing expected status "+status+" at "+url)
}
;(async()=>{
 await req("http://api:8000/ready",200)
 await req("http://127.0.0.1:3000/",200)
 await req("http://127.0.0.1:3000/api/v1/dealerships",401)
 const result=await req("http://127.0.0.1:3000/api/v1/showroom/00000000-0000-0000-0000-000000000000",200)
 if(result!=="[]")throw Error("Unexpected public data")
 console.log("Container readiness, sign-in boundary and showroom proxy passed.")
})()
JS
