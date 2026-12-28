# Bank reconciliation · 2026-12-27

Base 139bbee, migration 011. Local PostgreSQL, 33 tests and production build passed.
Both Chrome runs passed at 375 and 1360 pixels in opposite orders with both
themes and the prior control suite. See frontend/accounting-smoke.mjs and
backend/tests/test_bank.py. No bank credentials or customer records used.

| Control | Coverage | Result |
| --- | --- | --- |
| Statement CSV and Import statement | Owner both widths, one synthetic payment | Pass |
| Import validation and rollback | API duplicate, decimal precision and partial import | Pass |
| Matching cash entry and Confirm match | Signed amount, stale match, matched reversal guard | Pass |
| Unmatch and Remove bank row | Browser removal and API protection for matched lines | Pass |
| Journal CSV | VIN, escaped memo and dollar amount | Pass |

One cash account per dealer. Compare total activity since zero, not opening
or closing bank balances. No direct bank sync. Prior live integration and
physical device exclusions remain.
