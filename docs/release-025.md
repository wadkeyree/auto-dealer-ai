# Local launch verification · 2026-12-27

Base fc224f9. Migrations through 018. Local macOS, Python 3.12, PostgreSQL 17,
Redis, Next production build, Chrome at 375 and 1360 pixels in opposite
viewport orders, both themes. Fixture and live VIN workflows ran with
temporary dealership data. Control inventories and implementation checks
are recorded in releases 003 through 024.

| Control or workflow | Role and coverage | Observation | Result |
| --- | --- | --- | --- |
| API suite | Test identities including owner, buyer, viewer and nonmember | 45 passed, existing Starlette test client deprecation warning | Pass |
| Production build | Local and Linux images | Types and compilation passed | Pass |
| Public VIN and model recalls | Owner, both final runs | Decode returned J30A4, 24 model campaigns in each run | Pass |
| Showroom, website leads and CRM | Visitor and owner | Dismissed first inquiry, converted second after sale and verified question | Pass |
| Staff controls | Buyer and viewer | Owner tabs hidden, title upload permission and API denial checked | Pass |
| Existing and new control suites | Both viewport orders | All scripted browser checks completed without page errors | Pass |
| Synthetic restore | Restricted runtime using disposable database | Journal, bank match, API reads, posting and dealer isolation survived | Pass |
| Container drill | Private Docker network with dummy issuer | Fresh migration, health, 401 and empty public showroom passed | Pass |
| Production authentication | Remote identity provider | No live tenant verified | Blocked |
| Live billable providers | Simulated and disabled branches only | No provider charges or live outputs verified | Blocked |
| Real deployment | Managed cloud, ingress, backup, alerts, legal review | No production environment approved or exercised | Blocked |

The browser suite exercises keyboard, touch and pointer behavior using
desktop Chrome. It does not certify every role/control combination on
physical devices. Review [launch status](launch.md) before deployment.
