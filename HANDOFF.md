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
