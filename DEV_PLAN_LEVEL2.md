# Dev plan: Level 2 schedule

Branch `feature/level2-schedule`, from `feature/sprint-cleanup` (that branch is not merged). Approach agreed 2026-12-23; all details agreed 2026-12-23. Mockups: https://claude.ai/artifact/TZFao93csBqx3geiHDawPa

## What exists today
- Schedule rows are `plan.acts` (bars and milestones) with FS, SS and FF ties and lag; dates are worked out by `planSchedule`, never stored.
- A bar with no predecessor takes any two of start, finish, duration. The third is worked out but not shown in the card's boxes. A bar with a predecessor takes a duration only.
- Schedule milestone rows are separate from the Milestones tab. `acts[].milestoneId` exists but the page does not use it.
- One row can be selected. Copy and paste works on that row and what is under it.

## Requested changes and proposed design

### 1. Autofill start, finish, duration
- In the card and directly in the row list: two entries fill the third at once. The filled one is shown in grey.
- Editing afterwards: change **duration** -> finish moves; change **start** -> finish moves, duration kept; change **finish** -> duration changes, start kept.
- Tied rows: start and finish show as worked out and read-only.
- Stored data is unchanged (two typed values).

### 2. Rename the tab
- "Schedule" becomes "Level 2" (decided). The Level 1 / Level 1 + 2 switch stays.

### 3. Link in click order
- Selection keeps click order and shows 1, 2, 3 on the rows. **Ctrl+F2** ties them FS, lag 0, in that order. **Cmd+L** on Mac and a Link button do the same. No unlink command (decided); ties are removed in the card.
- Refused links (loop, summary row) are reported and nothing is half-linked. Typed dates that the ties would clear are confirmed once for the whole string.

### 4. Multi-select, copy and paste
- Ctrl+click (Windows) or Cmd+click (Mac) adds or removes a row; Shift+click takes a range.
- Copy and paste carry every selected row, what is under them, and the ties among them. Delete, indent and outdent act on the selection too.

### 5. Project and system milestones
- One milestone list (Milestones tab). Each milestone is either **project** (default, spans all systems) or **belongs to one system** (`milestone.systemId`).
- A deliverable can be tagged with a project milestone or one of its own system's.
- The schedule's milestone rows link to the list (`milestoneId`): same name, target shown as a marker, forecast from the ties, difference in working days. Matching names are linked once, with a preview.
- A system milestone can name the project milestone it **rolls into**; the project date is the latest of its feeders (done as ties underneath, so the date engine does not change).
- A per-unit milestone has a date for each unit and one for the full plant (the latest unit).
- Official forecast: the Level 2 ties, with a warning when tagged deliverables finish later.

### 6. Multiple units
- Project Settings: number of units, and optional names (`plan.units`).
- A row (or a group of rows) can be marked **Repeat per unit**. Rows not marked happen once.
- A unit takes its timing from the **previous task, same unit** (fabrication -> shipping -> install), the **same task, previous unit**, or **both**; the latest date wins.
- The previous-unit rule: after it finishes (FS + lag), staggered (SS + lag), or N lines or crews (unit n follows unit n-N). Spacing and lines can both apply.
- Ties between rows: repeated to repeated = same unit (or offset); once to repeated = every unit or first unit; repeated to once = after the last unit, or a chosen one.
- Per-unit changes: duration, lag or a "not before" date for one unit.
- A milestone can be per unit.
- How: a pure function expands repeated rows into one row per unit (ids derived, never stored) and the existing date engine runs on the result. Change the template once and every unit follows.
- Single rows or a whole group can repeat. A repeated group moves as one block with one unit rule.
- Views, all three: rolled-up rows that open into units (default), group by unit, line of balance.
- A 4-pack is a plant with 4 units; the unit count is set per project.
- A row happens once per plant or once per unit. Nothing happens several times per unit or is shared between units (decided).
- Opportunities and risks apply to all units or to chosen units. A new change type alters the unit rule, such as series to parallel.
- Also touched: baselines, PDF export, Details bar, `validate()`, import/export, MCP.

## Storage
No new tables or columns: units live in `plan`, milestone scope in `milestones`, both JSON. The number must still rise if schema 9 ships before this does, so that an older build refuses a file whose repeats it would calculate wrongly.

## Easy wins (all approved, except unlink)
Edit name, days, start and finish in the row list; delete, indent and outdent several rows; arrow keys and Shift+arrows; milestone forecast against target; Details bar shows what-if dates correctly.

## Phases (each: tests, then your check in the dev window)
1. Rename, autofill, editing in the row list, Details bar shows what-if dates correctly.
2. Multi-select, copy/paste, link, arrow keys.
3. Project and system milestones, linked to the schedule.
4. Unit settings and the repeat calculation (logic and tests first).
5. Unit views, per-unit changes, PDF. Speed check with 16 units on Mac and Windows.

## Order
These changes first; Windows testing later (decided).

## Agreed details
1. Every Level 2 milestone row is in the milestone list; adding one on Level 2 adds it to the list. Existing rows are matched by name, with a preview.
2. A per-unit milestone has a target for each unit (with a fill from unit 1 plus spacing); the full-plant target is the last unit's.
3. Repeating applies to Level 2 only. WBS, Deliverables and Critical path tabs are unchanged and use the full-plant date of a per-unit milestone.
4. Default ties: once -> repeated reaches every unit; repeated -> once waits for the last unit. Both can be changed on the tie.
5. A single unit can be given its own duration, lag or "not before" date.
6. Single rows are the default; a group repeats only when marked. No repeat inside a repeating group.
7. Lowering the unit count warns first, then drops the removed units' changes.

Smaller ones: units are named Unit 1 to N and can be renamed; copy and paste keeps repeat settings; critical path can be shown to one unit's milestone; baselines record repeat settings and compare by unit; PDF prints the view on screen.

## Agents
Per phase: one builder, then a reviewer and an app tester side by side. Builders run in parallel only where they touch different code (phase 4: engine and Settings; phase 5: line of balance apart from the other views). Agents use scratch data only and do not commit, merge or push.

## Shared data shapes (all builders follow these)
All optional; absent means today's behaviour. All in the JSON of `plan` or `milestones`: no table changes, no schema bump (ships with schema 9).
- `plan.units = {count, names?: [text]}`: count 1-64, absent = 1. Unit n is 1-based.
- `act.repeat = {chain?: {type: 'FS'|'SS', lag}, lines?: n}`: the row happens once per unit. `chain` = unit n also follows unit n-1 of this row; `lines` = unit n follows unit n-lines (FS, chain lag). "Previous task, same unit" is just the row's ordinary ties. A group (row with rows under it) may have `repeat`: it moves as one block; no `repeat` inside it.
- `act.unit = {"2": {dur?, lag?, notBefore?}}`: changes for one unit.
- `tie.units`: `'same'` (default, repeated to repeated) | `'all'` (default, once to repeated) | `'first'` | `'last'` (default, repeated to once) | a unit number. `tie.offset` (whole number, with 'same'): unit n follows unit n-offset.
- Instances are derived, never stored: id `<actId>~<n>`. `planSchedule(plan)` expands inside and returns `dates`/`issues` for instance ids, and for the row's own id the roll-up of its instances (`summary: true`). Existing callers keep working.
- Opportunity and risk ops may carry `units: [n, ...]` (absent = all). New op `{op: 'chain', act, chain?, lines?, units?}` (series to parallel: no chain, no lines).
- `milestone.systemId?` (absent = project milestone), `milestone.rollsInto?` (project milestone id, system milestones only), `milestone.perUnit?: '1'`, `milestone.targets?: {"2": date}` (per unit; full plant = latest).
- Every Level 2 milestone row (`kind: 'ms'`) has `milestoneId`; a row for a per-unit milestone happens once per unit. A roll-up is the latest of its feeders (same result as FS ties).
- Added by the engine: `act.unit[n].off = '1'` (row removed for that unit) and `.rule = {chain?, lines?}` (replaces `repeat` for that unit); `tie.unit = {"n": {type?, lag?, off?}}` (n = successor's unit, or the predecessor's when the successor happens once). Cards with `units` use these. A tie from a repeated row to a once row with `'last'`/`'all'` waits for whichever unit finishes last.
- Lowering the unit count: warn, then drop `act.unit`, `targets` and chosen-unit references above it.
- `validate()` checks every field above.
