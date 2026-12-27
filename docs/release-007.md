# Inventory intake · local release 007 · 2026-12-26

Base 41b12fa plus local releases 006 and 007. PostgreSQL schema 005. Tested
on macOS with Python 3.12, PostgreSQL 17, a Next.js production build and
headless Chrome. All 25 tests passed with the existing Starlette deprecation
warning. Both Chrome viewport orders passed at 1360×900 and 375×812 with
both themes, touch, keyboard and pointer checks. See frontend/smoke.mjs,
backend/tests/smoke.py and backend/tests/test_inventory.py.

The [workspace](release-003.md), [pricing](release-004.md),
[advisor](release-005.md) and [inventory](release-006.md) browser workflows
were rerun with temporary dealership records. The sample Honda returned 24
model campaigns on both runs. No real user inventory was seeded.

| Control | Expected and observed | Result |
| --- | --- | --- |
| Empty inventory | Guidance and entry paths visible to local owner | Pass |
| Add vehicle and Cancel | Opened and dismissed form without saving | Pass |
| VIN, description, title, date | Lowercase VIN, salvage title and earlier acquisition date accepted. Invalid VIN and future date rejected by API | Pass |
| Purchase, resale, other costs, repair allowance | $9,000 purchase, $13,000 resale, $500 other costs and $800 allowance showed $2,700 projected profit | Pass |
| Save to inventory | Dismissed confirmation retained form. Accepted confirmation opened stock. Duplicate rejected without extra snapshot | Pass |
| Import from acquisition | Empty list linked to analyzer. Eligible manual deal imported and existing stock and samples excluded | Pass |
| Load demo inventory | Dismiss and accept exercised. Four samples across four stages. Second API call reused original records | Pass |
| Demo inventory and My inventory | Four examples separated from two real records. Dashboard counted two | Pass |
| Manage vehicle | Opened direct vehicle and simulated repair order via stage filter | Pass |
| Permissions | Buyer saw Add vehicle. Viewer did not. Neither saw the demo loader | Pass |

Commercial services were disabled or simulated. Managed login, live paid
providers, physical devices and full accessibility checks remain unverified.
