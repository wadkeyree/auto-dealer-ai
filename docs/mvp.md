# Acquisition MVP for independent Texas dealers

A buyer deciding whether to pursue a clean or salvage vehicle needs to know
the total investment, projected profit and highest bid that meets a target.
Start with manual estimates. Record the title as a dealer assertion until a
licensed provider verifies it. Never submit a bid in this release.

## Pilot acceptance criteria

1. A signed-in buyer selects an authorized dealership, enters a VIN and
   confirms decoded vehicle details. A provider outage allows manual entry
   with missing information clearly marked.
2. The buyer compares conservative, expected and optimistic resale and repair
   assumptions. Show sources, retrieval dates and unknown costs. Require an
   explicit zero for waived costs. Label AI estimates separately from quotes.
3. The buyer saves multiple estimates per vehicle and can reopen them.
   Viewers can read them. Other dealers cannot discover them by ID or VIN.
4. The acquisition assistant summarizes the calculations, highlights missing
   evidence and asks for review. It has no money movement or bidding tools.

Measure time per evaluation, proportion saved, missing inputs and projected
versus realized profit when sales data becomes available. Establish targets
with pilot dealers. Defer accounting, CRM, marketing and tax workflows.

## Current data model

```mermaid
erDiagram
  DEALERSHIPS ||--o{ MEMBERSHIPS : grants
  DEALERSHIPS ||--o{ VEHICLES : tracks
  VEHICLES ||--o{ EVALUATIONS : has
```

Membership keys combine dealer ID and identity subject. The planned managed
identity adapter must validate issuer, audience, signature and expiry and map
issuer plus subject to an internal identity. Roles stay in PostgreSQL.
Owners and buyers can append evaluations. Viewers can read. Runtime requests
switch to dealer_runtime and set transaction-local identity. RLS restricts
reads to memberships and writes to authorized roles. The local connection
uses the Compose admin account. Before deployment separate migration and
runtime credentials and verify the login cannot bypass RLS.

VIN is unique per dealer. Composite foreign keys prevent cross-dealer links.
Snapshots retain actor, timestamp, title, assumptions and results. Corrections
create new snapshots. VIN validation currently checks format only.

## API contract

FastAPI publishes the executable schema at /openapi.json. All /api/v1 routes
require a bearer token. Missing or invalid credentials return 401.

| Method and path under /api/v1 | Behavior |
| --- | --- |
| GET /dealerships | Current memberships with dealer ID, name and access |
| POST /profit | Preview without saving, omit vin and title |
| POST /dealerships/{dealer_id}/evaluations | Create or reuse vehicle and append snapshot, 201. Viewer 403, nonmember 404 |
| GET /dealerships/{dealer_id}/evaluations | Latest 50 visible snapshots, newest first, empty for outsiders |

Example save body

```json
{"vin":"1HGCM82633A004352","title":"clean","purchase":1000000,
 "auction_fees":50000,"transport":30000,"repairs":80000,"other":40000,
 "selling":20000,"resale":1460000,"target_profit":200000}
```

Amounts are required integer cents from 0 through 100000000000. Invalid
payloads return 422. Investment adds purchase, fees, transport, repairs and
other costs. Profit subtracts investment and selling expenses from resale.
ROI divides profit by investment as a percentage, null for zero investment.
Maximum bid equals purchase plus profit less target, null if negative.
This assumes fixed fees. Requote bid-dependent fees before acting.
The example yields $12,000 invested, $2,400 profit, 20% ROI and a $10,400 ceiling.

## Planned provider and assistant contracts

| Tool | Input | Output |
| --- | --- | --- |
| decode_vin | VIN | Year, make, model and warnings |
| lookup_history | VIN, authorized provider | Title evidence, flags and unavailable fields |
| search_lots | Title, region, budget, cursor | Lots, source IDs, next cursor |
| compare_scenarios | Three named estimates | Calculator outputs per scenario |
| read_evaluations | Dealer and vehicle IDs | Authorized snapshots |

The server supplies identity and checks membership and module entitlement.
Return source, timestamp and simulated status for external data. Use explicit
unavailable, unauthorized and budget-exceeded errors. Log each run and tool
call with actor, dealer, outcome and costs. Reserve budget before paid calls.
Keep provider fees, model usage and billable credits distinct. Start OpenAI
in observe mode with read-only tools and deterministic calculations.

## Engineering backlog in delivery order

- [x] Local database migration, membership policies, VIN reuse, calculation,
  snapshot API and PostgreSQL isolation tests.
- [x] Auth0 SPA adapter, JWT verification, onboarding, invitations, activity log, throttling and CI configuration.
- [x] Responsive Next.js dashboard, manual intake, saved history, clean and salvage examples and scenario comparison.
- [x] NHTSA lookup, sample auction and history providers, read-only risk review and optional OpenAI inspection questions.
- [ ] Connect a real Auth0 tenant and licensed history, auction and valuation providers. Validate freshness and variable fees.
- [ ] Before pilot, test restricted production credentials, provider cost controls, backup restore, secret management, TLS, monitoring and Texas workflows. Deploy to GCP only after review.

## Implemented extensions

POST /dealerships accepts name. POST /dealerships/{id}/invite?access=buyer
(or viewer) returns a single-use code for POST /join. Invitations and activity
both reference dealerships. Activity records onboarding and review outcomes.
GET /lots returns simulated inventory. GET /vin/{vin} calls NHTSA.
POST /scenarios and POST /dealerships/{id}/review accept the save body with
optional description and source (manual or sample). Scenarios use illustrative
resale and repair adjustments shown in the dashboard. They are sensitivity
tests, not market forecasts. The review uses deterministic checks and optional
AI questions. No live auction or licensed history lookup is enabled.

## Workspace API additions · migration 003

Under /api/v1/dealerships/{id}, GET /terms reads defaults and POST /terms
replaces them for owners. GET /inventory lists acquired vehicles and POST
/inventory/{evaluation_id} records one manual acquisition per vehicle for
buyers and owners. Both writes generate activity records.

Estimates accept optional auction, fee_bps, apr_bps, roi_bps, per_mile, daily,
reserve, miles, days, parts, labor and reconditioning. Rates are integer basis
points, amounts are integer cents and durations/distances are whole days/miles.
Results include break_even, risk_bid, auction_total, transport_total,
repair_total, holding and financing. VIN responses include specs and recalls.
Null recalls indicates missing data or an unavailable service. An empty array
means the model search returned no campaigns.

## Dealer-entered market evidence

Authenticated POST /api/v1/valuation accepts vehicle, region, title, mileage,
basis (asking or sold) and 1–20 listings. Each listing has a unique reference,
observed ISO date, title, whole mileage and positive integer price in USD cents.
The server uses the UTC calendar date. Same-title listings within 20,000 miles
and aged 0–90 days inclusive qualify. Exclusions correspond to input order.
For three or more matches the response provides low, median (half cent rounded
up), high, count, wide_spread and as_of. Otherwise price statistics are null.
Market area and subject description are dealer-selected labels. A distinct
reference does not prove that two listings represent different vehicles.

Evaluation saves accept the same optional market object. The API recomputes
the quote and checks the description, title and median against the evaluation
before storing inputs.market and result.valuation in the existing JSONB
snapshot. The calculation endpoint is stateless. Storage uses existing dealer
permissions and tenancy policies. No migration is required.

## Acquisition advisor and pricing contract · schema 004

GET /api/v1/dealerships includes market_enabled. POST
/api/v1/dealerships/{id}/price-check takes a VIN, whole odometer miles and a
five-digit zip string. Buyer or owner required. It returns id, provider,
price in cents, miles, zip and created_at. The UI limits requests to manual
clean-title entries. The lookup endpoint itself only receives vehicle inputs.
Lookup errors include 403 permission, 409 concurrent lookup, 429 daily limit,
502 unusable provider result and 503 disabled. The table price_checks stores
dealer, actor and time for each completed attempt. It uses dealer membership
RLS and append-only runtime permissions.

Pass optional price_check_id to evaluation and review. The server checks
dealer, VIN, source, title and freshness, then reads the price from PostgreSQL.
The evaluation result retains price_check. Review returns assessment with
outcome, net, downside, ceiling, headroom, comparisons and warnings. Comparison
gap is proposed resale less benchmark. Benchmark profit is benchmark less
break-even sale. Deterministic checks run regardless of AI status.

## Inventory work history · schema 005

GET /api/v1/dealerships/{id}/inventory now includes vehicle_id, stage,
age_days, events, open_orders, repair_budget, repair_spend, outstanding,
projected_repairs, expenses, revised_investment, revised_profit and cover_id.
The optional cover_id identifies the first ordered photo for authenticated
thumbnail requests. The original inputs and result remain the acquisition
snapshot.

Under /api/v1/dealerships/{id}/inventory/{vehicle_id}, POST /work appends a
typed event for an owner or buyer. Send revision equal to the current event
count. Stale or conflicting writes return 409. A composite primary key
prevents concurrent writers from recording the same next revision.

| kind | Additional fields |
| --- | --- |
| inspection | inspector, note, outcome (pass or attention), optional base64 report |
| repair | note, estimate in cents |
| complete | order (opening revision), actual in cents |
| expense | note, positive amount in cents |
| ready or reopen | None |

GET /reports/{revision} returns an attachment for dealership members. The
report bytes are excluded from event lists. All writes also append an activity
entry with actor, vehicle and revision in the same transaction.

## Inventory intake extensions · schema 005

Under /api/v1/dealerships/{dealer_id}/inventory, POST to the collection
accepts vin, description, title, acquired (UTC calendar date), purchase,
resale and optional other and repairs in cents. Snapshot and intake share
one transaction. Duplicate stock returns 409 without another snapshot.
GET /importable returns eligible manual evaluations for the dealership.
POST /{evaluation_id} acquires the chosen snapshot at the current time.
POST /demo/load seeds only missing simulated stock for the local demo owner.
The dealership list exposes demo_enabled. All inventory responses include
both sources. Clients must separate sample records from real inventory totals.

## Vehicle studio API · schema 006

All endpoints below are relative to
`/api/v1/dealerships/{dealer_id}/inventory/{vehicle_id}/studio`. Reads
require membership. Writes and generation require buyer or owner access.
Vehicle assets and draft revisions have tenant-scoped row security.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | Studio root | Checklist categories, file metadata, price reference, latest draft and AI availability |
| POST | /assets | Upload one file with name, category and base64 content |
| GET | /assets/{asset_id} | Download an attachment. Use thumbnail=true for photo previews |
| POST | /assets/{asset_id}/remove | Remove one vehicle file permanently |
| POST | /order | Replace ordering with the full array of photo UUIDs. First is cover |
| POST | /generate | Generate template body. Use ai=true for opt-in AI copy |
| POST | /draft | Append an editable snapshot. An obsolete revision returns 409 |

Listing inputs include channel, integer price in cents, whole mileage,
features and disclosures. Draft saves also require body and current revision
(zero for the first save). The cover follows the current gallery order.
Uploaded assets are separate from inspection report attachments. Activity
records track uploads, removals, reorders, generations and saves.

## CRM contract · schema 007

Use /api/v1/dealerships/{dealer_id}/crm. Reads require membership. Writes
require owner or buyer access. Customers, leads and lead events use PostgreSQL
row-level security. Only manual inventory vehicles within the selected
dealership are eligible. Each change writes an audit entry without customer
contact details in activity metadata.

| Method | Suffix | Behavior |
| --- | --- | --- |
| GET | CRM root | All customer profiles and leads with per-lead event history, newest first |
| POST | /leads | Customer UUID or contact object, source, optional vehicle_id and note. Returns selected lead UUID and pipeline |
| POST | /customers/{id} | Replace contact fields with version and contact |
| POST | /leads/{id} | Append a versioned stage, contact, schedule, cancel or complete event |

Lead and customer versions are independent. A stale update returns 409.
Contact uniqueness uses normalized US phone and case-insensitive email within
a dealership. Calendar entries require a future offset-aware instant. Open
visits and test drives cannot overlap for the same customer or vehicle.
Complete and cancel target the opening event ID. Lead changes serialize
within each dealership so concurrent schedulers check committed work.

## Sales and buyer orders · schema 008

Under /api/v1/dealerships/{dealer_id}/sales, GET returns dealership orders
and template availability. POST /preview calculates without recording a deal.
POST to the collection saves a draft snapshot. POST /{deal_id}/status takes
action (reserve, cancel, complete) and confirmed=true. GET /{deal_id}/title-form
returns a partially populated attachment if the local template is available.
Members can read, owners and buyers may create, reserve and cancel, and only
owners may complete. The database prevents conflicting reservations and sales
on a vehicle or lead. Work changes require releasing a reservation first.

Money is integer USD cents and the rate is in basis points. Months zero means
cash. Tax is 6.25% of max(0, price minus eligible allowance), rounded half up.
Total before credits adds tax, processing fee and government fees to price.
Net equity is allowance minus payoff. Balance subtracts net equity and down
payment from total. Fixed payment uses monthly APR/12 amortization, with a
separate zero-interest case. Gross profit uses sale price plus documentation
fee and trade valuation less allowance, final investment and selling costs.
The original projection stays frozen. Draft totals are immutable. Revisions
are made by replacing an open order with a new draft.

Completion is an internal record of a verified external transaction. It
does not handle money, signatures, trade vehicle intake, tax remittance,
formal lending disclosures. The selected lead is marked Won.

## Accounting · schema 009

Owner-only GET /api/v1/dealerships/{dealer_id}/accounting combines completed
order snapshots with immutable cash records. Each sale recognizes revenue,
the difference between trade value and allowance, trade inventory, investment,
selling cost and the associated clearing balances on its UTC completion day.
POST accepts a unique id, day, category, positive integer cents, memo and a
deal_id for settlements. A dealer lock serializes balance checks. POST
/{entry_id}/reverse offsets a manual entry on its original day exactly once.
Reversals remain visible and cancel the original from gross cash flows.
The browser calculates period totals from the full journal. Suitable for
small dealerships. No opening balance import, period locks or bank sync.

## Inventory assets · schema 010

Accounting POST requires vehicle_id for inventory payments and excludes
deal_id for these categories. GET returns manual vehicles keyed by ID,
with acquisition date, paid total, original estimates and completed sale
results. Owner accounting reads and writes share the sales completion
lock. A sale cannot complete below the net paid inventory cost. Payments
debit Vehicle inventory and credit Cash. Completion credits that inventory,
debits the full vehicle cost and leaves only unpaid investment plus selling
costs due. Historical orders without inventory payments retain their totals.
