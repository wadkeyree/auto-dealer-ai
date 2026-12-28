# Trade resale and container verification · 2026-12-27

Migration 017. 42 local tests, production build and both Chrome workflows
passed. Test orders use synthetic customer records.

| Control | Evidence | Result |
| --- | --- | --- |
| Trade inventory and intake status | 375 and 1360 px, $4,800 trade awaiting intake | Pass |
| Duplicate purchase payment | API rejected payment on matched VIN | Pass |
| Trade resale | $5,000 investment plus $400 selling less $4,800 basis left $600 payable, balanced ledger | Pass |

Original deployment drill on schema 016 included packaged frontend, API,
Redis and PostgreSQL in an isolated network with a dummy issuer, no published
ports and no real credentials. Checked readiness, anonymous rejection and
public showroom response. No external account or cloud deployment tested.
