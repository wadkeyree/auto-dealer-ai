# Auto Dealer AI launch status

**Local release candidate only. Do not onboard real customers yet.** See
[the verification report](release-025.md) for the tested scope.

## Reproduce local verification

Use a local, disposable database. Never point the test harness or demo
at production. Install Python 3.12 dependencies from backend/requirements.txt
with backend/constraints.txt in backend/.venv, then run the following from
the project root with the local environment configured.

```sh
docker compose up -d --wait
(cd backend && .venv/bin/alembic upgrade head && TEST_POSTGRES=1 .venv/bin/python -m pytest -q)
(cd frontend && npm ci && npm run build)
(cd backend && PYTHONPATH=. .venv/bin/python tests/smoke.py)
(cd backend && SMOKE_REVERSE=1 PYTHONPATH=. .venv/bin/python tests/smoke.py)
./scripts/restore-drill.sh
./scripts/build-drill.sh
```

Browser runs require Chrome and ports 3137 and 8193. Set SMOKE_FIXTURE_VIN=1
to isolate them from public NHTSA availability. The reverse run substitutes
test responses for paid providers. The build drill creates local images
tagged verify with dummy public sign-in parameters. It runs the full stack
inside a disposable network without publishing ports. Never promote these
fixture images to production.

## Staging requirements

1. Provision separate staging and production projects, approved domain,
   private PostgreSQL and Redis, encrypted storage and backups, TLS,
   restricted service identities, and a secret store. Never expose database
   ports or use development Compose credentials. Keep customer data out of
   staging. The database currently stores documents directly.
2. Use a dedicated PostgreSQL cluster. Migration 001 creates a cluster role
   named dealer_runtime. Run Alembic once as the migration owner with
   MIGRATION_DATABASE_URL. Provision a dedicated NOINHERIT login with
   membership in dealer_runtime, no table ownership, no superuser, database
   creation, role creation or BYPASSRLS privileges. Keep the migration login
   separate. Inspect the migration plan and take a restorable snapshot first.
3. Build backend/Dockerfile from backend. The runtime uses DATABASE_URL,
   REDIS_URL, ENVIRONMENT=production, AUTH_ISSUER and AUTH_AUDIENCE.
   Omit LOCAL_DEMO_TOKEN and MIGRATION_DATABASE_URL. Use port 8000.
   Optionally mount an approved blank 130-U template at /srv/Form-130-U.pdf
   read-only. The build excludes the owner's PDF, local environment and Git.
4. Build frontend/Dockerfile from frontend. Supply NEXT_PUBLIC_AUTH0_DOMAIN,
   NEXT_PUBLIC_AUTH0_CLIENT_ID, NEXT_PUBLIC_AUTH0_AUDIENCE and API_ORIGIN as
   build arguments. Only use public identity metadata and a private API
   origin without credentials. Match API_ORIGIN at runtime. Use port 3000.
   Configure managed sign-in callbacks and logout for the exact HTTPS site.
   Verify sign-in, token expiry, revocation, all three roles, cross-tenant
   denial and sign-out with separate staging accounts.
5. Route public traffic through a trusted ingress. Set upload/body limits,
   IP-aware rate limits and spam protection. Verify forwarding behavior
   before enabling anonymous inquiries. The API may see the frontend proxy
   address shared by all showroom visitors. Scan uploads, review retention
   and deletion, restrict diagnostics and test abuse handling before launch.
6. Monitor /health for process health and /ready for dependencies. Collect
   production request ID, route template, status and latency logs. Verify
   log redaction, alert destinations, error handling, support escalation,
   real backup retention and restoration to a separate project. Load-test
   representative dealer data and concurrent users. Large journals, photo
   galleries and audit history need sizing and pagination review.
7. Test the launch build with explicitly approved synthetic staging records.
   Rehearse rollback to a compatible prior image. If schema recovery is
   necessary, restore the pre-release backup to a separate database and
   reconcile writes before changing traffic. Avoid destructive downgrades.

## Release decisions still open

- Confirm privacy notice, document retention, account verification, support,
  incident response, dealer workflows, title forms and tax/accounting review
  with appropriate reviewers. The Texas workflow uses limited assumptions.
  A jurisdiction field in reminders does not add state sales rules.
- Validate professional review of historical trades, prior payments,
  cash opening balances and adjustment policy. CSV matching covers one
  cash account and one-to-one matches. There is no live bank connector.
- Current identity, OpenAI and MarketCheck adapters need authorized staging
  credentials, quotas and charge verification. Other licensed feeds,
  direct marketplace posting, email/SMS delivery, financing and payments
  still require provider selection and integration work.
- Approve actual product pricing, entitlement rules, processor and refund
  policies before implementing paid subscriptions, metered invoices and
  credit recharges. Request counters do not constitute a billing system.
- Nationwide forms and state logic, external developer/marketplace access
  and consolidated multi-location reporting remain expansion work.
  Dealership switching already isolates records per dealership.

No external deployment, customer communication, bid or money movement is
part of the verification procedure.
