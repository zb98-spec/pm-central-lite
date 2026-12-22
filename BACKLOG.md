# Backlog

## Next (by priority)

### Priority 0: Windows (end goal)
1. [ ] Windows: run the app on Windows (ci/windows-build), measure startup, save and redraw on a large system against Mac, and fix what is slower
2. [ ] bench.js: run `npm run bench` on Mac and Windows and compare (feature/bench)
3. [ ] Add the Level 1 and 2 schedule calculation to bench.js, then time it and the Schedule tab redraw on Mac and Windows

### Priority 1: baseline change tracking
1. [ ] Performance: store baselines as changes from the previous baseline, not full copies

### Priority 2: planning
1. [ ] Data model: one migration for budget per deliverable, dependencies (their own table), and the calendar setting
2. [ ] Planning: dependencies (at least one per deliverable), durations, working calendar (weekends and holidays), Gantt view, Level 1 and Level 2 schedule view with milestones laid out against it (partly built: Critical Path tab, and the Schedule tab on feature/risk-cards, not merged; open: a dependency on every deliverable, holidays for deliverable dates)
3. [ ] Milestone definition and passing criteria, readable by the MCP (description and goal shipped in v0.6.0; passing criteria not started)

4. [ ] Mini schedules inside each deliverable (its own steps and durations) that work out the deliverable's planned finish date (asked 2026-12-19)

### Priority 3: reporting
1. [ ] Reporting: dashboard in the app, PDF status report (Electron printToPDF), Excel (.xlsx) export (needs a library; ask first), monthly snapshot so past reports can be reproduced

### Priority 4: estimating
1. [ ] Budget per deliverable with rollups by WBS element and milestone

### Priority 5: progress
1. [ ] Rules of credit for progress (earned value = budget x credit)

### Other
15. [ ] Schedule tab: likelihood-weighted completion date from the open risk cards (before and after mitigation)
16. [ ] Schedule tab: total float and critical path for FS, SS and FF ties with lag and holidays
17. [ ] Schedule tab: health list (missing predecessor or successor, negative lag, long activities, passed finish dates)
18. [ ] Schedule tab: data date, actual start and finish, remaining duration, variance from the last schedule baseline
19. [ ] Schedule tab: link rows to deliverables and milestones, with one milestone list (needs its own plan)
20. [ ] Risk cards: rate by likelihood and impact (worse of high cost and delay), in place of likelihood only
21. [ ] Risk cards: contingency in dollars and days, shown against weighted open risk, with a shortfall flag
22. [ ] Risk cards: finish date with 80% confidence from repeated runs, on request (builds on item 15; listed risks only)
23. [ ] Scope: Scope and Acceptance criteria fields on WBS elements and deliverables (no schema change)
24. [ ] Scope: require a note on baseline approval, pre-filled with the changed items so reasons can be typed
25. [ ] Scope: list elements with no deliverables, owner or acceptance criteria
26. [ ] Risk cards: trigger, response type and last-reviewed date, shown in the weekly check
27. [ ] Changes: a reason, impact and approver on each change (extends the report's reasons)
1. [x] Contracts tab (shipped in v0.10.0, feature/contracts-tab): per-system contracts, contract deliverables with contracted dates, reporting frequency and next report due, links to WBS elements and deliverables (DEV_PLAN_2026-12-19 steps 5-6)
3. [x] Overview tab (shipped in v0.10.0, feature/overview-tab): status summary by milestone/system/Level 2, top 10 not updated, upcoming 30 days (DEV_PLAN_2026-12-19 step 3)
7. [x] Resource pool / org chart (shipped in v0.10.0, feature/resource-pool): Resources tab, type-ahead person fields, reassign, sign-off role clash flag; typed names become people in the schema-7 migration
8. [x] Interface dates (shipped in v0.10.0, feature/interface-dates): Interfaces tab, one card per organization with Owes / Needs / Both; Interfaces box on the Overview in place of Budget
5. [x] Critical Path tab, option C (shipped in v0.10.0, feature/critical-path): durations in working days and predecessor links; the logic works out planned dates, float and the critical path; milestone target vs forecast; actual start/finish stamped from status (mockups: https://claude.ai/artifact/T1ApquucBNyG5QgzpDhYXT)
2. [ ] MCP server so Claude calls app tools (add_element, move, snap_baseline, ...) and reads milestone criteria and the not-updated query. Tool layer and stdio server shipped in v0.9.0 (550b2fe, fix/open-items); milestone criteria not started
4. [ ] Allow hiding columns in the deliverable table (an attempt on feature/hide-columns stopped before changing anything; not built)
6. [ ] Performance: redraw only the changed row in the spreadsheet and tree
10. [ ] Diagram zoom
12. [ ] Add new projects at the top level, and log out and log into a different project
13. [ ] Multiple reviewers per deliverable (reviewer becomes a list of person ids; each must still differ from preparer and approver)
14. [ ] Guide side bar (project planning guide): new project checklist, daily/weekly/monthly lists and status PDF built on feature/guide-sidebar, not merged; imports on hold (DEV_PLAN_2026-12-22_guide.md)

## Done
- [x] Schedule tab: Level 1 and 2 bars, ties, milestones, opportunities with what-if sets, PDF export, own baselines (branches feature/plan-engine to feature/plan-baseline, DEV_PLAN_2026-12-22; built, not yet merged or shipped)
- [x] Schedule tab risk cards: schedule, cost and scope impact, mitigating actions, expected-by date, what-if, baseline history, after-mitigation impact, a PDF risk register, and Overview flags for overdue risks, actions and upcoming opportunity decisions (feature/risk-cards; built, not yet merged or shipped)
20. [x] Export/import state as JSON from inside the app (feature/schema-version, v0.9.0)
21. [x] The app refuses to migrate an older database on open unless PMCL_ALLOW_MIGRATE is set (ERROR_LOG #36, v0.9.0)
22. [x] Automated tests for baseline approve, reject, undo and history (feature/lazy-tests-baseline-6, test-page.js)
19. [x] Errors #20 (copy folder linked to live) and #24 (startup error after open) fixed; live check follows links (v0.9.0, fix/errors-20-24)
1. [x] Undo (v0.3.0)
2. [x] Adding a child keeps the current selection instead of selecting the new child (v0.3.0)
3. [x] Show multiple systems stacked on top of each other in one diagram view (v0.3.0)
4. [x] Design milestones: top-bar dropdown, per-milestone WBS, deliverables and baselines (v0.3.0)
5. [x] Diagram view: a collapsed node gets a + button to expand it again (v0.5.0)
6. [x] Double-click on a WBS element starts a rename; double-click on a deliverable opens its card (v0.5.0)
7. [x] Export CSV of the Deliverables tab, with the Show filter and search applied (v0.7.0)
8. [x] Performance: skip the save when only the selection or view changed (v0.7.0)
9. [x] Milestone description and goal, and Enter in the new-milestone box adds the milestone (v0.6.0)
10. [x] Last updated: new items are stamped when created, and `cli.js set` stamps the deliverables it changes (v0.7.0)
11. [x] Resizable spreadsheet columns, with widths saved per pane (v0.7.0)
12. [x] Bug fixes #20 (partly), #21, #22, #23, #24, #29 and #35 (v0.7.0; #20 partly, #24 not yet tried in Electron)
13. [x] Baseline change tracking: change log of every change since the last baseline; approve, reject, and history per baseline (v0.7.0, schema 6)
14. [x] WBS view controls: hide/show deliverables toggle and collapse to level N (merged to main 4778b4e, shipped in v0.9.0)
15. [x] Save only the rows that changed (merged to main f8afc84, shipped in v0.9.0; ERROR_LOG #31)
16. [x] MCP tool layer: list, read, add, rename, move and snap_baseline, with the guarded write path (merged to main 550b2fe, shipped in v0.9.0)
17. [x] MCP stdio server with a live-folder guard, and cli.js set recomputes the pending change log (fix/open-items, shipped in v0.9.0; ERROR_LOG #58)
18. [x] Lazymode cleanup (merged and shipped in v0.9.0), branches stacked in this order: docs/lazymode-review (1b4bdaf), feature/lazy-cleanup-1 (e541f1d: one write path, dataFolder, dlg), feature/lazy-guard-2 (58d26ea: commitGuarded, logic.why), feature/lazy-tests-3 (24b57ac: known-bugs harness removed, saveFromPage), feature/lazy-migrations-4 (6ea0a4d: schemas 1-3 and the blob refused, one DDL), feature/lazy-ui-5 (c66e68b: one column list, statuses from logic.js), feature/lazy-tests-baseline-6 (99cef7b, baseline tests).

## Future / open
1. [ ] In-app chat panel (app calls the Claude API; needs an API key, billed per token)
2. [ ] Embedded terminal pane running Claude Code inside the app window
3. [ ] Windows package check in the workflow: stamp the version into dist-browser, hash the files, test the unzipped copy in Chrome on Windows (smoke list), and block the ship until it passes on the same hash

## Needs your input (left open by the lazymode run; answer and I will pick them up)
1. [x] Lazymode #11: pre-Electron db import cut from main.js (7a357be, on main)
2. [x] ERROR_LOG #20: reproduced (a copy folder whose pmcl.db links to live) and fixed in v0.9.0 (fix/errors-20-24, 1c4c036).
3. [ ] ERROR_LOG #24: fixed in v0.9.0 (1c4c036). Still needs your look: start the app on a schema-99 db (PMCL_DATA set to a folder holding one) and confirm the error box shows the message; then it moves to Fixed.
4. [x] Merge and ship: the lazymode stack and fixes #20 and #24 merged to main and shipped as v0.9.0 (item 18 of Done). Note: branch feature/lazy-migrations-4 refuses dbs older than schema 4 (live is schema 6, checked read-only).
5. [ ] Lazymode #15 (deferred): keep the file-migration runner in logic.js with zero migrations, or cut it to a refuse-if-newer check?
6. [ ] Other 2: what must the MCP report for milestone criteria, and what is the "not updated" query?
7. [ ] Other 4: hide columns: per pane, or for the whole app? Which columns?
8. [ ] Other 6: redraw only the changed row: measure first. Does the page feel slow at 5,000 items? (logic timing is fine: DEC18.)
9. [x] Other 8: the app refuses an older db on open unless PMCL_ALLOW_MIGRATE is set (on main, shipped in v0.9.0).
10. [ ] Other 10: diagram zoom: buttons, the mouse wheel, or both; what range?
11. [ ] Other 12: what is a project: a system, or a separate database file?
12. [ ] Priority 1 #1: store baselines as changes from the previous baseline. This is a schema change (ERROR_LOG #59): approve it?
13. [ ] Priority 2 #1: budget, dependencies and calendar fields: schema change. Approve, and list the fields?
14. [ ] Priority 2 #2: planning scope for the first release: dependencies, durations, calendar, Gantt, or a subset?
15. [ ] Priority 2 #3: passing criteria: which fields, and who checks them?
16. [ ] Priority 3: Excel export needs a library (ask first, per CLAUDE.md): approve one, or PDF and CSV only?
17. [ ] Priority 4: budget rollup rules by WBS element and milestone: what is rolled up, and how are gaps handled?
18. [ ] Priority 5: credit rules for progress: which rules (0/50/100, milestone-based, or other)?
19. [x] Contracts tab: answered 2026-12-19 (DEV_PLAN_2026-12-19)
20. [ ] Future 1: in-app chat: provide an API key source and approve the cost?
21. [ ] Future 2: embedded terminal: scope and whether it is wanted now?
22. [ ] Schedule and Guide features: merge feature/guide-sidebar (it contains feature/risk-cards; not the older branches, ERROR_LOG #63), then ship when ready (schema 8)
23. [ ] Schedule feature: run it in the Electron app on the Mac and Windows, and try the decide-by import with a real P6 or Project file
24. [ ] Schedule dev plan: check the assumptions under Questions to confirm
25. [ ] Risk limits: Low under $50k and 5 working days, High over $250k or 20 days are placeholders; is 80% the confidence level?
26. [ ] Budget: track cost by contract, by Level 2 system, or both (also covers budget, commitments, changes, forecast)

## Proposed (for review)
Ideas from the Dec 2026 review, not yet approved. Sizes: S = small, M = medium.

1. [ ] [S] Search box across all systems: find a WBS element or deliverable by name or code and jump to it
2. [ ] [S] Duplicate the selected element or deliverable with its children and fields (Ctrl+D)
3. [ ] [M] Multi-select for move, delete and milestone tagging (FUTURE_IMPROVEMENTS open item)
4. [x] [S] (feature/overview-tab) Overdue flag: deliverables whose planned finish has passed and whose status is not Complete
5. [ ] [S] Status roll-up on each WBS element: count of deliverables by status
6. [x] [S] (feature/overview-tab: status filter; the search box already covers manager and preparer) Filter the deliverables by status, manager or preparer, next to the Show filter
7. [ ] [S] Owner workload: deliverables per manager, preparer and reviewer across all systems
8. [ ] [M] Milestone target date, with a late flag when a tagged deliverable's planned finish is after it
9. [ ] [S] Data health check panel: validation problems, dangling milestone tags, and leaf WBS elements with no deliverables
11. [ ] [M] Restore a deleted element or deliverable from the last baseline (FUTURE_IMPROVEMENTS soft-delete item)
12. [ ] [M] Restore a backup from inside the app: list the backups folder and restore one after a confirm
13. [x] [S] (feature/backup-more: every 20 saves and on quit, newest 10 kept apart) Back up on quit and every N saves, not only once a day on start
14. [ ] [S] Monthly snapshot reminder at app start when no baseline was snapped this month
15. [ ] [S] Compare any two baselines, or the current state with any baseline, not only the latest (FUTURE_IMPROVEMENTS open item)
16. [ ] [S] Export the baseline change log as CSV for the monthly report (after baseline change tracking ships)
17. [ ] [M] Import deliverables from CSV, the reverse of the CSV export, with a preview before anything is saved
18. [ ] [S] Duplicate a whole system as a template, with new ids and no baselines
19. [ ] [M] Cut and paste a WBS branch into another system
20. [ ] [M] Compare two systems side by side (FUTURE_IMPROVEMENTS open item)
21. [ ] [M] RACI view: deliverables by person and role (manager, preparer, reviewer, approver), printable
22. [ ] [S] Export the diagram view as SVG for slides
23. [ ] [S] Remember window size and position between launches (FUTURE_IMPROVEMENTS open item)
24. [ ] [M] Keyboard access and ARIA roles for tree rows and diagram nodes (FUTURE_IMPROVEMENTS open item)
25. [ ] [S] Font size setting for tables and cards, saved per user
