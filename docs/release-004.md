# Market value · local release 004 · 2026-12-26

Base 640afd7, schema 003 unchanged. Tested on macOS, Python 3.12, PostgreSQL
17 and the Next.js production build. All 16 backend tests and both Chrome
passes succeeded. See backend/tests/test_valuation.py, test_acquisition.py
and frontend/smoke.mjs for repeatable checks. One existing Starlette test
client deprecation warning remains.

The [workspace control inventory](release-003.md) applies to this release.
Re-ran the workspace browser checks in both viewport orders (1360×900 and
375×812), light and dark, with keyboard, pointer and touch checks. Demo
owner controls, buyer and viewer restrictions, navigation, team, settings,
inventory, save/reopen, assistant checks, comparison limits and sign-out passed.
The sample Honda returned 24 model campaigns in one pass. In the other the
recall service was unavailable, and specs remained usable. The external
VIN lookup destination was checked without submitting a VIN on that site.

| New control or workflow | Expected and observed in owner browser passes | Result |
| --- | --- | --- |
| Market value tab | Returned to pending rows after visiting Dashboard | Pass |
| Price with comparables | Opened pricing from the current manual deal | Pass |
| Year, model and trim | Manual Honda appeared as subject | Pass |
| Market area | Austin attached to applied evidence | Pass |
| Subject mileage | 50,000 miles used for matching | Pass |
| Price type | Reported sales retained after reload | Pass |
| Add listing | Fourth row added | Pass |
| Remove listing | Fourth row removed | Pass |
| Listing reference | Repeated reference blocked, distinct reference accepted | Pass |
| Observed on | UTC date accepted. Backend tests cover future and stale dates | Pass |
| Listing title | Salvage excluded for clean subject. Correcting title restored eligibility | Pass |
| Mileage | Three nearby readings included. Backend tests cover 20,000-mile boundary | Pass |
| Price | $11,000, $14,600 and $17,000 produced $14,600 median and spread warning | Pass |
| Estimate value | Two matches withheld estimate. Three displayed median and range | Pass |
| Use median as resale | Resale input held $14,600.00 with sale evidence | Pass |
| Save and Review comparables | Reopened from inventory after reload with third reference and sale basis | Pass |
| Edit resale | Prior evidence detached | Pass |

Scope limits remain. The browser harness routes API calls to an isolated
local backend. No live pricing service, managed Auth0 tenant, licensed history
or paid AI responses were verified. Comparables were synthetic test entries.
Physical devices and exhaustive accessibility coverage remain outstanding.
