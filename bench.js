// Speed check: `npm run bench` (`npm run bench -- 24` for 24 baselines). Builds one large synthetic system (WBS 6 levels deep + deliverables, 2 baselines),
// writes it to a fresh temp folder (never the app-data folders) and times the store and logic steps the app uses.
// Run on Mac and Windows and compare (CLAUDE.md end goal). Median of 5 runs per step.
const fs = require('fs'), os = require('os'), path = require('path'), { performance } = require('perf_hooks');
const store = require('./store.js'), { validate, pendingOf } = require('./logic.js');

let next = 0;
const id = () => (next++).toString(36).padStart(7, '0'); // unique 7-char alphanumeric
const STATUSES = ['Not started', 'In progress', 'Complete', 'On hold'], MANAGERS = ['Ana', 'Ben', 'Cy', 'Dee'];
const milestones = Array.from({ length: 6 }, (_, i) => ({ id: id(), name: `M${i + 1}` }));
const nodes = [];
// WBS: 4 at level 1, 3 children each down to level 6; 4 deliverables under each level-6 element. Depth-first = sibling order.
function grow(p, level) {
  for (let i = 0; i < (level === 1 ? 4 : 3); i++) {
    const w = { id: id(), p, t: 'w', name: `WBS L${level}.${i + 1}` };
    nodes.push(w);
    if (level < 6) { grow(w.id, level + 1); continue; }
    for (let k = 0; k < 4; k++) {
      const n = nodes.length, day = String(1 + (n % 28)).padStart(2, '0'), month = String(1 + (n % 12)).padStart(2, '0');
      nodes.push({ id: id(), p: w.id, t: 'd', name: `Deliverable ${n}`, ms: milestones[n % 6].id,
        status: STATUSES[n % 4], manager: MANAGERS[n % 4], plannedFinish: `2027-${month}-${day}` });
    }
  }
}
grow('', 1);
// Baseline 1: older names on every 10th node; baseline 2: without every 50th deliverable (so they show as added).
const b1 = nodes.map((n, i) => (i % 10 ? { ...n } : { ...n, name: n.name + ' (old)' }));
const dropped = new Set(nodes.filter((n, i) => n.t === 'd' && i % 50 === 0).map(n => n.id));
const b2 = nodes.filter(n => !dropped.has(n.id)).map(n => ({ ...n }));
const sys = { id: id(), name: 'Bench system', nodes, changes: [], baselines: [
  { rev: 1, date: '2026-01-01', note: 'first', nodes: b1, changes: [] },
  { rev: 2, date: '2026-06-01', note: 'second', nodes: b2, changes: [] }] };
const extra = Math.max(2, +process.argv[2] || 2);
for (let rev = 3; rev <= extra; rev++) sys.baselines.push({ rev, date: '2026-07-01', note: 'more', nodes: b2.map(n => ({ ...n })), changes: [] });
sys.changes = pendingOf(sys, '2026-12-01T00:00:00.000Z');
const S = { milestones, systems: [sys] };
const problems = validate(S);
if (problems.length) throw new Error('synthetic state fails validate():\n' + problems.slice(0, 5).join('\n'));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-bench-'));
const file = path.join(dir, 'pmcl.db');
const median = a => a.sort((x, y) => x - y)[a.length >> 1];
const time = (fn, runs = 5) => median(Array.from({ length: runs }, (_, i) => { const t = performance.now(); fn(i); return performance.now() - t; }));
const rows = [];
try {
  // (2) full save: every run writes the whole state into a new, empty db (a save into an equal db writes nothing).
  rows.push(['full save (empty db)', time(i => { const db = store.open(path.join(dir, `full${i}.db`)); store.save(db, S); db.close(); })]);
  { const db = store.open(file); store.save(db, S); db.close(); }
  // (1) startup read: open + storedText, as main.js does at launch.
  rows.unshift(['open + storedText', time(() => { const db = store.open(file); store.storedText(db); db.close(); })]);
  // (3) one-node change through the app's save path (main.js 'save' -> store.saveFromPage).
  const db = store.open(file);
  let base = store.storedText(db);
  const page = JSON.parse(base), target = page.systems[0].nodes[5];
  rows.push(['one-node saveFromPage', time(i => {
    target.name = `Renamed ${i}`;
    const r = store.saveFromPage(db, JSON.stringify(page), base);
    if (!r.ok) throw new Error('saveFromPage refused');
    base = r.json;
  })]);
  db.close();
  rows.push(['validate()', time(() => validate(S))]);
  rows.push(['pendingOf (vs baseline 2)', time(() => pendingOf(sys, '2026-12-02T00:00:00.000Z'))]);
  rows.push(['JSON stringify + parse', time(() => JSON.parse(JSON.stringify(S)))]);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

const w = nodes.filter(n => n.t === 'w').length;
console.log(`platform ${process.platform} ${os.arch()} · node ${process.version} · ${nodes.length} nodes (${w} WBS, ${nodes.length - w} deliverables) · ${sys.baselines.length} baselines · ${sys.changes.length} pending changes`);
console.log('step'.padEnd(28) + 'ms (median of 5)');
for (const [name, ms] of rows) console.log(name.padEnd(28) + ms.toFixed(1).padStart(10));
