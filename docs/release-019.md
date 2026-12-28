# Owner operations · 2026-12-27

Migration 014, 41 passing backend tests and Next production build. Both
Chrome passes ran with mock VIN, one with simulated AI. PostgreSQL restore
drill passed on a clean container with restricted role and local Redis.

| Control | Evidence | Result |
| --- | --- | --- |
| Refresh and three permissions | Owner, 375 and 1360 px, saved rule set | Pass |
| Generate AI brief | Simulated aggregate response only | Pass |
| Dismiss and approve | Browser queue dropped from two to zero, audit history checked | Pass |
| Reject replay, match bank, submit title | API assertions on persisted effect and duplicate request | Pass |

Rules select candidates deterministically. AI can only summarize counts.
No remote deployments, paid calls or physical mobile devices tested.
