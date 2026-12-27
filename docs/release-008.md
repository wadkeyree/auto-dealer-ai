# Vehicle merchandising · local release 008 · 2026-12-27

Base 789f035. Migration 006 applied on local PostgreSQL. Backend suite passed
27 tests with one existing Starlette deprecation warning. Next.js production
build passed. Two headless Chrome runs passed at 1360×900 and 375×812 in
both viewport orders with the existing keyboard, pointer, theme and touch
checks. See frontend/studio-smoke.mjs, frontend/smoke.mjs and
backend/tests/test_inventory.py.

The control inventories and regression workflows from releases 003 through
007 were exercised again using temporary dealerships. The public sample
Honda returned 24 model recall campaigns in both passes. Paid integrations
were disabled or simulated. The table records the new owner checks except
where another role is specified.

| Control or workflow | Expected and observed | Result |
| --- | --- | --- |
| Manage vehicle and Back to vehicle | Opened the correct studio and returned to the same vehicle | Pass |
| Documents tab and checklist | Existing workshop PDF indicated, missing categories visible | Pass |
| Document type, file and upload | Title PDF fixture added under Title | Pass |
| Download document | Download matched uploaded fixture bytes | Pass |
| Remove document | Cancellation preserved the file, confirmation removed it | Pass |
| Photo category, multi-select and upload | Invalid image rejected, three Interior PNGs converted and saved | Pass |
| Preview and close | Full-size photo fetched and closed | Pass |
| Star and arrow controls | Cover changed and arrow moves reordered images | Pass |
| Drag and drop | Desktop drag moved last photo to first | Pass |
| Photo download and removal | JPEG signature verified. Two photos remained after removal | Pass |
| Cover persistence | Cover and preview present on reopening after reload | Pass |
| Listing tab, channel and template | All five channels generated copy with supplied features | Pass |
| Price, mileage, disclosures and description | Edited fields included in preview and saved text | Pass |
| Generate with AI | Confirmed opt-in and checked simulated text. Backend fixture checked payload fields | Simulated |
| Save draft | Empty body rejected. Saved version reopened after reload. API rejected stale revision | Pass |
| Copy saved listing | Browser clipboard stub captured expected text including reported title | Pass, stub |
| Buyer and viewer | Buyer upload and draft controls enabled. Viewer uploads absent and save disabled | Pass |
| Cross-dealership file reads | Unrelated identity received 404. Member viewer could read but not remove | Pass |

No real publishing, live paid AI, managed login, physical device, operating
system clipboard or malware scanning verification. PDF fixtures test transport
and basic format markers only. Deployment is outside this local release.
