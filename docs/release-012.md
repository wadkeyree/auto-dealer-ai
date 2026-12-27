# Inventory assets and vehicle profit · local release 012 · 2026-12-27

Base e94aecb. Migration 010 applied on local PostgreSQL. All 32 backend
tests passed with the existing Starlette test client warning. Next.js
production build and TypeScript passed. Chrome on macOS ran the full
frontend/smoke.mjs suite in both viewport orders (375 and 1360 pixels),
with both themes and temporary owner, buyer and viewer records. Prior
control inventories in releases 003–011 apply to unchanged workflows.

| Control | Role and viewport | Expected | Evidence | Result |
| --- | --- | --- | --- | --- |
| Inventory categories and VIN selector | Owner, both | Capitalize actual payments | $800 purchase, $150 repairs and $50 fees, zero expenses | Pass |
| Posting date | Owner, both | Reject pre-intake date | Browser range check and API rejection | Pass |
| Expand inventory VIN | Owner, both | Show payment breakdown | Three amounts verified in accounting-smoke.mjs | Pass |
| Correction and sale validation | Owner, API | Reject understated investment and lock sold payments | test_sales.py reverses excess, completes, rejects further posting and reversal | Pass |
| Complete sale and expand sold VIN | Owner, both | Release asset and show gross profit | $0 paid inventory, $1,000 paid before sale, $4,000 actual profit | Pass |
| Balance sheet | Owner, both | Assets equal liabilities plus equity | $26,987.50 each, $14,900 costs due | Pass |
| Journal and cash controls | Owner, both | Preserve settlement, correction, date and export behavior | $1,000 inventory credit and $1,308 cash out, CSV and recovery assertions passed | Pass |
| Accounting visibility | Buyer and viewer, both | Hidden | Navigation assertions passed | Pass |

The browser suite uses demo authentication. Paid providers, live identity,
physical phones and real financial transactions were not verified. Bank
reconciliation, unpaid pre-sale costs and trade resale clearing remain
outside this release. The VIN column in exported CSV and historical
inventory cutoffs were not separately asserted in Chrome.
