# Inventory and repairs · local release 006 · 2026-12-26

Base 41b12fa, schema 005. Tested on macOS with Python 3.12, PostgreSQL 17,
Next.js production build and headless Chrome. Migration and production build
passed. All 23 backend tests passed with one existing Starlette test client
deprecation warning. Both viewport orders passed using 1360×900 and 375×812,
light and dark themes, keyboard, pointer and a touch tap. Evidence is in
backend/tests/test_inventory.py, backend/tests/smoke.py and frontend/smoke.mjs.

The browser regression runs repeated the [workspace](release-003.md),
[valuation](release-004.md) and [advisor](release-005.md) controls with
temporary dealership records. Both final passes returned 24 live Honda model
recall campaigns. Paid calls were disabled in one pass and simulated in the
other. The table below covers the new inventory controls.

| Screen and control | Expected and observed | Result |
| --- | --- | --- |
| Inventory list and vehicle name | Empty guidance, intake and original evaluation reopened | Pass |
| Search inventory | No-match message, then VIN prefix matched | Pass |
| Inventory stage | Matched Needs inspection before work and Ready for sale after sign-off | Pass |
| Manage vehicle and All inventory | Detail view opened and returned to filtered list | Pass |
| Refresh | Reloaded signed-off vehicle | Pass |
| Inspection, inspector, outcome, findings | Attention and passing results persisted in order | Pass |
| Inspection report and Record inspection | Invalid bytes rejected. Retried with synthetic PDF markers and recorded findings | Pass |
| Download report | Downloaded bytes matched fixture exactly. API blocked unrelated account | Pass |
| Repair order, description, estimate, create | $950 open order replaced $870 allowance, projecting $255 profit | Pass |
| Actual cost and complete repair | $600 actual closed order. Sign-off still required fresh inspection | Pass |
| Expense, description, amount, record | $25 reduced interim profit to $310 | Pass |
| Mark ready for sale | Disabled before pass. Cancelled then confirmed. $580 revised profit persisted after reload | Pass |
| Reopen vehicle | Returned to inspection stage and $310 conservative projection | Pass |
| Buyer controls | Buyer recorded inspection in own dealership | Pass |
| Viewer controls | Read-only detail, no inspection or sign-off controls. API refused write | Pass |
| Stale history and duplicate close | Both rejected with 409 | Pass, backend |

The PDF fixture verifies transport and basic format checks only. No document
scanning, AI damage analysis or automated safety certification was tested or
implemented. Managed login, commercial providers, physical devices and full
accessibility testing remain unverified. No deployment or external purchase.
