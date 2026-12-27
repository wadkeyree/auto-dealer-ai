# Owner accounting · local release 011 · 2026-12-27

Base 820f8a4. PostgreSQL migration 009 applied. All 32 backend tests
passed with the existing Starlette test client deprecation warning.
Next.js production build and TypeScript passed.

Chrome on macOS with temporary dealerships. The browser suite runs at
1360 and 375 pixels in opposite orders with both themes. The existing
control inventory in releases 003–010 remains applicable. See
frontend/smoke.mjs and its imported workflow checks, plus
backend/tests/test_sales.py for accounting assertions.

| Screen and control | Role and viewport | Expected behavior | Observed result and evidence | Result |
| --- | --- | --- | --- | --- |
| Accounting tab | Buyer and viewer, both widths | Hidden | No matching navigation button. Buyer API denied | Pass |
| Completed sale and journal detail | Owner, both widths | Recognize one order and balance debits and credits | $4,000 profit and $22,187.50 pending, balanced API lines | Pass |
| Select sale and amount | Owner, both widths | Limit receipts and payments | Excess amount invalid, API rejects overpayment and predating | Pass |
| Post receipt and payment | Owner, both widths | Settle without changing profit | $1,000 received less $300 settled leaves $700 | Pass |
| Posting date, memo and rent | Owner, both widths | Persist overhead | Reopening shows $574.50 cash and $3,874.50 income | Pass |
| From date, through date and All dates | Owner, both widths | Filter and restore | Opening cash, invalid range, empty results and disabled export checked | Pass |
| Export journal CSV | Owner, both widths | Download journal lines | Checked amount and formula escaping in downloaded CSV | Pass |
| Reverse entry | Owner, both widths | Cancel or confirm once | Restored profit and cash. API rejects repeated reversal and sale reversal | Pass |
| Retry | Owner, both widths | Recover after failed load | Simulated 503 followed by keyboard retry restored reports | Pass |
| Other overhead categories, owner movements and remaining payables | Owner, both widths | Update cash and only charge overhead to profit | Checked each balance, $3,996 final income and $308 gross cash out | Pass |

The suite uses local demo identity and an optional local blank PDF.
Live identity provider login, paid AI services, physical phones and external
financial operations are unverified. Simulated provider responses only
verify application behavior. No real customer or banking data was used.
