# Team administration · 2026-12-27

Migration 015, 41 backend tests, build, clean restore and both browser
regressions passed. Temporary staff accounts only.

| Control | Evidence | Result |
| --- | --- | --- |
| Manage staff and refresh | Owner retrieved fixture account | Pass |
| Make buyer, make viewer | Both viewports, backend blocks buyer action after demotion | Pass |
| Remove access | Empty staff list and no membership on next API call | Pass |
| Revoke invitation | Count zero and redeemed code rejected | Pass |

Managed sign-in sessions were simulated. Previously loaded data is not
remotely erased from an already open browser.
