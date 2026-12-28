# Acquisition opportunity ranking · 2026-12-27

44 PostgreSQL suite tests, Next build and both Chrome workflows passed.
Fixture VIN and synthetic vehicle rows. No live auction feed.

| Control | Evidence | Result |
| --- | --- | --- |
| CSV template and file chooser | Downloaded header used for upload | Pass |
| Rank opportunities | Invalid header rejected and two rows sorted by downside after reserve | Pass |
| Filter title, search by name and VIN | Counts changed, zero and single result observed | Pass |
| Open opportunity | Analyzer retained selected description | Pass |

Single-file comparison only. Estimates require manual verification.
