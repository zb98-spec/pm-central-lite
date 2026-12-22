# Future Improvements

Ordered roughly by value for a one-person tool. Items already in `BACKLOG.md` are marked (backlog). Struck-through items are done; the note says where and whether shipped.

## Safety (do first)
- ~~Auto-backup~~ done (see ERROR_LOG #4).
- ~~Undo / redo~~ done in v0.3.0: in-memory, 100 steps, not kept across restarts.
- ~~Validation on load and `set`~~ done (see ERROR_LOG #6).
- Soft-delete (confirm is done); add a "restore" from the last baseline.

## Claude integration
- **MCP server** (backlog #2). Status on `main` (not shipped):
  - Built: tool layer `mcp-tools.js` (list_systems, get_system, add_element, rename, move, snap_baseline; no delete tool) merged in `550b2fe`.
  - Built: stdio server `mcp-server.js`, run with `npm run mcp`, no new dependency (merged in `2ff05f7`). Covered by `test-mcp.js`.
  - Writes use the same guard as `cli.js set` (fingerprint check, validate, backup, one transaction). Both the MCP and `cli.js` can edit the project; both are kept until you choose a path.
  - Data: dev copy by default. The live database is refused unless `PMCL_MCP_ALLOW_LIVE=1` is set; set it only after a ship.
  - Not yet done: tried with a real MCP client (only tested over pipes); a tool to read milestone criteria (passing criteria not started); the decision on which path to keep (MCP or cli.js) and whether MCP may write live data.
  - Dependency note: the server is hand-written, so the MCP SDK (`@modelcontextprotocol/sdk`) has not been added. Adding it needs your approval.
- Embedded terminal pane running Claude Code inside the window (backlog, future).
- In-app chat panel using the Claude API; needs an API key and is billed per token (backlog, future).
- Make `cli.js` do operations (`cli.js add ...`) so common edits need no JSON handling. Open; the MCP tools cover the same edits for now, and the choice between them is open.

## Scope features
- Export/import: ~~CSV of the Deliverables tab~~ done on feature/csv-export (backlog Done, not shipped). Still open: JSON export/import of the state (backlog), Excel (backlog, reporting), and a system as JSON or a template.
- Diagram zoom/pan, fit-to-screen, and print/PDF export of the tree and diagram (zoom is in backlog; the rest is not).
- Compare two baselines (not only against the previous one), and compare the two side-by-side systems.
- ~~Show reordering in baseline diffs~~ done (ERROR_LOG #8). Per-element history still open.
- Optional fields on elements: deliverable fields done in v0.5.0 (`props`, schema 5). The WBS element card (CAM, notes) is on feature/wbs-card-and-deliverable-views, not shipped. Other fields on WBS elements still open.
- Search/filter box: the Deliverables search box is on feature/deliverables-sheet, not shipped. The "leaf WBS with no deliverables" check is still open.
- ~~Drag to the top level via empty space~~ done (ERROR_LOG #13). Multi-select move/delete still open.
- Show deliverable counts and roll-ups on parent elements.
- WBS view controls: hide/show deliverables and collapse to level N are built and merged (`4778b4e`). Still open: the Summary panel ignores the hide toggle, and the Diagram view follows the same collapse state.

## Data model
- ~~Move from one JSON blob to real tables~~ done: schema 2, now schema 5 (see `store.js` and CLAUDE.md). Still open: a save rewrites all rows (backlog: save only changed rows; ERROR_LOG #31). Needed before baselines get large.
- Store baselines as diffs rather than full copies (backlog, Priority 1).
- Save only the rows that changed is built and merged (`f8afc84`, ERROR_LOG #31). Baseline and change rows are still keyed by position, so an insert renumbers and rewrites the rows after it (ERROR_LOG #59, won't fix for now; a key change would be a schema change).
- Per-system files, or a project picker, if you ever want to share or archive one system.

## Desktop app and distribution
- Windows installer: `npm run dist:win` built on a Windows machine or GitHub Actions; check `node:sqlite` works in that build.
- Apple Silicon (arm64) and universal Mac builds; code signing and notarization to remove the first-launch warning (signing and arm64 are won't-fix for now, ERROR_LOG #17).
- Real app icon (current one is a generated placeholder), About/menu entries, remembered window size and position.
- Auto-update (electron-updater) if it's ever distributed beyond your machine.
- ~~Pin Electron and Node versions~~ done (ERROR_LOG #16). ~~Add `.gitignore` and put the project in git~~ done (ERROR_LOG #19).

## Quality
- ~~A few automated tests~~ partly done (ERROR_LOG #18): `npm test` covers level rules (`info()`, `ok()`), cycles, `diff()` and `validate()`. The move/reparent logic in `index.html` is not covered, and it is not in `logic.js`.
- Move the single `index.html` into separate JS/CSS files once it passes about 600 lines (about 580 lines on main now).
- Keyboard accessibility and ARIA roles for tree rows and diagram nodes.

## Schedule tab (added 2026-12-22)
- Carry over existing systems, milestones and ties (`systemId`, `nodeId`, `milestoneId` are reserved on each row)
- Build Level 1 and 2 bars from the whole project's deliverables and milestones, with ties across the project
- Full activity import from P6 or Project (today only decide-by dates are read)
- Roll schedule baselines into project baselines (needs a mapping: the schedule covers the whole project, project baselines are per system)
- PDF: tie arrows between rows that fall on different pages are not drawn
- Risk cards: show residual impact after mitigation, and a likelihood-weighted completion date
- Storage: the schedule is one JSON value; move to tables if saves get slow on a large one
