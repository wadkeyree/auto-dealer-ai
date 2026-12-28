# Inventory workspace · 2026-12-27

Base c85922c, migration 018. Local macOS with PostgreSQL, Redis and a Next.js
production build. Chrome ran with temporary dealerships in both viewport orders
(1360 × 900 and 375 × 812), using both themes. The browser scripts in
`frontend/*smoke.mjs` extend the workflow coverage recorded through
[release 025](release-025.md).

| Screen and control | Role and viewport | Observation and evidence | Result |
| --- | --- | --- | --- |
| Backend tests and cover metadata | PostgreSQL test identities | 45 passed including photo order, existing Starlette test client warning | Pass |
| Production build | Local | Next.js compiled and type checked | Pass |
| Sign in and switch dealership | Owner, both widths | Inventory opened and empty state offered intake | Pass |
| Sidebar and menu | Owner, both widths | Workspace navigation, mobile open, close, Escape, theme and resize exercised | Pass |
| Restricted destinations | Buyer and viewer, both widths | Accounting, Operations and Showroom hidden, role-specific edit controls checked | Pass |
| Add vehicle and import | Owner, both widths | Direct intake and saved evaluation added to the list after confirmation | Pass |
| Search and clear | Owner, both widths | Unmatched VIN showed empty results, clearing restored vehicles | Pass |
| Demo and real inventory | Owner, both widths | Four sample vehicles separate from two real records and dashboard totals | Pass |
| Stage filters | Owner, both widths | Each stage matched the expected model, Reserved was empty, All stages restored four | Pass |
| Sort inventory | Owner, both widths | Verified model order for newest, oldest and highest projected profit | Pass |
| Vehicle name and Manage vehicle | Owner, both widths | Opened work history, recorded inspection, repair, expense and sign-off | Pass |
| Files and return | Owner, both widths | Opened documents, uploaded files and returned to inventory with a thumbnail before refresh | Pass |
| Photo order | Owner, desktop drag and both widths with buttons | Changed cover and moved photos earlier and later. Desktop drag used all three cards in view | Pass |
| Evaluation | Owner, both widths | Original vehicle opened in analyzer and scenarios recalculated | Pass |
| Start sale | Owner, both widths | Correct VIN selected on new order, action unavailable for reserved stock | Pass |
| Existing regression scripts | Visitor, owner and staff scenarios | Acquisition, CRM, showroom, sales, accounting, titles and operations exercised | Pass |
| Live VIN and paid integrations | Local fixture or disabled | No live provider results verified in this release | Blocked |
| Production authentication and deployment | Local only | No production tenant or infrastructure exercised | Blocked |

An initial drag test timed out with stacked cards on a narrow screen.
The image now defers dragging to its card. The test uses a wide viewport
for dragging and checks the reorder buttons on narrow screens.
Physical devices, dragging across offscreen cards, and every combination of
role, theme and failure state remain unverified.
