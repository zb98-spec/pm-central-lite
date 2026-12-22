# PM-Central Lite

Electron app (index.html + main.js + preload.js). Single-user, local. Data = normalized SQLite tables (schema 8)
in `pmcl.db` (OS app-data folder, `pm-central-lite/`). `store.js` maps them to the state object below. Do not touch the db directly; use `cli.js`. Current release: v0.12.0 (schema 8).

Tabs: Overview, WBS, Baselines, Deliverables (Spreadsheet, Cards by level 2, Flow), Milestones, Contracts, Resources, Interfaces, Critical path, Schedule; the system bar along the bottom (system picker, + System, Rename, Delete, one group per view, on every tab); the Guide side bar (slide tab at mid-page); header buttons Side by side, Stacked, File (Export schedule PDF, Export/Import JSON) and Settings (a Project tab: project start per system, status date, holidays; a System tab: dark mode. It saves when closed, by a click outside, Esc or Save; Cancel discards). Undo/Redo are keyboard only.

## Folders and data (keep code and live data apart)
- **Code / dev folder:** `PM-Central-lite/` (this folder). Feature branches, tests, dev runs. `npm start` uses the **dev** data copy.
- **Live folder:** `PM-Central-live/` (sibling folder). A detached checkout of `main`. The only folder that runs `cli.js` against **live** data. Never switch its branch, commit there, or run `npm start` there.
- **Projects (v0.13):** each project is its own folder with its own `pmcl.db` and `backups/`, listed in `projects.json` in the data folder (`projects.js`). The first project, "Main project", is the data already there (dir `.`, so nothing moved); new projects are in `projects/<name>/`. The app shows a home screen on every launch to pick one (Electron only; the browser version picks a data file); the header's Projects button goes back to it. `node cli.js projects` lists them and `PMCL_PROJECT=<id>` makes `get`/`set` use one other than the main project (the MCP server still uses the main project). A new project starts empty.
- **Live data:** `~/Library/Application Support/pm-central-lite/pmcl.db`. Changed only by the installed app and `cli.js` run from the live folder.
- **Dev data:** `~/Library/Application Support/pm-central-lite-dev/pmcl.db`. Made once, as a copy of live, on the first dev run. Dev never writes to live. Refresh it by deleting the dev folder and running `npm start` again.
- `PMCL_DATA=<folder>` overrides either path (the app and `cli.js` both honour it).

## End goal
The project must work as a finished app on Windows as well as the Mac. Speed and efficiency on Windows are a priority, equal to features: no change is done until it is no slower on Windows than on the Mac (startup, save, redraw on a large system). Keep code portable: `path.join` for paths, no hard-coded `/` or Mac-only folders or APIs, and the OS app-data folder for data on both. Windows builds need a Windows machine; see BACKLOG Priority 0 and Future 3.

## Shipping rule (read first)
Two separate permissions. **Merge** (a branch into `main`) needs the user to say "merge" in a message sent after the dev build was ready. **Ship** (tag, update the live folder, migrate live data, install the app) needs the user to say "ship" (or "go ahead and ship") in a message sent after the dev build was ready. A merge is not a ship. Never ship without that explicit word. "Looks good", a test pass, or a previous ship approval do not count. If the user is still testing or changing things, keep working on the branch and do not merge or install. A ship closes the installed app, so tell the user before starting one.

## Operating the data
0. Check the live folder first: `git -C ../PM-Central-live log --oneline -1` should show the last tag's commit. If it doesn't, stop and say so.
1. From the live folder: `cd ../PM-Central-live && node cli.js get > <scratchpad>/state.json` (always read first; the user may have edited in the app). The output ends with a `_base` fingerprint of the data at get time. Keep it.
2. Edit the JSON (small script or by hand). Leave `_base` as it is.
3. `node cli.js set < <scratchpad>/state.json`. It refuses, and writes nothing, if `_base` is missing or the data changed after the get (run get again and redo the edit). Otherwise it validates, backs up, strips `_base` and writes. The running app reloads automatically.
Do not run `cli.js` from the code folder against live data. Its code can be on a different schema.
- **Migrations on live data:** `PMCL_ALLOW_MIGRATE=1 node cli.js get`, run from the live folder. It migrates an older db, backing up first. Without the flag, cli.js refuses an older db and writes nothing. A dev copy (`PMCL_DATA` set) migrates on open, so never point `PMCL_DATA` at the live folder.
- The installed app also refuses to migrate an older db on open unless `PMCL_ALLOW_MIGRATE` is set (ERROR_LOG #36). Do not start the app on live data older than the code.

## State shape
Also `plan?` (schema 8), the Level 1 and 2 schedule, separate from the systems (DEV_PLAN_2026-12-22.md): `{holidays:[{date,name}], acts:[{id,p,name,kind:'bar'|'ms',level:1|2,start?,finish?,dur?,systemId?,nodeId?,milestoneId?}], ties:[{id,from,to,type:'FS'|'SS'|'FF',lag}], opps:[...], sets?:{a:[oppId],b:[oppId]}, changes:[Change], baselines:[...]}`. An opp = `{id,name,desc?,status,owner?,cost?,costNote?,scope?,decideSource:'act'|'date'|'file',decideRef?,decideBy?,leadDays?,decidedOn?,decidedBy?,applied?,archivedRev?,risks:[{id,desc?,likelihoodPct?,impact?,costLow?,costHigh?,mitigation?,owner?}],changes:[op]}` (ops and `applyOpps`/`approveOpp`/`revertOpp` in `logic.js`; `applied` keeps what approving changed, so it can be taken back). The schedule has its own baselines: `plan.changes` = pending (`planPending`), `plan.baselines` = `[{rev,date,note,acts,ties,holidays,opps,changes,decisions,milestones}]` (`approveBaseline`/`rejectPlan`); decided cards get `archivedRev` and leave the screen. Dates of an act are only what was typed; the rest is worked out by `planSchedule` in `logic.js` (never stored). `dur` is whole working days as text, `lag` a whole number (may be negative). A milestone's date is `start`. Over-constrained entries and loops are refused by `validate()`. A risk card is kept in `opps` too, with `kind:'risk'`: status Open, Mitigating, Mitigated or Realized; `likelihoodPct?`, `costLow?`, `costHigh?`, `actions?:[{id,desc?,owner?,due?,cost?,done?}]` (mitigating actions; no `risks`/`cost`). `changes` is the schedule impact if realized; `decideBy`/`decideSource` hold the date it is expected to be mitigated or realized, `decidedOn` when it was. `residual?:{likelihoodPct?,costLow?,costHigh?,schedule:'same'|'none'|'changes',changes?}` is the after-mitigation impact (`residualOf`/`asResidual`); `realizeAs:'residual'` applies that one when realized. Realized behaves like Approved (applies, `applied`), Mitigated like Rejected (`isApplied`/`isClosed` in `logic.js`).
`{milestones:[{id,name,description?,goal?,target?: YYYY-MM-DD}], orgs?:[{id,name}], systems:[{id,name,nodes:[Node],baselines:[{rev,date,note,nodes:[Node],changes:[Change],contracts?,cp?,handoffs?}],changes:[Change],contracts?:[Contract],cp?:CP,people?:[Person],handoffs?:[Handoff]}], panes, tab}`. `changes` on a system is its pending change log (changes since the last baseline); on a baseline it is the changes that baseline approved. Both are worked out from the data (`changesOf`/`pendingOf` in `logic.js`), never typed by hand. A Change is `{at, item, code, name, kind, field, old, new}`. — leave `panes`/`tab` alone. `cli.js get` adds `_base` (see above); `set` removes it.
Milestones are global (Milestones tab). One WBS per system; all deliverables are in it. A deliverable has one milestone: `ms: milestoneId` (omit when none). Milestone ids must exist in `milestones` (`validate()` checks this on current nodes, not on baselines).
Node = `{id, p, t, name, note?, ms?, ...extra}`: `p` = parent id (`''` = system root), `t` = `'w'` WBS element or `'d'` deliverable. Deliverables may also carry `manager`, `preparer`, `reviewer`, `approver`, `evmStart`, `evmFinish`, `plannedStart`, `plannedFinish`, `actualStart`, `actualFinish` (`YYYY-MM-DD`), `p6id` (text: the P6 activity ID that maps an imported P6 schedule to the deliverable; a repeat in one system is flagged red, not refused), `dur` (whole working days, Mon-Fri, as text) and `status` (Not started, In progress, Complete, On hold); omit when empty. `updated` is the Last updated stamp (`stampChanged` sets it; never typed). With a `dur`, the planned dates are worked out (`schedule`/`applySchedule` in `logic.js`) and not typed; a Complete deliverable's planned dates are locked. Status changes stamp the actual dates (`stampActuals`).
Contract (schema 7, per system) = `{id, number?, name?, vendor?, pm?, value?, start?, end?, status?, notes?, freq?, lastReport?, wbs?:[WBS node id], items?:[{id, name?, due?, done?, links?:[deliverable id]}]}`: all values text; dates `YYYY-MM-DD`; `status` Active, On hold, Closed; `freq` Weekly, Biweekly, Monthly, Quarterly, Annually, As required. Next report due = `lastReport` (or `start`) + `freq` (`nextReport` in `logic.js`). CP (critical path) = `{links?:[[fromId,toId]], start?: YYYY-MM-DD}`: finish-to-start links between deliverables and the project start; the critical path (float 0) is worked out, never stored (`crit` is an unused legacy key). A system may not have more than 250 deliverables in one unbroken chain of links (`MAX_CHAIN`; `validate()` refuses it, the page refuses the link). A deliverable with no duration and no links does not set the finish and is never critical. Both are copied into a baseline when it is approved and are in the change log; links must name items that exist in the same system (or the baseline's own nodes); the page drops links to an item it deletes.
Person (schema 7, per system, the resource pool) = `{id, name, org?: orgs id, title?, email?, reportsTo?: person id, left?: YYYY-MM-DD, imported?: '1'}`. Person fields hold a person id: node `manager`, `preparer`, `reviewer`, `approver`, `cam`; contract `pm`; handoff `fromPerson`, `toPerson` (text that is no id still shows as is). Preparer, reviewer and approver should be three different people (flagged red, not refused). People are not in baselines. `orgs` (global) lives in meta.
Handoff (schema 7, per system, interface dates) = `{id, name?, fromOrg?, fromPerson?, toOrg?, toPerson?, need?: YYYY-MM-DD, links?:[deliverable id], status?: 'Complete', keptOpen?: '1'}`. Planned date = the latest planned finish of the linked deliverables (worked out, never stored). In baselines and the change log, like contracts.
Storage (schema 8, `store.js`; `plan` is one JSON value in `meta`, and 7 -> 8 only sets the number; migrations run from schema 4 only, older dbs and the old JSON blob are refused, not migrated): tables `meta` (schema, milestones, panes, tab), `systems`, `nodes`, `baselines`, `baseline_nodes`, `changes` (rev 0 = a system's pending changes; rev n = the changes baseline n approved). Any node key other than `id, p, t, name, note, ms` is kept as JSON in the node's `props` column, so a new field needs no schema change and no migration. `systems` and `baselines` have `contracts`, `cp` and `handoffs` columns, and `systems` has `people` (JSON text, null when empty; the key is then absent from the state). The 6 -> 7 migration turns typed person names into people.
- Data files (browser mode, Export/Import JSON): the state plus `schemaVersion` (= `SCHEMA`); `readFile`/`writeFile`/`MIGRATIONS` in `logic.js`; a newer file is refused. Export holds `schemaVersion`, `exportedAt`, `milestones`, `orgs` (when set), `systems`, `plan` and `guide` (when set).
- Array order = sibling order. Codes (1, 1.1, ...) and levels are derived, never stored.
- Rules: WBS max 6 levels deep; deliverables (`t:'d'`, always L7) can hang off any WBS node or the root and have no children; WBS nodes can't be children of deliverables.
- ids: unique 7-char alphanumeric strings.
- Snap a baseline in the app (the Baselines tab, "Approve as baseline"), which also records the approved changes. A baseline written by hand must still carry `changes: []`, or its history shows no changes. Nothing is locked; diffs are computed by id.

`guide?: {statusDate?: YYYY-MM-DD, summary?, summaryDate?, reasons?: {key: {text, was}} (why a key date or scope moved; `keyChanges`), skip?: {stepId: '1'}, log?: {YYYY-MM-DD: {seen?: {groupId: '1'}, done?: '1', open?: '5'}}, week?: {...}, month?: {...}}` = the Guide side bar's check history, keyed by day, the week's Monday, or the first of the month (`periodKey`; last 400 of each; `dailyItems`, `weeklyItems`, `monthlyItems` in `logic.js` work out the items) and steps marked not needed (the ticks themselves are worked out by `guideSteps` in `logic.js`, never stored). Kept in `meta`; no schema change.

Settings (header button): project start per system (`cp.start`), status date (`guide.statusDate`), holidays (`plan.holidays`) and dark mode (browser localStorage, not data). Milestones by system (`msBySystem` in `logic.js`) is worked out from tagged deliverables, never stored; the milestone editor is the Edit milestones pop-up.

## Backlog
Software tasks live in `BACKLOG.md` (checkbox list). Add/tick items there when asked; keep entries one line.

## Layout
- `index.html` UI (vanilla JS, no framework) · `logic.js` pure rules (levels, cycles, diff, validate; shared by app, cli, tests)
- `main.js` Electron main (projects, backup, outside-edit watcher) · `projects.js` (the project list; no electron) · `preload.js` · `cli.js` · `store.js` (tables <-> state object, migration; node:sqlite) · `backup.js` · `test.js`
- `mcp-server.js` (stdio) + `mcp-tools.js` (tool layer, same write guard as `cli.js set`) · `build-browser.js` (browser package: `index.html` + `logic.js`) · `bench.js` (speed check) · tests: `test.js` (logic, store), `test-cli.js`, `test-page.js` (page in a vm, helpers in `test-lib.js`), `test-mcp.js`, `test-win.js` (Windows-readiness checks that run on any OS, and the browser `fileApi` with fake pickers)
- `npm test` runs all five test files. Run it after changing `logic.js`, `store.js`, `cli.js`, `mcp-*.js` or `index.html`. Node lives in `~/.local/node/bin` (on PATH via `~/.zprofile`).
- Data: see "Folders and data" above; backups in `backups/` beside each db.
- Electron has no `prompt()`; use `ask()`. Keep it simple: one file UI, no new dependencies without asking.

## Docs
`ERROR_LOG.md` (bugs: open, fixed, won't-fix) · `BACKLOG.md` (next tasks, open questions, done, future ideas). Open questions sit on their item.

## Run
`npm start` (dev, dev data) · `npm run bench` (speed check; run on Mac and Windows and compare) · `npm run dist:browser` (browser package in `dist-browser/`) · `npm run dist:mac` / `npm run dist:win` (installers; Windows builds need a Windows machine) · `npm run install:mac` (build, copy to `/Applications`, add to Dock).
- `npm run mcp` (MCP server, stdio, no dependency). Dev data by default; the live database is refused unless `PMCL_MCP_ALLOW_LIVE=1` is set (set only after ship).

## Feature workflow (every feature, in order)
0. Refresh dev data only if the user asks. Read `BACKLOG.md` and `ERROR_LOG.md`.
1. Start a branch `feature/<name>` from `main` (or from the branch it builds on, and say so).
2. Build the feature. Any change to `logic.js` or `store.js` gets a case in `test.js`. Schema changes bump `SCHEMA` in `store.js` and add a migration with a backup.
3. Test: `npm test`, plus a dev run (`npm start`, dev data).
4. Launch the dev window and ask the user to confirm. Stop and wait. Do not merge.
5. Iterate on the branch for as long as the user keeps asking for changes. Each round needs a new confirmation.
6. Ship only after the user says "ship" (see the shipping rule). Then, in this order:
   a. Tell the user the ship is starting. Close the installed app.
   b. Back up live data: `cp` the live `pmcl.db` to `~/Documents/PM-Central-backups/ship-vX.Y.Z/` (durable; the scratchpad can be cleared).
   c. Merge the branch into `main` (needs "merge"). Bump `version` in `package.json`. Tag `vX.Y.Z` (needs "ship").
   d. Update the live folder: `cd ../PM-Central-live && git checkout --detach main`.
   e. If the schema changed: from the live folder run `PMCL_ALLOW_MIGRATE=1 node cli.js get`. This runs the migration, which backs up first. Check the schema and node count.
   f. Install: `npm run install:mac` (from the code folder). Open the app and check the version and data.
   g. Push `main` and the tag to GitHub (`git push origin main vX.Y.Z`; it must be a fast-forward). Delete merged `feature/*` branches, local and remote, only after `git log main..<branch>` shows 0 commits and the user agrees.
7. Docs: move the item in `BACKLOG.md` to Done with the version or branch that built it. Add new bugs to the Open table of `ERROR_LOG.md`; when a bug is fixed, move it to Fixed with the fix commit and branch. Update `CLAUDE.md` if the data shape changed (schema number, state shape, storage).
8. Summary, in this format:
    - **Changed:** what was built or fixed
    - **Tests:** `npm test` result and what was checked in the app
    - **Git:** branch, merge commit, tag
    - **Next:** 3 recommended features
