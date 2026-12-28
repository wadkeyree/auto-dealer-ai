# Titles and production checks · 2026-12-27

Migration 013. Local PostgreSQL, 39 tests, Next build and both Chrome
viewport orders passed. Temporary demo identities, synthetic files.

| Control | Evidence | Result |
| --- | --- | --- |
| Search and refresh titles | Empty query result, VIN match, sold vehicle | Pass |
| Title PDF upload and download | Binary round trip | Pass |
| Submit and request correction | Owner, both widths, notes saved | Pass |
| Resubmit and mark reviewed | History and retained file check | Pass |
| Record transfer | Browser after sale, backend blocks before sale | Pass |
| Clean migration and logical restore | Disposable PostgreSQL 17 and isolated restricted-role read | Pass |
| Production entry point | Restored DB with local Redis, simulated issuer configuration | Pass |

No remote issuer, state title filing, cloud restore or real document was used.
