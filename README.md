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
   can be imported from Saved. This creates a permanent inventory record
   linked to the estimate. It does not place a bid, pay or post a ledger entry.

The browser check calls NHTSA with the sample Honda VIN. Use SMOKE_REVERSE=1
for the alternate viewport/theme pass. The harness routes browser API requests
to its isolated backend so the regular local demo can remain open.

## Market value

Open a vehicle in **Analyze**, enter its VIN and reported title, then choose
**Price with comparables**. Select your own matches for year, model, trim,
condition and local market. Enter a distinct listing reference for each vehicle.
Use either asking prices or dealer-reported sales throughout one comparison.
No pricing feed is connected. The application does not verify references,
geography, condition or sale status. Avoid customer details in references.

**Estimate value** checks title, mileage and date. The median appears when
at least three listings qualify. A wide spread flags a range greater than
25% of the median. This is a sample statistic with no automatic mileage or
condition adjustment. **Use median as resale** replaces the description and
resale in the current evaluation. **Save** in Analyze stores the applied
listings and estimate with that snapshot. **Review comparables** reopens them.
Edits to the comparison panel need another estimate and application to replace
previously applied evidence. Changing VIN, description, title or resale detaches
the previous evidence. Recheck aging listings before saving a new snapshot.

## Retail predictions and acquisition review · schema 004

Restart the demo to apply migration 004. For standalone services run
`alembic upgrade head` from backend with the virtual environment active.
The local demo launcher explicitly disables both paid providers.

1. In Analyze, enter a manual clean-title VIN. Open Market value. A configured
   buyer or owner can enter mileage and US ZIP and confirm a MarketCheck
   request. Only the VIN, mileage, ZIP and independent dealer type go to
   the provider. A successful prediction attaches to the current draft.
2. Use retail estimate replaces expected resale. You can instead keep your
   own resale or apply a dealer median and compare it against the prediction.
   Detach removes the benchmark and leaves the current resale amount intact.
3. Review deal reports expected and downside profit, available room below
   the risk-adjusted ceiling, resale gaps and net profit at each benchmark.
   A negative headroom means the purchase exceeds the ceiling. Missing or
   stale data, asking prices and wide spreads trigger warnings. No automatic
   bids or payments are possible.
4. Save to retain evidence. Predictions are bound to dealership and VIN.
   After 24 hours, request a new prediction or detach the old one before
   another save or review. Original snapshots remain unchanged.

### Connected configuration

Use an authorized [MarketCheck Price US Base API](https://docs.marketcheck.com/docs/api/cars/market-insights/marketcheck-price)
account with permission to store prediction snapshots. Configure
MARKETCHECK_API_KEY and a positive DAILY_MARKET_CHECKS in the backend environment
only. Start a connected backend separately from the demo launcher. Enable
provider-side billing limits before use. The lookup cap counts committed
attempts per dealership per UTC day, including unsuccessful provider responses.
It does not cap total account spending across dealerships or cover process
crashes or database failures. Keep provider URLs out of logs because the
MarketCheck API uses a query-string key. Do not put keys in frontend files.

AI commentary uses the existing optional OpenAI configuration. Only derived
flags, outcome text and benchmark categories are included. Financial numbers
are calculated on the backend. Review still works with both providers off.

### Browser verification

The regular smoke run disables paid integrations. SMOKE_REVERSE=1 additionally
starts a test-only fixture server that replaces both paid calls with local
functions. Public VIN and model recall lookups still use NHTSA.

## Inventory, inspections and repairs · migration 005

Restart the demo with `./scripts/demo.sh` to migrate. For standalone use,
run `alembic upgrade head` from backend before restarting FastAPI.

The workspace opens on **Inventory** after sign-in and when you switch
dealerships. Use the sidebar (or **Menu** on smaller screens) to open
**Dashboard**, start a new evaluation or switch workflows. Team, theme
and sign-out controls are at the bottom of the menu.

Owners and buyers can choose **Add vehicle** to
record an existing vehicle and its original acquisition date, or **Import
from acquisition** to select a saved manual deal. The import list excludes
vehicles already in stock and includes eligible snapshots beyond the latest
50. Direct entry saves a snapshot with zero selling costs and target profit.
Dates are recorded in UTC. Both paths require confirmation.

The local demo owner can choose **Load demo inventory** once to create four
simulated vehicles at different workflow stages. Use **Demo inventory** to
return to those vehicles and **My inventory** for real stock. Sample records
persist in the same local dealership, are labeled in Saved and excluded from
the real dashboard vehicle count. Loading again through the API skips existing
sample VINs and preserves their work history.

1. Search by VIN or description, filter by stage and sort by intake date
   or projected profit. Select the vehicle name or **Manage vehicle** to
   open its work history. **Files** opens documents, photos and the listing.
   **Evaluation** opens the original analysis. Owners and buyers can choose
   **Start sale** on an unreserved, sale-ready vehicle in **My inventory**
   to open a new order with that vehicle selected. Days in stock count full
   elapsed days since intake.
2. Record inspection findings, inspector and outcome. Optionally attach one
   PDF per inspection (5 MiB maximum). Reports are stored in PostgreSQL and
   downloaded separately by dealership members. Use trusted test documents
   only. Format markers and size are checked, but files are not malware
   scanned. Add scanning and a retention policy before customer deployment.
3. Add repair orders with estimates. Enter actual costs to complete each
   order. Record expenses only for additional costs outside the original
   assumptions and the repair orders. Entries are permanent. Refresh to
   resolve a concurrent edit and review changes before resubmitting.
4. Record a passing inspection after the final repair, then confirm **Mark
   ready for sale**. Reopening requires a fresh inspection. This is an
   internal workflow status. It does not certify mechanical safety, title
   eligibility or regulatory compliance.

Before sign-off, revised investment replaces the original repair allowance
with the larger of that allowance or completed repairs plus open estimates.
At sign-off it replaces the allowance with completed repair costs alone.
Additional expenses increase investment in either stage. The original sale,
selling costs, financing and holding assumptions remain unchanged. Revised
profit is a projection. This module does not post accounting journal entries.

## Documents, photos and listing drafts · migration 006

After pulling this version, run
`backend/.venv/bin/python -m pip install -r backend/requirements.txt` from
the project root to install Pillow. Restart `./scripts/demo.sh` to apply
migration 006. For standalone use run `alembic upgrade head` in backend.

Choose **Inventory → Manage vehicle → Documents, photos & listing**.

- Documents accepts trusted PDFs up to 5 MiB each. Missing categories are
  reminders, not legal requirements. An existing inspection PDF is indicated
  in the checklist and remains available in vehicle history.
- Photos accepts still JPEG, PNG and WebP files up to 5 MiB and 24 megapixels
  per photo. The server corrects orientation, drops metadata and stores a
  resized JPEG (up to 2400 px) and thumbnail. Keep originals separately.
  Uploads in a batch share one category. Successful files stay saved if a
  later file fails. Reorder with drag and drop or arrows. The first photo
  becomes the cover. Owners and buyers can permanently remove uploaded files.
- Listing uses a saved comparison median, saved provider estimate or original
  expected resale as a starting point. Check its date and verify the current
  market. Enter mileage, asking price, confirmed features and disclosures.
  Generate channel-specific copy or write your own, edit, review and save.
  The preview assembles the vehicle description, reported title, price,
  mileage, body and disclosures. Copy saved listing copies text only.
  Save before navigating away. No external ads are published.

Viewers have read-only access to the vehicle's files and saved draft.
Documents and photos are stored in PostgreSQL (40 of each per vehicle).
Use trusted local test files. PDF checks cover file size and format markers,
not malware or authenticity. Before handling sensitive customer files,
implement scanning, retention, storage quotas and request size limits.

Optional AI drafting is available for manual vehicles in connected mode.
It uses the existing OpenAI settings and shares the acquisition review's
daily call allowance. The confirmation covers sending vehicle description,
title, channel and features. Keep sensitive details out of those fields.
Photos and documents are not submitted. Review generated claims before use.
The template path works without a paid account.

## Customer relationships and sales pipeline · migration 007

Restart the demo with `./scripts/demo.sh`. For a standalone backend apply
`alembic upgrade head` before restarting the API. Use fictional customer
details in the shared local demo.

- Open **CRM → New lead**. Enter a name and US phone number or email, or
  select an existing customer. Each customer can have multiple leads. Contact
  edits affect all leads for that customer.
- Select a source, an optional vehicle and the initial inquiry. Only manual
  inventory is available. Use **Pipeline** to search by contact details,
  vehicle or source and narrow results by stage.
- Open a lead to record interactions or update its vehicle and stage.
  Owners and buyers can edit. Viewers can read customer records and history.
- **Schedule** lists open work in chronological order. Enter times in the
  browser's displayed time zone. Visits and test drives reserve 30 minutes
  for the customer and selected vehicle. Test drives require a vehicle.
  Follow-ups are reminders and do not reserve appointment slots.
- Complete or cancel outstanding work before closing a lead or changing its
  vehicle. To reschedule, cancel the old item and schedule a new one.
  Selecting an active stage reopens a closed lead. Won and Lost have no
  effect on stock, payments or bookkeeping.

CRM records are internal. Logging email or SMS does not send anything.
No calendar sync or outbound reminders run. Do not store sensitive identity,
credit or bank information in notes. Each dealer's pipeline currently loads
in full. Add pagination and validate retention and access policies before
large-scale deployment.

## Sales and buyer orders · migration 008

For an existing installation, run
`backend/.venv/bin/python -m pip install -r backend/requirements.txt`
and restart `./scripts/demo.sh`. Standalone API installations need
`alembic upgrade head` from backend.

1. Add a manual inventory vehicle and a CRM lead for that vehicle, or a lead
   without a selected vehicle. Simulated stock is excluded.
2. Choose **Sales → New deal**. Enter price, separately stated document
   processing and government fees, down payment, and optional trade and loan
   details. Confirm final investment and selling costs. Check all values.
3. **Calculate order** previews a cash balance or estimated financing payment.
   **Save buyer order** records a snapshot. To revise terms, cancel the order
   and create a replacement. Print the buyer-facing review copy from a saved
   order. Dealer cost and margin sections are hidden in print.
4. Owners and buyers may reserve a signed-off vehicle or cancel an open order.
   Cancel the reservation before adding new inspection work. Resolve open
   tasks on the lead. Only an owner may complete a sale. Verify payment,
   financing, costs, required disclosures and paperwork separately first.
5. Completion removes the vehicle from active inventory, marks the selected
   lead Won and cancels competing drafts for that vehicle or lead. Completed
   snapshots remain in Sales. Enter a received trade as a separate inventory
   vehicle. No funds, title filings, lender applications or accounting entries
   are transmitted. Review other leads for the vehicle separately.

The estimate covers standard Texas retail dealer sales. It applies 6.25% to
the nonnegative difference between sales price and an eligible trade allowance.
Only use this field for a qualifying trade transferred directly to the seller
in the same transaction. Separately stated processing and government fees are
entered outside the tax base. There is no automatic fee schedule. Special
tax cases, exemptions, rebates, leases, penalties and separate add-ons need
independent review. See the Texas Comptroller's
[dealer sales guide](https://comptroller.texas.gov/taxes/publications/96-254/mv-sales.php),
[trade-in rules](https://comptroller.texas.gov/taxes/publications/96-254/trade-ins.php)
and [consideration definitions](https://comptroller.texas.gov/taxes/publications/96-254/glossary.php).

Optional local template: place a trusted blank fillable Form-130-U.pdf at
the repository root before starting the backend. The original stays local.
The download prepopulates VIN, buyer name and contact data, trade description
and selected tax fields. Verify the current edition, field alignment and all
amounts. No signatures are added. The buyer order and PDF are partial drafts
for professional review, not final contracts or filing-ready documents.

## Accounting · migration 009

Restart the local stack with `./scripts/demo.sh`. Select an owner dealership
and open **Accounting**. Existing and new completed sales appear once in the
journal. Verify the finalized costs in Sales before completing an order.

- Record deposit and funding receipts under **Sale receipts pending**. Choose
  the VIN and enter partial or full payments. For deposits received before
  completion this MVP only supports recording them as of completion or later.
- Use **Deal costs due** for final investment and selling payments. Use the
  corresponding payable for tax, government fees and trade payoff. These
  entries settle balances without changing profit again.
- Use overhead categories for unrelated expenses. Owner contributions and
  draws affect cash and equity. To correct a manual entry, expand the
  journal row and reverse it, then post the replacement.
- Filter by inclusive UTC dates and export the displayed journal as CSV.
  Cash starts at zero and reflects only recorded movements.

This is an internal sales and cash journal. It does not reconcile a bank
feed automatically. Trade resale tracking requires migration 017.
Keep external records for these items. No money moves or filings occur.

## Inventory assets and vehicle profit · migration 010

1. In **Accounting → Record cash**, choose **Inventory purchase**,
   **Inventory repairs** or **Inventory fees**, select the VIN and enter
   the amount actually paid. Use a UTC date from intake through today.
   Sample vehicles are excluded. Work logs and estimates never create
   payments automatically.
2. Expand a VIN under **Inventory and vehicle profit** to review paid
   costs against the original projection. Reverse any errors before sale.
3. In **Sales**, enter the full verified investment, including payments
   already recorded. Completion locks those payments, removes the paid
   asset and reduces **Deal costs due** by the same amount. Settle only
   the remainder. Completed sales show gross profit before general overhead.
4. The balance sheet and inventory use **Through date**. The profit
   comparison, cash flow and journal use both dates. This internal
   balance sheet covers recorded accounts. Unpaid pre-sale costs, opening
   balances and bank reconciliation require separate tracking.

## Operations and publishing · migrations 011–014

- **Accounting** accepts one UTF-8 bank CSV with columns
  `date,reference,description,amount`. Dates use YYYY-MM-DD, references
  must be unique and payments use negative dollars. Import up to 1,000
  rows at a time. Matching links equal signed amounts without moving cash.
  Unmatch before reversing. The comparison covers all activity for a single
  cash account starting at zero. Export sale tax detail for the period and
  a trial balance through its end date for accountant review.
- **Showroom** lets owners publish the displayed saved ad and cover photo
  of a ready manual vehicle at `/showroom/{dealer_id}`. Review all fields
  and photo permissions first. Republishing updates the snapshot.
  Reserving, completing or reopening withdraws the listing. Incoming
  questions stay private until reviewed in the inbox. An owner can convert
  a new contact into a CRM lead. No outbound communication is sent.
- **CRM** summarizes conversion by source and schedules confirmed internal
  follow-ups for up to 50 open leads at a time. Editable message drafts
  stay in the browser.
- **Titles** tracks submissions and corrections. Buyers can submit records.
  Owners can review and record transfers after sale. Submitted files are
  retained. This tracks internal decisions only.
- **Operations** is owner-only. Enable rules individually. A confirmation
  schedules a follow-up, matches a transaction or submits a title for review.
  The model can summarize aggregate counts and has no action permissions.
- **Photos** includes optional owner-only observations when
  ENABLE_PHOTO_REVIEW=true and AI credits are configured. A confirmed request
  sends the selected JPEG and category to the configured OpenAI model.
  Choose a model with image support. Never submit sensitive material.
  Confirm estimates with a mechanic before entering repair costs.

Use `uvicorn app.serve:app` from backend for production preflight. This
requires a dedicated NOINHERIT login granted dealer_runtime, a managed
issuer and audience, Redis and a migrated schema. Keep migration credentials
out of the runtime. Check /ready separately from /health. The local demo
uses app.main. With Docker and local Redis available, run
`./scripts/restore-drill.sh` to test a clean migration, synthetic backup,
restore and restricted-role isolation in a disposable PostgreSQL 17 container.

## Team access and usage · migrations 015–016

Under **Team → Manage staff and invitations**, owners can promote a viewer
to buyer, demote a buyer, remove staff access or revoke unused invitations.
Changes apply to subsequent API requests. Owner transfer is unavailable.

Under **Settings → Provider usage and limits**, owners can lower daily
request caps. Enter zero to disable a service and clear the input to
restore the platform default. AI uses Redis counters, market checks use
committed lookup history. Token counts reflect usage returned with
successful provider responses. These metrics are independent of invoicing.
Keep provider-side billing limits enabled.

## Received trades, compliance and opportunities

**Accounting → Trade inventory** lists received vehicles. Enter an
acquisition for the same VIN with the trade valuation as purchase price.
Record only new payments for repairs and fees. On a new resale, the system
credits the matching trade value and reduces costs payable. It rejects
duplicate incoming VINs already in dealer inventory. Prior completed orders
are unchanged. Historical resales require separate reconciliation.

**Operations → Licenses and compliance reminders** tracks owner-entered
dates across jurisdictions. Enter a person, review the overdue count and
close each item with a reference or cancellation reason. Closed history
and the latest 200 activity events are available on the same screen.
Reporting deadlines are manual. Sales calculations remain Texas-specific.

**Opportunities** accepts up to 250 dealer-authorized vehicle rows from
the downloadable template. Enter complete fixed USD costs, including any
holding and financing assumptions. Results rank conservative profit less
reserve. Select one row to review and explicitly save in Analyze.

## Production status

See [launch status and staging runbook](docs/launch.md) for image builds,
restore testing, deployment settings and outstanding release decisions.
