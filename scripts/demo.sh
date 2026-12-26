#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --wait
cd backend
export ENVIRONMENT=local DAILY_AI_CALLS=0 DAILY_MARKET_CHECKS=0
export LOCAL_DEMO_TOKEN="$(.venv/bin/python -c 'import secrets; print(secrets.token_urlsafe(32))')"
.venv/bin/alembic upgrade head
.venv/bin/python -m app.demo
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
cd ../frontend
echo "Open http://127.0.0.1:3000 and enter this temporary token"
echo "$LOCAL_DEMO_TOKEN"
unset LOCAL_DEMO_TOKEN
node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3000
