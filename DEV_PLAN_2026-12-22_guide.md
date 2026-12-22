# Dev plan: Guide side bar

Dec 22, 2026 · branch `feature/guide-sidebar` (from `feature/risk-cards`). Full plan: https://claude.ai/artifact/JAojdfjZ2rD5nEiX9Jwi1y

Decided: layout A (full checklist). Real schedules are organized by system: a single top bar is the plant, its bars are systems, everything below is WBS. Steps are fixed. Autofill always previews and fills blanks only.

Releases: 1 new project checklist · 2 add a system · 3 major changes (preview, then apply) · 4 daily, weekly and monthly lists, status PDF, history, draft messages.

Release 1 build steps (each confirmed before the next):
- [x] 1. Mockups
- [ ] 2. Side bar with self-ticking checklist (`guideSteps` in `logic.js`); built, waiting for confirmation. Project calendar ticks when holidays are entered.
- [ ] 3. P6 (XER, XML) and MS Project (XML) schedule import, with a report before saving
- [ ] 4. Suggest systems, WBS and milestones from schedule rows; you confirm
- [ ] 5. Templates and copy a system
- [ ] 6. CSV and Excel import (`read-excel-file` approved; check its security record first)
- [ ] 7. Autofill rules and quick forms

Pulled forward from release 4 (asked Dec 22):
- [ ] Daily checklist in the side bar (`dailyItems` in `logic.js`), one-tap updates and check history; built, waiting for confirmation. Messages and period-to-period status history are still to come.
- [ ] Weekly and monthly lists and the status report PDF (`weeklyItems`, `monthlyItems` in `logic.js`; `statusHTML` in `index.html`); built, waiting for confirmation.

Imports (steps 3 and 6) are on hold at your request.
- [ ] From the practice study (Dec 22): "Changes since baseline" wording, a status date with behind-schedule flags, and a status report with summary, reasons for changes, critical path and decisions needed; built, waiting for confirmation.
