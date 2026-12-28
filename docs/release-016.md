# Open sale balances and accountant exports · 2026-12-27

Local PostgreSQL and Next.js production build passed. Chrome evidence in
accounting-smoke.mjs, sales snapshot evidence in test_sales.py.

| Control | Evidence | Result |
| --- | --- | --- |
| Open sale balances | Owner, $14,600 outstanding after $300 settlement | Pass |
| Sales tax CSV | $937.50 on sale, disabled before intake | Pass |
| Trial balance CSV | Vehicle cost included | Pass |
| Historical date | 2023 cutoff shows zero inventory | Pass |

First browser run tried to inspect a collapsed panel. Test now reopens it.
These reports use recorded amounts and require review before filing.
