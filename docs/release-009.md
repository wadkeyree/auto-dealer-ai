# CRM and appointments · local release 009 · 2026-12-27

Base 789f035 plus local merchandising and CRM changes. Migration 007 applied
on local PostgreSQL. All 29 backend tests and the Next.js production build
passed. One existing Starlette test client deprecation warning remains.
Evidence is in backend/tests/test_crm.py, frontend/crm-smoke.mjs and
frontend/smoke.mjs.

Both headless Chrome passes completed on macOS using 1360×900 and 375×812
in opposite orders. The prior release workflows ran again with temporary
dealer records, both themes, keyboard, touch and pointer checks. The live
Honda model search returned 24 recall campaigns in each pass. The external
provider limitations in releases 003–008 remain.

| Control or workflow | Expected and observed | Result |
| --- | --- | --- |
| CRM and Pipeline | Initially empty. Two leads persisted after reload | Pass |
| New lead and Save lead | Missing contact and short phone rejected. Valid phone and email accepted | Pass |
| Customer record | New customer created. Existing customer reused for second lead | Pass |
| Lead source, vehicle and initial inquiry | Website and manual Honda selected. Inquiry displayed in history | Pass |
| Edit contact, Cancel edit and Save contact | Cancel closed form. Saved name appeared across leads | Pass |
| Pipeline stage and Update lead | Qualified persisted. Closing blocked with work open. Won hid scheduling after resolution | Pass |
| Interaction and Log interaction | Call note retained after navigating between leads | Pass |
| Activity type, date, agenda and Schedule item | Past time rejected. Test drive created. Overlapping visit rejected | Pass |
| Schedule and Open lead | Agenda displayed and linked to the correct customer | Pass |
| Mark complete and Cancel item | Test drive completed. Dismiss retained follow-up. Confirm canceled it | Pass |
| Find leads and Filter by stage | Unmatched search produced empty state. VIN plus Won matched | Pass |
| Customer leads and Refresh CRM | Linked lead history reopened. Refresh succeeded | Pass |
| Buyer and viewer | New lead visible to buyer only. Other dealership leads absent. API blocked viewer writes | Pass |
| Duplicate records and stale versions | Backend rejected duplicate phone and conflicting profile or lead versions | Pass |

No customer messages, calendar writes or sale postings. Real managed sign-in,
paid provider calls, physical devices, long-running reminder timing and full
accessibility coverage remain unverified.
