# Auto Dealer AI

AI-powered dealership operating platform.

## Initial architecture

- Backend: Python / FastAPI
- Frontend: Next.js / TypeScript
- Database: PostgreSQL
- Cache and background jobs: Redis
- Infrastructure: Docker Compose

## Local development

Start infrastructure:

    docker compose up -d

Start backend:

    cd backend
    python -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn app.main:app --reload

## Local acquisition demo

Use a dedicated local PostgreSQL cluster. Migration 001 creates the cluster role
`dealer_runtime` and needs a migration account with role creation privileges.
Keep the Compose services on a trusted development machine.

From the repository root, start Docker Compose and copy .env.example to .env
if missing. In backend with the virtual environment activated, run

    alembic upgrade head
    export ENVIRONMENT=local
    export LOCAL_DEMO_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
    python -m app.demo
    echo "$LOCAL_DEMO_TOKEN"
    uvicorn app.main:app --reload --host 127.0.0.1

Open http://127.0.0.1:8000/docs and use Authorize with the printed token.
List dealerships, then use the returned ID to save an evaluation. All amounts
are integer USD cents. See [MVP specification](docs/mvp.md) for sample input.
The demo uses one local identity. Never enable it on a shared deployment.

Run `python -m pytest -q` for unit tests or
`TEST_POSTGRES=1 python -m pytest -q` to include integration tests against
the migrated development database. The latter creates and removes test rows.

## Start the full local MVP

With Docker running, Python 3.12 and Node 24+ installed, prepare a fresh checkout once.

    cp -n .env.example .env
    python3 -m venv backend/.venv
    backend/.venv/bin/python -m pip install -r backend/requirements.txt
    npm --prefix frontend ci

For each session run `./scripts/demo.sh` from the repository root. This starts
Compose, migrates the local database, provisions Austin Demo Motors, disables
paid calls and prints a temporary token. Open http://127.0.0.1:3000 and paste
the token. Choose **Sample lots → Honda Accord → Calculate scenarios**.
Expect $1,500 profit. Review, save and reopen from Saved. Ctrl+C stops the
web processes. Run `docker compose stop` to stop the database and Redis.
Use a dedicated local .env and leave frontend Auth0 settings empty for demo.

## Connected mode

Configure an Auth0 SPA with the dashboard origin for callbacks, logout and
web origins, and an RS256 API audience. Set AUTH_ISSUER (https URL with
trailing slash) and AUTH_AUDIENCE in the backend environment. Copy
frontend/.env.example to frontend/.env.local and set the matching domain
(host only), public SPA client ID and audience before building. Run the
backend and frontend separately with ENVIRONMENT=production, Redis and no
demo token. Each signed-in user can create a dealership or redeem a private
24-hour single-use invitation. Share codes only with the intended recipient.

Use a dedicated non-owner, non-superuser PostgreSQL login without BYPASSRLS
and grant it dealer_runtime. Use MIGRATION_DATABASE_URL only in the Alembic
process for the migration owner. Do not use Compose credentials for customers.
Production API requests are capped at 120 per subject per minute.

Optional OpenAI review requires OPENAI_API_KEY, OPENAI_MODEL supporting chat
completions, and positive DAILY_AI_CALLS per dealership. The server sends
risk flags only. Failed calls consume a reservation. This is a request cap,
not dollar accounting. Leave disabled until provider spending controls are set.
VIN decoding sends the entered VIN to NHTSA on demand. Other external vehicle
data is simulated. No bids, purchases or messages are sent.

## Browser test

Run `npm --prefix frontend run build`, then from backend run
`PYTHONPATH=. .venv/bin/python tests/smoke.py` with Chrome installed, the local
database migrated, Auth0 unset and ports 8193 and 3137 free. The test uses a
temporary dealer and cleans up its records.

## Acquisition workspace · migration 003

Restart an older demo with Ctrl+C and `./scripts/demo.sh` so both API and
dashboard use the new version. The launcher applies the migration. Standalone
API users should run `alembic upgrade head` before restarting the API.

1. Select **Vehicle intelligence** to decode a VIN, inspect specifications and
   expand model campaigns. The link to NHTSA opens its VIN-specific lookup.
   The campaign list does not establish applicability or repair status.
2. In **Settings** the owner can save a named fee plan, operating rates,
   minimum ROI and reserve. Start a new evaluation to use saved terms.
   The auction name is a label. Enter fees from your own schedule. Tiered
   schedules require reconfirmation at the recommended bid.
3. In **Analyze**, expand **Fees, repairs & financing**. Fixed charges are
   additive. Transport is base plus miles times rate. Repair scenarios vary
   parts, labor and other repairs together. Holding is days times daily cost.
   Financing assumes the whole purchase at simple APR for the holding period.
   Percentage fees and interest round half up to cents per charge.
4. Maximum bid is the greatest whole cent meeting both the profit and ROI
   thresholds. The risk-adjusted bid treats the reserve as an extra investment
   for both thresholds. Expected profit excludes the reserve. Break-even sale
   equals investment plus selling costs. These are estimates.
5. Review a deal in Analyze and revisit it in **Assistant**. Save snapshots
   and use **Compare** to select two or three of the latest 50. Older
   snapshots show a dash for unavailable fields. Only manual evaluations
   can be recorded as acquired. This creates a permanent inventory record
   linked to the estimate. It does not place a bid, pay or post a ledger entry.

The browser check calls NHTSA with the sample Honda VIN. Use SMOKE_REVERSE=1
for the alternate viewport/theme pass. The harness routes browser API requests
to its isolated backend so the regular local demo can remain open.
