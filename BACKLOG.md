# Backlog

Open questions sit on the item they belong to. Shipped items move to Done with the version or branch that built them. Bugs live in `ERROR_LOG.md`.

## Next (by priority)

### Priority 0: Windows (end goal)
1. [ ] Windows: run the app on Windows (ci/windows-build), measure startup, save and redraw on a large system against Mac, and fix what is slower
2. [ ] Run `npm run bench` on Mac and Windows and compare (`bench.js` is in the repo)
3. [ ] Windows installer: `npm run dist:win` on a Windows machine or GitHub Actions; check `node:sqlite` works in that build

3. [ ] Add the Level 1 and 2 schedule calculation to bench.js, then time it and the Schedule tab redraw on Mac and Windows

### Checks to do after v0.12.0 (from the 2026-12-22 session)
- [ ] Settings button: project start per system, status date, holidays (bad line keeps the pop-up open), dark mode inside it, Cancel changes nothing.
- [ ] Milestones tab: Edit milestones pop-up (rename, target, description, goal, add, delete); the matrix is current after closing; the Schedule tab's Milestones view has the same button.
- [ ] Milestones by system: each system's date and the Project row's named system match the tagging (latest finish of tagged deliverables; "met" only when all Complete).
- [ ] WBS toolbar: Expand all / Collapse all are gone; the stepper and Focus work in the tree and the diagram.
- [ ] Overview: the right-hand boxes' minimize buttons sit at their top left, all six meet in the middle.
- [ ] Decide: milestone dates from tagged deliverables (built) or a milestone row per system lane on the Schedule tab.
- [ ] Decide: more in Settings (a stored project finish, schedule logic options); today finish is worked out and working days are fixed Mon-Fri.
- [ ] Guide steps 3-7 (P6 and Project import, system suggestions, templates, CSV/Excel import, autofill) are not built.
- [ ] Open bugs ERROR_LOG #65-#68: accept or fix.
- [ ] Windows: Schedule tab, both PDFs, drop card, Settings, Milestones views, header never run on Windows; run `npm run bench` there.
- [ ] ERROR_LOG #24: start the app on a copy with schema 99; expect a readable error and a clean quit.
- [ ] Clean up: delete the old DEV_PLAN_2026-12-22*.md files if not wanted, and the stale remote feature/* branches.

### Priority 1: baseline change tracking
1. [ ] Performance: store baselines as changes from the previous baseline, not full copies. Schema change (ERROR_LOG #59): approve?

### Priority 2: planning
1. [ ] Data model: one migration for budget per deliverable and the calendar setting (dependencies shipped in v0.10.0 as `cp` links). Approve, and list the fields?
2. [ ] Planning still open: working calendar (weekends and holidays), Gantt view, Level 1 and Level 2 schedule view with milestones against it (durations, predecessor links and the critical path shipped in v0.10.0). Which first?
3. [ ] Milestone passing criteria, readable by the MCP (description and goal shipped in v0.6.0). Which fields, and who checks them?
4. [ ] Mini schedules inside each deliverable (its own steps and durations) that work out the deliverable's planned finish date (asked 2026-12-19)
5. [ ] What-if view: pick a milestone or deliverable, change a predecessor's duration or put items in series/parallel, and see the effect on its finish and on resource overlap. Lightest version: the Flow view with a temporary duration override, nothing saved (asked 2026-12-19, reviewer feedback #4)

### Priority 3: reporting
1. [ ] Reporting: dashboard in the app, PDF status report (Electron printToPDF), Excel (.xlsx) export (needs a library; ask first), monthly snapshot so past reports can be reproduced Excel needs a library (ask first): approve one, or PDF and CSV only?

### Priority 4: estimating
1. [ ] Budget per deliverable with rollups by WBS element and milestone. Open: what is rolled up, and how are gaps handled?

### Priority 5: progress
1. [ ] Rules of credit for progress (earned value = budget x credit). Open: which rules (0/50/100, milestone-based, other)?

### Other
1. [ ] MCP: tool layer and stdio server shipped in v0.9.0 (550b2fe). Still open: milestone criteria tool and the "not updated" query (what must they report?), trying it with a real MCP client (only tested over pipes), and whether to keep MCP, `cli.js`, or both (a `cli.js add ...` command is the alternative). Live data stays refused unless `PMCL_MCP_ALLOW_LIVE=1`. Adding the MCP SDK needs approval
2. [ ] Allow hiding columns in the deliverable table (an attempt on feature/hide-columns stopped before changing anything; not built). Open: per pane or whole app, and which columns?
3. [ ] Performance: save path is the measured limiter (182 ms for a one-node save at 5,344 nodes: about five full-state passes; cache the stored text in main, diff against it). Then time `render()` at 5,000 items before windowing or row redraw; undo keeps 100 full-state strings
4. [ ] Diagram zoom: buttons, mouse wheel or both; what range?
5. [ ] Add new projects at the top level, and log out and log into a different project (open: is a project a system or a separate database file?)
6. [ ] Multiple reviewers per deliverable (reviewer becomes a list of person ids; each must still differ from preparer and approver)
7. [ ] Project planning guide: walks through what a new system needs before its first baseline (details to be worked out with the user when built)
8. [ ] Remove the Undo and Redo buttons from the header; keep Ctrl+Z / Ctrl+Shift+Z (Windows) and Cmd+Z / Cmd+Shift+Z (Mac). The shortcuts already work (`metaKey || ctrlKey`, index.html keydown handler), so this is mostly removing the two buttons; check that the shortcuts still work when focus is in an input (asked 2026-12-19)
9. [ ] Backup retention: automatic copies keep the newest 10 and other copies the newest 30 (`backup.js`); decide if a different N is wanted
10. [ ] Schedule tab: likelihood-weighted completion date from the open risk cards (before and after mitigation)
11. [ ] Schedule tab: total float and critical path for FS, SS and FF ties with lag and holidays
12. [ ] Schedule tab: health list (missing predecessor or successor, negative lag, long activities, passed finish dates)
13. [ ] Schedule tab: data date, actual start and finish, remaining duration, variance from the last schedule baseline
14. [ ] Schedule tab: link rows to deliverables and milestones, with one milestone list (needs its own plan)
15. [ ] Risk cards: rate by likelihood and impact (worse of high cost and delay), in place of likelihood only
16. [ ] Risk cards: contingency in dollars and days, shown against weighted open risk, with a shortfall flag
17. [ ] Risk cards: finish date with 80% confidence from repeated runs, on request (builds on item 15; listed risks only)
18. [ ] Scope: Scope and Acceptance criteria fields on WBS elements and deliverables (no schema change)
19. [ ] Scope: require a note on baseline approval, pre-filled with the changed items so reasons can be typed
20. [ ] Scope: list elements with no deliverables, owner or acceptance criteria
21. [ ] Risk cards: trigger, response type and last-reviewed date, shown in the weekly check
22. [ ] Changes: a reason, impact and approver on each change (extends the report's reasons)
23. [ ] Priority 2 #3: passing criteria: which fields, and who checks them?
24. [ ] Priority 3: Excel export needs a library (ask first, per CLAUDE.md): approve one, or PDF and CSV only?
25. [ ] Priority 4: budget rollup rules by WBS element and milestone: what is rolled up, and how are gaps handled?
26. [ ] Priority 5: credit rules for progress: which rules (0/50/100, milestone-based, or other)?
27. [ ] Future 1: in-app chat: provide an API key source and approve the cost?
28. [ ] Future 2: embedded terminal: scope and whether it is wanted now?
29. [ ] Schedule feature: run it in the Electron app on the Mac and Windows, and try the decide-by import with a real P6 or Project file
30. [ ] Schedule dev plan: check the assumptions under Questions to confirm
31. [ ] Risk limits: Low under $50k and 5 working days, High over $250k or 20 days are placeholders; is 80% the confidence level?
32. [ ] Budget: track cost by contract, by Level 2 system, or both (also covers budget, commitments, changes, forecast)
33. [ ] [S] Compare any two baselines, or the current state with any baseline, not only the latest (FUTURE_IMPROVEMENTS open item)
34. [ ] [S] Export the baseline change log as CSV for the monthly report (after baseline change tracking ships)
35. [ ] [M] Import deliverables from CSV, the reverse of the CSV export, with a preview before anything is saved
36. [ ] [S] Duplicate a whole system as a template, with new ids and no baselines
37. [ ] [M] Cut and paste a WBS branch into another system
38. [ ] [M] Compare two systems side by side (FUTURE_IMPROVEMENTS open item)
39. [ ] [M] RACI view: deliverables by person and role (manager, preparer, reviewer, approver), printable
40. [ ] [S] Export the diagram view as SVG for slides
41. [ ] [S] Remember window size and position between launches (FUTURE_IMPROVEMENTS open item)
42. [ ] [M] Keyboard access and ARIA roles for tree rows and diagram nodes (FUTURE_IMPROVEMENTS open item)
43. [ ] [S] Font size setting for tables and cards, saved per user
44. [ ] Guide side bar (project planning guide): new project checklist, daily/weekly/monthly lists and status PDF built (feature/guide-sidebar); schedule imports, templates, CSV/Excel import and autofill (steps 3-7) are on hold (DEV_PLAN_2026-12-22_guide.md)
45. [ ] Schedule and Guide features: ship when ready (schema 8); then run in the Electron app on the Mac and Windows, and try the decide-by import with a real P6 or Project file


## Done
- [x] Schedule tab: Level 1 and 2 bars, ties, milestones, opportunities with what-if sets, PDF export, own baselines, risk cards with Overview flags, Guide side bar, status report (feature/guide-sidebar, DEV_PLAN_2026-12-22)
1. [x] Contracts tab (shipped in v0.10.0, feature/contracts-tab): per-system contracts, contract deliverables with contracted dates, reporting frequency and next report due, links to WBS elements and deliverables
2. [x] Overview tab (shipped in v0.10.0, feature/overview-tab): status summary by milestone/system/Level 2, top 10 not updated, upcoming 30 days
3. [x] Resource pool / org chart (shipped in v0.10.0, feature/resource-pool): Resources tab, type-ahead person fields, reassign, sign-off role clash flag; typed names become people in the schema-7 migration
4. [x] Interface dates (shipped in v0.10.0, feature/interface-dates): Interfaces tab, one card per organization with Owes / Needs / Both; Interfaces box on the Overview in place of Budget
5. [x] Critical Path tab, option C (shipped in v0.10.0, feature/critical-path): durations in working days and predecessor links; the logic works out planned dates, float and the critical path; milestone target vs forecast; actual start/finish stamped from status (mockups: https://claude.ai/artifact/T1ApquucBNyG5QgzpDhYXT)
6. [x] Flow tab: pick a milestone or deliverable, see everything that feeds it as boxes with dates, owner, days and critical; Save PNG (v0.11.0, feature/flow-view, feature/flow-png-theme)
7. [x] Resources: click a person for their deliverables table with overlap highlight, Copy and CSV (v0.11.0, feature/resource-detail)
8. [x] Baseline compare any two, item history search, Start from baseline N (v0.11.0, feature/baseline-compare)
9. [x] Dark mode toggle with a muted CSS-variable theme (replaces the CSS theme item); Collapse to level on select; Predecessor header and wrapping (v0.11.0, feature/dark-mode-polish, feature/flow-png-theme)
10. [x] Export/import state as JSON from inside the app (feature/schema-version, v0.9.0)
11. [x] The app refuses to migrate an older database on open unless PMCL_ALLOW_MIGRATE is set (ERROR_LOG #36, v0.9.0)
12. [x] Automated tests for baseline approve, reject, undo and history (feature/lazy-tests-baseline-6, test-page.js)
13. [x] Errors #20 (copy folder linked to live) and #24 (startup error after open) fixed; live check follows links (v0.9.0, fix/errors-20-24)
14. [x] Undo (v0.3.0)
15. [x] Adding a child keeps the current selection instead of selecting the new child (v0.3.0)
16. [x] Show multiple systems stacked on top of each other in one diagram view (v0.3.0)
17. [x] Design milestones: top-bar dropdown, per-milestone WBS, deliverables and baselines (v0.3.0)
18. [x] Diagram view: a collapsed node gets a + button to expand it again (v0.5.0)
19. [x] Double-click on a WBS element starts a rename; double-click on a deliverable opens its card (v0.5.0)
20. [x] Export CSV of the Deliverables tab, with the Show filter and search applied (v0.7.0)
21. [x] Performance: skip the save when only the selection or view changed (v0.7.0)
22. [x] Milestone description and goal, and Enter in the new-milestone box adds the milestone (v0.6.0)
23. [x] Last updated: new items are stamped when created, and `cli.js set` stamps the deliverables it changes (v0.7.0)
24. [x] Resizable spreadsheet columns, with widths saved per pane (v0.7.0)
25. [x] Bug fixes #20 (partly), #21, #22, #23, #24, #29 and #35 (v0.7.0; #20 partly, #24 not yet tried in Electron)
26. [x] Baseline change tracking: change log of every change since the last baseline; approve, reject, and history per baseline (v0.7.0, schema 6)
27. [x] WBS view controls: hide/show deliverables toggle and collapse to level N (merged to main 4778b4e, shipped in v0.9.0)
28. [x] Save only the rows that changed (merged to main f8afc84, shipped in v0.9.0; ERROR_LOG #31)
29. [x] MCP tool layer: list, read, add, rename, move and snap_baseline, with the guarded write path (merged to main 550b2fe, shipped in v0.9.0)
30. [x] MCP stdio server with a live-folder guard, and cli.js set recomputes the pending change log (fix/open-items, shipped in v0.9.0; ERROR_LOG #58)
31. [x] Lazymode cleanup (merged and shipped in v0.9.0), branches stacked in this order: docs/lazymode-review (1b4bdaf), feature/lazy-cleanup-1 (e541f1d: one write path, dataFolder, dlg), feature/lazy-guard-2 (58d26ea: commitGuarded, logic.why), feature/lazy-tests-3 (24b57ac: known-bugs harness removed, saveFromPage), feature/lazy-migrations-4 (6ea0a4d: schemas 1-3 and the blob refused, one DDL), feature/lazy-ui-5 (c66e68b: one column list, statuses from logic.js), feature/lazy-tests-baseline-6 (99cef7b, baseline tests).

## Future / open
1. [ ] In-app chat panel (app calls the Claude API): needs an API key source and approval of the cost
2. [ ] Embedded terminal pane running Claude Code inside the app window: scope, and wanted now?
3. [ ] Windows package check in the workflow: stamp the version into dist-browser, hash the files, test the unzipped copy in Chrome on Windows (smoke list), and block the ship until it passes on the same hash
4. [ ] Soft-delete with restore from the last baseline (see Proposed 11)
5. [ ] Diagram: print/PDF export of the tree and diagram; fit-to-screen
6. [ ] Per-element history; optional fields on WBS elements (card with CAM and notes is partly built)
7. [ ] Per-system files or a project picker, if one system is ever shared or archived
8. [ ] Distribution: real app icon, About/menu entries, auto-update (electron-updater), Apple Silicon and code signing (ERROR_LOG #17, won't fix for now)
9. [ ] Move the single `index.html` into separate JS/CSS files (now about 1,430 lines)
10. [ ] Cover the move/reparent logic of `index.html` with tests (it is not in `logic.js`)

## Proposed (for review)
Ideas from the Dec 2026 review, not yet approved. Sizes: S = small, M = medium.

1. [ ] [S] Search box across all systems: find a WBS element or deliverable by name or code and jump to it
2. [ ] [S] Duplicate the selected element or deliverable with its children and fields (Ctrl+D)
3. [ ] [M] Multi-select for move, delete and milestone tagging
4. [x] [S] (feature/overview-tab) Overdue flag: deliverables whose planned finish has passed and whose status is not Complete
5. [ ] [S] Status roll-up on each WBS element: count of deliverables by status
6. [x] [S] (feature/overview-tab: status filter; the search box already covers manager and preparer) Filter the deliverables by status, manager or preparer, next to the Show filter
7. [ ] [S] Owner workload: deliverables per manager, preparer and reviewer across all systems
8. [ ] [M] Milestone target date, with a late flag when a tagged deliverable's planned finish is after it
9. [ ] [S] Data health check panel: validation problems, dangling milestone tags, and leaf WBS elements with no deliverables
11. [ ] [M] Restore a deleted element or deliverable from the last baseline
12. [ ] [M] Restore a backup from inside the app: list the backups folder and restore one after a confirm
13. [x] [S] (feature/backup-more: every 20 saves and on quit, newest 10 kept apart) Back up on quit and every N saves, not only once a day on start
14. [ ] [S] Monthly snapshot reminder at app start when no baseline was snapped this month
15. [x] [S] Compare any two baselines, or the current state with any baseline, not only the latest (done in v0.11.0, feature/baseline-compare)
16. [ ] [S] Export the baseline change log as CSV for the monthly report (after baseline change tracking ships)
17. [ ] [M] Import deliverables from CSV, the reverse of the CSV export, with a preview before anything is saved
18. [ ] [S] Duplicate a whole system as a template, with new ids and no baselines
19. [ ] [M] Cut and paste a WBS branch into another system
20. [ ] [M] Compare two systems side by side
21. [ ] [M] RACI view: deliverables by person and role (manager, preparer, reviewer, approver), printable
22. [ ] [S] Export the diagram view as SVG for slides
23. [ ] [S] Remember window size and position between launches
24. [ ] [M] Keyboard access and ARIA roles for tree rows and diagram nodes
25. [ ] [S] Font size setting for tables and cards, saved per user
26. [ ] [M] Critical path: link types and lag (start-to-start, finish-to-finish, +/- days), and a "level of effort" flag that keeps an item off the path (ERROR_LOG #68)
27. [ ] [S] Critical path: baseline bars under the current ones, and milestone forecast vs the last baseline's forecast (slip in days)
28. [ ] [S] "No change" button on the card and on Overview "not updated" rows: stamps Last updated without editing, for the weekly status cadence
29. [ ] [M] Weekly status view per person: their open deliverables not updated this week, with status, actual dates and notes editable in one list
30. [ ] [S] Interfaces on the Critical path: need dates as markers on the Gantt, and a flag on interfaces whose linked deliverables are critical
31. [ ] [M] Resource loading: deliverables in progress per person per week from the planned dates, with an over-allocation flag
32. [ ] [M] Risk register per system: risks linked to deliverables (probability, impact, owner, due), with open high risks on the Overview
33. [ ] [S] A reason on each pending change, required before "Approve as baseline", kept in the baseline history
34. [ ] [S] Update check: compare the running version with the latest GitHub release tag and say when a newer one exists
