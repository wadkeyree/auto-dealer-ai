#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -t auto-dealer-api:verify backend
docker build -t auto-dealer-web:verify \
 --build-arg NEXT_PUBLIC_AUTH0_DOMAIN=issuer.example \
 --build-arg NEXT_PUBLIC_AUTH0_CLIENT_ID=fixture \
 --build-arg NEXT_PUBLIC_AUTH0_AUDIENCE=dealer \
 --build-arg API_ORIGIN=http://api:8000 frontend
./scripts/container-drill.sh
