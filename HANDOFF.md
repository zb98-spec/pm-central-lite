# Handoff: Level 2 sprint (saved 2026-12-23)

Branch `feature/level2-schedule` (built on `feature/sprint-cleanup`, which is not merged either). Nothing is merged or shipped.
Follow CLAUDE.md: no merge without "merge", no ship without "ship". Plan: DEV_PLAN_LEVEL2.md.

## Done
Level 2 phases 1-5 and the details panel (bottom bar or right side, editable or read only), reviewed and app tested. `npm test` passed.

## Fixed (2026-12-24)
All findings from the last review (1-19) are fixed, and Up/Down now repaints only the selection (headless Chrome, 16 units: 36-41 ms full redraw, 6 ms with the panel open, 0.3 ms closed). `npm test` passed.
Checked in headless Chrome with the reactor sample (fake data layer): 1, 3 (mouse clicks), 4, 8 (page side), 10, 11, 14, 15, 16, 17 (no label past the PDF page's chart), 18, 19, selection repaint against a full redraw. 2 by screenshot.
Checked in Electron with scratch data: a field still being edited survives both closing the window and quitting (it was lost before).
Covered by tests only: 6, 7, 9, 12. Checked by reading only: 5, 13.

## Left
1. App check in the dev window on the Mac, then the user's check. Not yet seen in the real app: 5 (unknown name, then Edit: one dialog at a time), 6 with real arrow keys (Windows steps a closed list; the Mac opens it), 7 by dragging, 9 (System picker on card and panel, relink preview), 12, the Export PDF file itself.
2. Update BACKLOG.md and ERROR_LOG.md. Schema 9 ships with this work. Windows test is later (include quit and close with a field being edited, and keyboard use of panel lists).

## Judgement calls to confirm
- A row whose name exists only as another system's milestone is left unlinked until it is given that system (or linked from the preview).
- Line of balance rows now stretch to fill the box, with no maximum (two units give two tall rows).
- A new person name typed in a field and not yet confirmed is not saved on quit (no dialog can show then). The browser version does not save on close.
- Seen, not changed: in dark mode the chart's own grid lines and selected-row band (SVG colours) are still bright.
