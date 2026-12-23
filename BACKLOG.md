# Backlog

Open questions sit on the item they belong to. Shipped items move to Done with the version or branch that built them. Bugs live in `ERROR_LOG.md`.

## Next (by priority)

### Priority 0: Windows (end goal)
1. [ ] Windows: run the app on Windows (ci/windows-build), measure startup, save and redraw on a large system against Mac, and fix what is slower
2. [ ] Run `npm run bench` on Mac and Windows and compare (`bench.js` is in the repo)
3. [ ] Windows installer: `npm run dist:win` on a Windows machine or GitHub Actions; check `node:sqlite` works in that build
4. [ ] Add the Level 1 and 2 schedule calculation to bench.js, then time it and the Schedule tab redraw on Mac and Windows

### Windows test list for v0.13.0 (run on a Windows machine, Electron app and Chrome package; tick when done)
Automated and OS-independent already: `test-win.js` (paths, backup names, CRLF/BOM, dates in other time zones, the browser file API with fake pickers). Still to do by hand:
- [ ] Electron: first launch shows the home screen; Open, + New project (folder `projects\<name>` appears under `%APPDATA%\pm-central-lite`), Rename, the Projects button, switching back and forth with no data crossing over.
- [ ] Electron: an older-schema database refuses on open with a message on the home screen (migration only with `PMCL_ALLOW_MIGRATE=1`), and migrates with a backup when allowed.
- [ ] Electron: open `samples\reactor-project.json` through File > Import JSON; check four systems, the Schedule tab, Critical path and the Details side bar.
- [ ] Electron: system bar on every tab, Details side bar (WBS, Deliverables cards, Critical path, Flow, Schedule rows and cards), Settings tabs and click-outside save, P6 ID column, Guide folding.
- [ ] Electron: `npm run bench` against the Mac numbers; startup, save and redraw on the reactor and a large system; `node cli.js projects` and `PMCL_PROJECT` in PowerShell.
- [ ] Chrome package (`dist-browser`): pick a data file, save, edit the file outside and see the reload, open an older `schemaVersion` file (migrates), Export/Import JSON, dark mode and Guide state kept per browser profile.
- [ ] Windows installer (`npm run dist:win`): `node:sqlite` works in the packaged app.

### Checks to do after v0.12.0 (from the 2026-12-22 session)
- [ ] Settings button: project start per system, status date, holidays (bad line keeps the pop-up open), dark mode inside it, Cancel changes nothing.
- [ ] Milestones tab: Edit milestones pop-up (rename, target, description, goal, add, delete); the matrix is current after closing; the Schedule tab's Milestones view has the same button.
- [ ] Milestones by system: each system's date and the Project row's named system match the tagging (latest finish of tagged deliverables; "met" only when all Complete).
- [ ] WBS toolbar: Expand all / Collapse all are gone; the stepper and Focus work in the tree and the diagram.
- [ ] Overview: the right-hand boxes' minimize buttons sit at their top left, all six meet in the middle.
- [ ] Decide: milestone dates from tagged deliverables (built) or a milestone row per system lane on the Schedule tab.
- [ ] Decide: more in Settings (a stored project finish, schedule logic options); today finish is worked out and working days are fixed Mon-Fri.
- [ ] Guide steps 3-7 (P6 and Project import, system suggestions, templates, CSV/Excel import, autofill) are not built.
- [ ] fix/critical-path-limits: in the app, check the Critical path tab's type-ahead (add, refuse a loop), the WBS parent list on the Deliverables sheet, Reports to on Resources and + link on Contracts (open each with the mouse and the keyboard).
- [ ] Windows: Schedule tab, both PDFs, drop card, Settings, Milestones views, header never run on Windows; run `npm run bench` there.
- [ ] ERROR_LOG #24: start the app on a copy with schema 99 and open it from the home screen; expect the readable error on the home screen and nothing opened (since projects, the error no longer quits the app).
- [ ] Clean up: delete the old DEV_PLAN_2026-12-22*.md files if not wanted.

### Asked 2026-12-22 (feature/ui-changes)
- [ ] Check in the app after v0.13.0: home screen shows "Main project" with your data; Details bar starts at the top for a new item and keeps its place on a redraw
- [ ] Decide: was #73 (deep Schedule nesting) the bug meant by "fix this first" on 2026-12-22? If not, describe the other one
- [ ] Clean up: delete `~/Documents/PM-Central-backups/dev-before-refresh-2026-12-22-1909` when the old dev data is not wanted
- [ ] Clean up: delete the merged local branches `feature/ui-changes` and `fix/critical-path-limits` (needs your yes)
- [ ] Resources: make the organization breakdown reflect the Level 1 breakdown, so it is clear which resources can be pulled from for a task (design to settle first; see the question under Resources in the session notes)
- [ ] Clean up the Baselines page
- [ ] Clean up the Interfaces page; it can probably be combined with other information if packaged properly
- [ ] Review the Critical path, Schedule and Flow views; they can probably be combined into one if packaged properly
- [ ] Schedule tab: show risks unmitigated or after mitigation (the toolbar switch was removed on 2026-12-22 so nothing in the chart depends on it; the cards still show their after-mitigation lines and the data is kept)
- [ ] Check in the app: Focus follows a click; a Schedule card clicked once switches, double-clicked opens (also closed cards); the system bar on every tab and with two views; Flow inside Deliverables; row lines, month lines and row highlight on Critical path, Schedule and Flow

- [ ] Projects: in the installed app, an "Upgrade this project? A backup is made first" button on the home screen for an older database (today it refuses without `PMCL_ALLOW_MIGRATE`)
- [ ] Projects: the browser version remembers recent data files and offers them on a start screen
- [ ] Projects: automated test for the open, new and switch code in `main.js`
- [ ] Test: the Schedule nesting limit of 12 (`validate`, edit, move, paste; a parent loop still reports as a cycle) (ERROR_LOG #73)
- [ ] Projects: a template for new projects (a new project starts empty for now)
- [ ] Projects: delete or archive a project from the home screen (needs a confirm; nothing deletes data today)
- [ ] Projects: the MCP server picks a project (today it uses the main project)
- [ ] Check in the app: the home screen on launch, Open, + New project, Rename, the Projects button, a new project's own backups; open the Reactor sample (samples/reactor-project.json, File > Import JSON) 
- [ ] P6 ID: use `p6id` as the key when the P6 schedule import is built (Guide step 3); decide whether a repeat should be refused
- [ ] Check in the app: Settings tabs, click outside saves, Cancel discards (dark mode too); P6 ID column and card field; Guide Daily/Weekly/Monthly sections fold (Minimize all, Show all)

### Priority 1: baseline change tracking
1. [ ] Performance: store baselines as changes from the previous baseline, not full copies. Schema change (ERROR_LOG #59): approve?

### Priority 2: planning
1. [ ] Data model: one migration for budget per deliverable and the calendar setting (dependencies shipped in v0.10.0 as `cp` links). Approve, and list the fields?
2. [ ] Planning still open: Gantt view for the Critical path tab, and the Level 1 and 2 schedule against milestones (calendar, holidays, ties and the Schedule tab shipped in v0.12.0). Which first?
3. [ ] Milestone passing criteria, readable by the MCP (description and goal shipped in v0.6.0). Which fields, and who checks them?
4. [ ] Mini schedules inside each deliverable (its own steps and durations) that work out the deliverable's planned finish date (asked 2026-12-19)
5. [ ] What-if view: pick a milestone or deliverable, change a predecessor's duration or put items in series/parallel, and see the effect on its finish and on resource overlap. Lightest version: the Flow view with a temporary duration override, nothing saved (asked 2026-12-19, reviewer feedback #4)

### Priority 3: reporting
1. [ ] Reporting: Excel (.xlsx) export (needs a library; ask first) and a monthly snapshot so past reports can be reproduced. Approve one, or CSV only? (PDF status report and the Overview shipped.)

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
8. [ ] Backup retention: automatic copies keep the newest 10 and other copies the newest 30 (`backup.js`); decide if a different N is wanted
9. [ ] Schedule tab: likelihood-weighted completion date from the open risk cards (before and after mitigation)
10. [ ] Schedule tab: total float and critical path for FS, SS and FF ties with lag and holidays
11. [ ] Schedule tab: health list (missing predecessor or successor, negative lag, long activities, passed finish dates)
12. [ ] Schedule tab: data date, actual start and finish, remaining duration, variance from the last schedule baseline
13. [ ] Schedule tab: link rows to deliverables and milestones, with one milestone list (needs its own plan)
14. [ ] Risk cards: rate by likelihood and impact (worse of high cost and delay), in place of likelihood only
15. [ ] Risk cards: contingency in dollars and days, shown against weighted open risk, with a shortfall flag
16. [ ] Risk cards: finish date with 80% confidence from repeated runs, on request (builds on item 15; listed risks only)
17. [ ] Scope: Scope and Acceptance criteria fields on WBS elements and deliverables (no schema change)
18. [ ] Scope: require a note on baseline approval, pre-filled with the changed items so reasons can be typed
19. [ ] Scope: list elements with no deliverables, owner or acceptance criteria
20. [ ] Risk cards: trigger, response type and last-reviewed date, shown in the weekly check
21. [ ] Changes: a reason, impact and approver on each change (extends the report's reasons)
22. [ ] Schedule: run it in the Electron app on Mac and Windows, and try the decide-by import with a real P6 or Project file
23. [ ] Schedule dev plan: check the assumptions under Questions to confirm
24. [ ] Risk limits: Low under $50k and 5 working days, High over $250k or 20 days are placeholders; is 80% the confidence level?
25. [ ] Budget: track cost by contract, by Level 2 system, or both (also covers budget, commitments, changes, forecast)
26. [ ] Guide steps 3-7 not built: schedule imports (P6 and Project), system suggestions, templates, CSV/Excel import and autofill (DEV_PLAN_2026-12-22_guide.md)


## Done
- [x] v0.13.0 (feature/ui-changes, fix/critical-path-limits, 2026-12-22): Projects (one database each, home screen on every launch, `cli.js projects`, `PMCL_PROJECT`), Details side bar, Settings in Project and System tabs saved on close, P6 ID column, system bar on every tab, Flow inside Deliverables, gridlines and row highlight, Guide section folding, Reactor sample, browser data files upgraded on load, critical path limits and large-list speed (ERROR_LOG #65-68, #70-72)
- [x] v0.12.0 (feature/guide-sidebar, 2026-12-22): Settings button, Milestones by system (matrix, swimlane, dot plot) with an Edit milestones pop-up, WBS level stepper and Focus, Overview minimize, Baselines filters and Revert, stacked layout with linked zoom, copy/paste and drop-into on the Schedule tab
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
4. [ ] Diagram: print/PDF export of the tree and diagram; fit-to-screen
5. [ ] Per-element history; optional fields on WBS elements (card with CAM and notes is partly built)
6. [ ] Per-system files or a project picker, if one system is ever shared or archived
7. [ ] Distribution: real app icon, About/menu entries, auto-update (electron-updater), Apple Silicon and code signing (ERROR_LOG #17, won't fix for now)
8. [ ] Move the single `index.html` into separate JS/CSS files (about 2,800 lines)
9. [ ] Cover the move/reparent logic of `index.html` with tests (it is not in `logic.js`)

## Proposed (for review)
Ideas from the Dec 2026 review, not yet approved. Sizes: S = small, M = medium.

1. [ ] [S] Search box across all systems: find a WBS element or deliverable by name or code and jump to it
2. [ ] [S] Duplicate the selected element or deliverable with its children and fields (Ctrl+D)
3. [ ] [M] Multi-select for move, delete and milestone tagging
4. [ ] [S] Status roll-up on each WBS element: count of deliverables by status
5. [ ] [S] Owner workload: deliverables per manager, preparer and reviewer across all systems
6. [ ] [S] Data health check panel: validation problems, dangling milestone tags, and leaf WBS elements with no deliverables
7. [ ] [M] Restore a deleted element or deliverable from the last baseline
8. [ ] [M] Restore a backup from inside the app: list the backups folder and restore one after a confirm
9. [ ] [S] Monthly snapshot reminder at app start when no baseline was snapped this month
10. [ ] [M] Import deliverables from CSV, the reverse of the CSV export, with a preview before anything is saved
11. [ ] [S] Duplicate a whole system as a template, with new ids and no baselines
12. [ ] [M] Cut and paste a WBS branch into another system
13. [ ] [M] Compare two systems side by side
14. [ ] [M] RACI view: deliverables by person and role (manager, preparer, reviewer, approver), printable
15. [ ] [S] Export the diagram view as SVG for slides
16. [ ] [S] Remember window size and position between launches
17. [ ] [M] Keyboard access and ARIA roles for tree rows and diagram nodes
18. [ ] [S] Font size setting for tables and cards, saved per user
19. [ ] [M] Critical path: link types and lag (start-to-start, finish-to-finish, +/- days), and a "level of effort" flag that keeps an item off the path (ERROR_LOG #68)
20. [ ] [S] Critical path: baseline bars under the current ones, and milestone forecast vs the last baseline's forecast (slip in days)
21. [ ] [S] "No change" button on the card and on Overview "not updated" rows: stamps Last updated without editing, for the weekly status cadence
22. [ ] [M] Weekly status view per person: their open deliverables not updated this week, with status, actual dates and notes editable in one list
23. [ ] [S] Interfaces on the Critical path: need dates as markers on the Gantt, and a flag on interfaces whose linked deliverables are critical
24. [ ] [M] Resource loading: deliverables in progress per person per week from the planned dates, with an over-allocation flag
25. [ ] [M] Risk register per system: risks linked to deliverables (probability, impact, owner, due), with open high risks on the Overview
26. [ ] [S] Update check: compare the running version with the latest GitHub release tag and say when a newer one exists
