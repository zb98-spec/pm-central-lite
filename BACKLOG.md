# Backlog

Open questions sit on the item they belong to. Shipped items move to Done with the version or branch that built them. Bugs live in `ERROR_LOG.md`.

## Next (by priority)

### Priority 0: Windows (end goal)
- [ ] Run the app on Windows (Electron and the Chrome package); work through the Windows checks below and fix what is slower than the Mac
- [ ] Add the Level 1 and 2 schedule calculation to `bench.js`, then run `npm run bench` on Mac and Windows and compare
- [ ] Windows installer: `npm run dist:win` on a Windows machine or GitHub Actions; check `node:sqlite` works in that build
- [ ] Windows package check in the workflow: stamp the version into dist-browser, hash the files, test the unzipped copy in Chrome on Windows, and block the ship until it passes on the same hash

### Priority 1: baseline storage
- [ ] Performance: store baselines as changes from the previous baseline, not full copies. **Schema change**: approve? (Related to the write cost in ERROR_LOG #59, but a different fix)

### Priority 2: planning
- [ ] Review the Critical path, Schedule and Flow views; they can probably be combined into one if packaged properly
- [ ] Milestone passing criteria, readable by the MCP (description and goal shipped in v0.6.0). Which fields, and who checks them?
- [ ] Mini schedules inside each deliverable (its own steps and durations) that work out its planned finish date
- [ ] What-if view: pick a milestone or deliverable, change a predecessor's duration or put items in series/parallel, and see the effect on finish and resource overlap. Lightest version: Flow view with a temporary duration override, nothing saved
- [ ] Critical path: link types and lag (SS, FF, +/- days), and a "level of effort" flag that keeps an item off the path (ERROR_LOG #68)
- [ ] Critical path: baseline bars under the current ones, and milestone forecast vs the last baseline's forecast (slip in days)

### Priority 3: reporting
- [ ] Excel (.xlsx) export (needs a library; ask first) and a monthly snapshot (with a reminder at start when none was taken) so past reports can be reproduced. Approve one, or CSV only?

### Priority 4: budget and progress
- [ ] Budget per deliverable with rollups by WBS element, milestone, contract or Level 2 system (also budget, commitments, changes, forecast). Open: which rollups, and how are gaps handled?
- [ ] Rules of credit for progress (earned value = budget x credit). Open: which rules (0/50/100, milestone-based, other)?

## Schedule tab and risk cards
- [ ] Total float and critical path for FS, SS and FF ties with lag and holidays
- [ ] Data date, actual start and finish, remaining duration, variance from the last schedule baseline
- [ ] Health list (missing predecessor or successor, negative lag, long activities, passed finish dates)
- [ ] Link rows to deliverables and milestones, with one milestone list, and build Level 1 and 2 bars from them (needs its own plan)
- [ ] Import activities from P6 or Project; try the decide-by import with a real file
- [ ] Roll schedule baselines into the project baselines (needs a mapping step)
- [ ] Show risks unmitigated or after mitigation (the toolbar switch was removed; the data is kept)
- [ ] Likelihood-weighted completion date from the open risk cards, before and after mitigation
- [ ] Risk cards: rate by likelihood and impact (worse of high cost and delay), not likelihood only
- [ ] Risk cards: contingency in dollars and days against weighted open risk, with a shortfall flag
- [ ] Risk cards: finish date with 80% confidence from repeated runs, on request (needs contingency; listed risks only)
- [ ] Risk cards: trigger, response type and last-reviewed date, shown in the weekly check
- [ ] Risk cards: link risks to deliverables, with open high risks on the Overview

## Guide side bar (not built)
Layout is the full checklist; steps are fixed; autofill always previews and fills blanks only. Full plan: https://claude.ai/artifact/JAojdfjZ2rD5nEiX9Jwi1y. Imports are on hold at your request.
- [ ] P6 (XER, XML) and MS Project (XML) schedule import with a report before saving, using `p6id` as the key; decide whether a repeated ID is refused (on hold)
- [ ] CSV and Excel import of deliverables, with a preview (`read-excel-file` approved; check its security record first) (on hold)
- [ ] Suggest systems, WBS and milestones from schedule rows; you confirm
- [ ] Templates: copy a system (new ids, no baselines) and start a new project from a template
- [ ] Autofill rules and quick forms
- [ ] Major changes: preview, then apply
- [ ] Draft messages and period-to-period status history

## Other
- [ ] Projects: an "Upgrade this project? A backup is made first" button on the home screen for an older database
- [ ] Projects: delete or archive from the home screen (needs a confirm; nothing deletes data today)
- [ ] Projects: the MCP server picks a project (today the main project only)
- [ ] Projects: the browser version remembers recent data files and offers them on a start screen
- [ ] Test: the open, new and switch code in `main.js`
- [ ] Test: the Schedule nesting limit of 12 (`validate`, edit, move, paste; a parent loop still reports as a cycle) (ERROR_LOG #73)
- [ ] Test: the move/reparent refusals in `index.html` (only the basic move is covered)
- [ ] MCP: milestone criteria tool and "not updated" query (what must they report?), try with a real MCP client, and decide: keep MCP, `cli.js`, or both? Live data stays refused unless `PMCL_MCP_ALLOW_LIVE=1`. Adding the MCP SDK needs approval
- [ ] Performance: save path is the measured limiter (182 ms for a one-node save at 5,344 nodes); then time `render()` at 5,000 items; undo keeps 100 full-state strings
- [ ] Clean up the Baselines page
- [ ] Clean up the Interfaces page; it can probably be combined with other information
- [ ] Resources: organization breakdown reflects the Level 1 breakdown, so it is clear which resources a task can pull from (design first)
- [ ] Hide columns in the deliverable table. Open: per pane or whole app, and which columns?
- [ ] Diagram zoom: buttons, mouse wheel or both; what range?
- [ ] Multiple reviewers per deliverable (each must differ from preparer and approver)
- [ ] Scope and Acceptance criteria fields on WBS elements and deliverables
- [ ] Require a note on baseline approval, pre-filled with the changed items
- [ ] A reason, impact and approver on each change (extends the report's reasons)

## Decisions for you
- [ ] Milestone dates from tagged deliverables (built), or a milestone row per system lane on the Schedule tab?
- [ ] More in Settings (stored project finish, schedule logic options)? Today finish is worked out and working days are Mon-Fri
- [ ] Was #73 (deep Schedule nesting) the bug meant by "fix this first" on 2026-12-22? If not, describe the other one
- [ ] Backup retention: newest 10 automatic and 30 other copies (`backup.js`); a different number?
- [ ] Risk limits: Low under $50k and 5 working days, High over $250k or 20 days are placeholders; is 80% the confidence level?
- [ ] Schedule rules the tab was built on; change any that are wrong:
  - An activity with a predecessor takes a duration only, no typed dates
  - Activities are typed by hand; P6 and Project files supply decide-by dates only (.mpp saved as XML first)
  - Opportunity cost is one one-time amount, separate from the dollar range on each risk
  - Set A and Set B are saved with the schedule; you pick which go in the PDF
  - A major milestone is any Level 1 milestone; duration runs from the previous one, change is against the previous baseline
  - Declined cards move to History with approved ones when a baseline is rolled
  - Compare shows the what-if against the working schedule, with a switch to the official baseline

## Hand checks (built and shipped; tick when tried)
On the Mac, installed app:
- [ ] Home screen: "Main project" has your data; Open, + New project, Rename, Projects button; a new project gets its own backups
- [ ] A database with schema 99 opened from the home screen shows a readable error and opens nothing (ERROR_LOG #24)
- [ ] Settings: Project and System tabs, project start per system, status date, holidays (a bad line keeps it open), dark mode; click outside saves, Cancel discards
- [ ] Details side bar starts at the top for a new item and keeps its place on a redraw
- [ ] Milestones: Edit milestones pop-up; matrix current after closing; same button in the Schedule tab's Milestones view; by-system dates match the tagging ("met" only when all Complete)
- [ ] WBS level stepper and Focus in tree and diagram; Focus follows a click
- [ ] Overview: minimize buttons at top left of the right-hand boxes, all six meet in the middle
- [ ] Schedule: a card clicked once switches, double-clicked opens (closed cards too); row and month lines and row highlight on Critical path, Schedule and Flow
- [ ] System bar on every tab and with two views; Flow inside Deliverables
- [ ] Lists filled on first use, by mouse and keyboard: Critical path type-ahead (add, refuse a loop), Deliverables WBS parent, Resources Reports to, Contracts + link (ERROR_LOG #66, #70-72)
- [ ] P6 ID column and card field; Guide checklist ticks, Daily/Weekly/Monthly folding (Minimize all, Show all), status report PDF
- [ ] Open `samples/reactor-project.json` (File > Import JSON, in a new project): four systems, Schedule, Critical path, Details bar

On Windows:
- [ ] All of the above, plus both PDFs, the drop card and the header
- [ ] First launch shows the home screen; `projects\<name>` appears under `%APPDATA%\pm-central-lite`; switching projects, no data crosses over
- [ ] An older-schema database is refused with a message, and migrates with a backup under `PMCL_ALLOW_MIGRATE=1`
- [ ] `node cli.js projects` and `PMCL_PROJECT` in PowerShell
- [ ] Chrome package: pick a data file, save, see an outside edit reload, open an older `schemaVersion` file, Export/Import JSON, dark mode and Guide state per browser profile

## Done
- [x] Ship steps back up and migrate every project; docs and backlog cleanup, old dev plans removed (feature/sprint-cleanup)
- [x] Guide side bar: new-project checklist, daily, weekly and monthly lists, status date, status report PDF (v0.12.0, feature/guide-sidebar)
- [x] Critical path tab Gantt chart (v0.10.0, feature/critical-path)
- [x] v0.13.1 (fix/project-guards, 2026-12-22): every project in the live folder is treated as live data; a damaged project list no longer drops projects (ERROR_LOG #74, #75)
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
- [ ] In-app chat panel (app calls the Claude API): needs an API key source and approval of the cost
- [ ] Embedded terminal pane running Claude Code inside the app window: scope, and wanted now?
- [ ] Diagram: print/PDF export of the tree and diagram; fit-to-screen
- [ ] History on the selected item (the Baselines tab already searches item history); optional fields on WBS elements
- [ ] Distribution: real app icon, About/menu entries, auto-update, Apple Silicon and code signing (ERROR_LOG #17, won't fix for now)
- [ ] Split `index.html` into separate JS/CSS files (about 2,800 lines)

## Proposed (for review)
Not yet approved. S = small, M = medium.

- [ ] [S] Search across all systems: find a WBS element or deliverable by name or code and jump to it
- [ ] [S] Duplicate the selected element or deliverable with its children and fields (Ctrl+D)
- [ ] [M] Multi-select for move, delete and milestone tagging
- [ ] [S] Status roll-up on each WBS element: count of deliverables by status
- [ ] [S] Owner workload: a count per person by role across all systems
- [ ] [M] Resource loading: deliverables in progress per person per week, with an over-allocation flag
- [ ] [S] Data health panel: validation problems, dangling milestone tags, leaf WBS elements with no deliverables, items with no owner or acceptance criteria
- [ ] [M] Restore a deleted element or deliverable from the last baseline
- [ ] [M] Restore a backup from inside the app, after a confirm
- [ ] [M] Cut and paste a WBS branch into another system
- [ ] [M] Compare two systems side by side
- [ ] [M] RACI view by person and role, printable
- [ ] [S] Export the diagram as SVG
- [ ] [S] Remember window size and position
- [ ] [M] Keyboard access and ARIA roles for tree rows and diagram nodes
- [ ] [S] Font size setting for tables and cards
- [ ] [S] "No change" button that stamps Last updated, for the weekly status cadence
- [ ] [M] Weekly status view per person: their open deliverables not updated this week, editable in one list
- [ ] [S] Interface need dates as markers on the Critical path Gantt, with a flag on those with critical deliverables
- [ ] [S] Update check against the latest GitHub release tag
