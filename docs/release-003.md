# Acquisition workspace · schema 003 · 2026-12-26

Local verification on macOS with PostgreSQL 17, FastAPI, a Next.js production
build and headless Chrome. The repository has no committed release identifier.
Nine backend tests passed. The production build passed. Both browser passes
completed with temporary dealerships and no uncaught page errors. The tests
routed requests to a separate local API on port 8193. They did not replace the
running demo or verify a deployed environment.

Evidence is reproducible in frontend/smoke.mjs, backend/tests/smoke.py and
backend/tests/test_acquisition.py. Chrome used 1360 × 900 and 375 × 812 with
the initial viewport reversed on pass two. The tests used both themes,
pointer input, keyboard expansion and a touch tap. Owner unless specified.

| Control or workflow | Expected and observed | Result |
| --- | --- | --- |
| Demo token, Open workspace, sign out | Token opens dashboard. Logout returns to token input | Pass |
| Dashboard and projection rows | Empty state then manual deal opens with saved buyer fee | Pass |
| Dealership selector | Owner, buyer and viewer workspaces switch | Pass |
| Team and Create dealership | Created isolated dealer with matching heading | Pass |
| Invite buyer | Single-use code generated | Pass |
| Invite viewer, Join by code | Code redeemed, repeat rejected. Existing owner retains membership | Pass |
| Theme | Dark class toggled and removed. No horizontal page overflow at checked width | Pass |
| New evaluation | Clears VIN, disables decode and applies saved defaults | Pass |
| Vehicle intelligence and Decode | Simulated 503 followed by live Honda retry, engine J30A4 | Pass |
| Campaign list and detail | Live model list expands and individual campaign opens | Pass |
| NHTSA link | Destination verified. External VIN-specific results not tested | Limited |
| Use in analyzer | Honda description carried over | Pass |
| Sample lots and both listings | Simulated Honda and salvage Tesla open. Tesla displays rebuild and sample history warnings | Pass |
| VIN, manual description and reported title | Invalid VIN rejected. Salvage guidance appears on selection | Pass |
| Purchase, resale, fixed fees, transport, other repairs, other costs, selling and profit target | Negative purchase rejected. Manual inputs yield $2,400 profit, 20% ROI and $10,400 ceiling | Pass |
| Fees, repairs and financing disclosure | Keyboard and pointer expand the controls | Pass |
| Plan, percentage fee, mileage rate, daily cost, APR, ROI and reserve | Edited and saved. Reload preserved plan and rates | Pass |
| Miles, days, parts, labor and reconditioning | Fixture investment $14,065 and break-even $14,265 | Pass |
| Calculate scenarios | Expected profit, scenarios and no viable bid checked. Backend checks one-cent boundaries | Pass |
| Review deal, Assistant and Open current deal | Risk checks displayed and current deal reopened. Viewer restricted | Pass |
| Save and Saved rows | Snapshot reopens with VIN and fee. Viewer has read-only notice | Pass |
| Comparison checkboxes | Two and three deals compared. Fourth disabled until deselection | Pass |
| Record acquisition | Cancel and confirm tested. Duplicate blocked by API | Pass |
| Inventory | Empty state and acquired record reopened after reload | Pass |
| Settings and Save defaults | All six values plus plan name survive reload. Buyer and viewer cannot edit | Pass |
| Managed Auth0 login and logout | No live tenant configured. JWT unit tests only | Blocked |
| Paid AI questions | No live credentials. Budget test uses a stub | Blocked |
| Licensed auction and history data | Sample records only | Blocked |

This is local functional coverage. Full cross-browser, physical device, exhaustive
accessibility and production-provider verification remain outstanding.
