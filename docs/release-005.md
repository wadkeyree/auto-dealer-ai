# Acquisition advisor · local release 005 · 2026-12-26

Base 640afd7 plus the local valuation and advisor changes, schema 004. macOS,
Python 3.12, PostgreSQL 17, Next.js production build and headless Chrome.
All 21 backend tests passed with one existing Starlette test client warning.
Production build and both browser passes succeeded. See tests in backend/tests
and frontend/smoke.mjs.

The control inventories in [release 003](release-003.md) and
[release 004](release-004.md) remain applicable. Re-ran the regression suite
with isolated owner, buyer and viewer memberships. Checked desktop 1360×900,
mobile 375×812, both themes, keyboard expansion, touch and pointer input.
The first run disabled paid calls. The reverse run used local fixtures for
both paid providers. The browser exercised the recall outage fallback in both
passes. A separate live sample Honda retry returned 24 campaigns. Campaign
detail expansion was not reverified in this release.

| Control or workflow | Expected and observed | Result |
| --- | --- | --- |
| Market value with providers off | Dealer comparison flow works with disabled message | Pass |
| Odometer and ZIP | 50,000 miles entered, invalid short ZIP blocked | Pass |
| Request retail price and cancellation | Cancel left both fixture attempts available | Pass, simulated |
| Failed provider request | Failure surfaced and counted toward limit | Pass, simulated |
| Successful request | Attached $13,000 without silently replacing the entered price | Pass, simulated |
| Use retail estimate | Resale input changed to $13,000 | Pass, simulated |
| Daily limit | Third request blocked, prior successful result preserved | Pass, simulated |
| Review deal | Dealer median shown with providers off. $14,600 resale flagged above $13,000 fixture | Pass |
| Assistant and Open current deal | Checks remained visible and analyzer reopened | Pass |
| AI commentary | Fixture response displayed separately from calculations | Pass, simulated |
| Save, reload and Review comparables | Reopened the provider benchmark and dealer listings from inventory | Pass, simulated |
| Detach | Removed the saved draft reference from current analysis | Pass |
| Viewer and cross-dealer restrictions | Backend refused unauthorized checks and mismatched quote IDs | Pass |
| Expiration | Backend refused a 25-hour-old check | Pass, backend |
| Live MarketCheck and OpenAI | No credentials or spending authorization | Blocked |
| Managed authentication and licensed history | No connected accounts | Blocked |

No external bids or paid requests were made. Full production, physical device
and accessibility verification remains outstanding.
