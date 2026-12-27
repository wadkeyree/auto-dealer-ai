# Sales and deal management · local release 010 · 2026-12-27

Base 8b09fec. Migration 008 applied on PostgreSQL 17. Next.js production
build passed. All 31 backend tests passed with the existing Starlette
test client deprecation warning. Reproducible checks are in
backend/tests/test_sales.py, frontend/sales-smoke.mjs and frontend/smoke.mjs.

Browser suite on macOS with temporary owner, buyer and viewer dealerships,
desktop and phone widths in opposite orders, both themes and the existing
keyboard, touch and pointer workflows. Prior release checks cover the
workspace, pricing, inventory, inspection, merchandising and CRM controls.

| Sales control | Expected and observed | Result |
| --- | --- | --- |
| Sales and New deal | Empty list and new order form. Buyer allowed, viewer read-only | Pass |
| Open inventory and Open CRM | Empty-state routes opened the appropriate module | Pass |
| Sale vehicle and buyer | Signed-off manual Honda linked to eligible CRM lead | Pass |
| Sale price, fees and down payment | Cash example $20,000 plus $1,250 tax | Pass |
| Trade switch, VIN, year and make, allowance, payoff and valuation | $5,000 allowance, $6,000 payoff and $4,800 dealer valuation. Negative equity adds $1,000 to balance | Pass |
| Finance switch, term and APR | $20,187.50 financed over 60 months at 6% gave $390.28 monthly. Zero interest tested by API | Pass |
| Verified investment and final costs | $15,500 and $400 inputs yielded $4,000 recorded gross profit | Pass |
| Terms, Calculate order and Save buyer order | Preview and persistent snapshot with disclosures | Pass |
| Print buyer order | Print invoked via stub. Emulated print media showed buyer order and hid dealer margin | Pass, simulated print |
| Draft Form 130-U | Local download had PDF header. VIN, checkbox and tax fields read back. Sample rendered in macOS PDFKit after fixing clipped cents | Pass, partial form |
| Reserve vehicle | Inventory showed Reserved. Competing reservation rejected by API | Pass |
| Cancel order | Dismissed then confirmed. Vehicle released for another deal | Pass |
| Complete sale | Owner confirmation removed active vehicle, recorded margin and marked lead Won. Buyer refused by API | Pass |
| All deals, status filter and reopen | Canceled, Reserved and Completed rows accessible. Closed orders had no completion action | Pass |

The initial database test cleanup failed due to dependency order. The
temporary records were removed and fixture cleanup corrected. A browser
selector was corrected to include the dealer name before the status.

Limits include no real financing, fund movement, electronic signatures,
submission, printing hardware or professional tax and contract validation.
The source Form-130-U.pdf remains untracked. The release does not certify
the template's currency, completeness, rendering of every name or suitability
for filing. Commercial provider calls and identity login were not live-tested.
