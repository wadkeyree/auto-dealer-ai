# Public inventory and inquiries · 2026-12-27

Migration 012. 34 local backend tests, production build and both Chrome
runs passed. Prior control matrix and live service exclusions still apply.

| Control | Evidence | Result |
| --- | --- | --- |
| Refresh, publish, withdraw and republish | Owner both widths, catalog-smoke.mjs | Pass |
| Open showroom, search and clear | Public page, unmatched and matching queries | Pass |
| Inquiry and inbox dismissal | Synthetic address sent to local server only | Pass |
| Accept inquiry as website lead | test_catalog.py | Pass |
| Stale edits, public field allowlist, reopen and stale inquiry | API regression | Pass |

The visible public snapshot stays unchanged until withdrawn or republished.
No marketplace, email or SMS delivery. Deployment requires abuse controls,
privacy review and a tested public domain.
