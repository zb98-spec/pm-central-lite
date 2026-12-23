# Handoff: Level 2 sprint (saved 2026-12-23)

Branch `feature/level2-schedule` (built on `feature/sprint-cleanup`, which is not merged either). Nothing is merged or shipped.
Follow CLAUDE.md: no merge without "merge", no ship without "ship". Plan: DEV_PLAN_LEVEL2.md.

## Done
Level 2 phases 1-5 and the details panel (bottom bar or right side, editable or read only), reviewed and app tested. `npm test` passed.

## Left
1. Last findings (below). A fix builder was part way through; see the `level2 WIP` note at the end.
2. `npm test`, then an app check in the dev window on the Mac (cloud runs cannot do this), then the user's check.
3. Update BACKLOG.md and ERROR_LOG.md. Schema 9 ships with this work. Windows test is later.

## Last findings
1. Panel edit then delayed redraw moves focus to the tree; typing in search then acts on rows.
2. Panel "Duration (days)" on a repeated row shows the all-unit span but saves per unit.
3. Risk/opportunity card click dropped after a panel edit, or first click with the panel closed.
4. Delayed redraw destroys the control just clicked in the main area.
5. Edit with an unknown person name in a field opens two dialogs.
6. Panel selects save on every keyboard step.
7. Unit rows highlight as drop targets but do nothing.
8. Field being edited is lost on quit.
9. A system milestone cannot get a Level 2 row by hand (nothing sets act.systemId); a duplicate project milestone is made. Add a System picker.
10. Arrow keys leave the selected row under the sticky header.
11. "Add milestone"/"Delete" close the Edit milestones pop-up (need type="button").
12. "1 working days late".
13. Read-only details show "Unit: false".
14. Line of balance: hovering a legend entry fades its own series.
15. Line of balance: quarter labels overlap on long spans (screen and PDF).
16. Line of balance: wider than its box; too short with few units.
17. PDF Gantt clips labels at the right edge.
18. Dark mode: Level 2 row list and cards side panel unreadable.
19. Negative risk cost accepted; panel stores height past its cap; panel stays open across tabs.

## level2 WIP (merged)
Fixed, not checked in a browser: 1, 10, 11, 13. Partly: 12 ("days late" text in `fcast` and `vt` remains). Not started: 2-9, 14-19, and arrow-key speed (about 77 ms at 16 units).

Notes for the rest:
- 2: use the list's per-unit value (`a.dur`, else from typed start/finish) in `actDetail` for a repeated leaf.
- 3: in the `oppcard` 250 ms timer find the card by data-id, not `a.isConnected`.
- 4: if a form control in `main`/`#sysbar` has focus when `detFlush` ends, redraw the panel only and render on focusout.
- 5: have `detFlush` keep its promise; `detedit` waits for it.
- 6: flag keyboard changes on panel selects; save those on Enter or blur.
- 7: in the `.schr` dragover handler ignore ids not in `plan.acts`.
- 8: `main.js` closes the db on `before-quit`, before the window unloads: move `closeProject` to `will-quit`, add a synchronous `saveNow` IPC, skip `askHandoffs` while closing.
- 9: System select on the activity card and panel; `editAct` accepts `systemId`; `previewMsLinks` offers rows whose system has its own milestone of that name; `syncMsRows` never auto-adds an existing name.
- 14: give legend and series a `data-s`; fade on mouseover.
- 15: skip a quarter/year label that would overlap the last.
- 16: measure `.schlob` after render and redraw to fit.
- 17: about 90 px right padding in `pdfHTML`.
- 18: theme variables for `.schl`, `.schside`, `.opc`, `#guide`.
- 19: refuse negative risk costs in `settleOpp`; store the panel's real height; close it on tab change.
