# Release checklist

Record the release version or commit, environment and date. Keep a row for each control and workflow in the release report.

| Screen and control | Role and viewport | Expected behavior | Observed result and evidence | Pass, fail or blocked |
| --- | --- | --- | --- | --- |

- [ ] Inventory all screens, tabs, links, buttons, forms, menus, dialogs and conditional controls for every supported role.
- [ ] Run backend tests, the production build and browser regression tests. Exercise remaining controls manually in the browser.
- [ ] Check each action against its label and help text. Verify visible feedback, calculations, saved data after reload and any side effects.
- [ ] Test empty, loading, invalid, disabled, permission-denied and service failure states where applicable. Check recovery and repeat actions.
- [ ] Verify complete workflows on desktop and mobile, in both themes, with keyboard and pointer or touch input.
- [ ] Use isolated test records and authorized test environments. Identify simulated results and record any live behavior that could not be verified.
- [ ] Fix failures, add regression coverage and retest. Report unresolved defects and blocked checks before release. Claim full verification only when every applicable check passes.
