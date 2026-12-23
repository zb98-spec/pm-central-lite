// Pure data rules, shared by the app (browser), main.js, cli.js and test.js.
// Node: {id, p: parent id ('' = root), t: 'w' WBS | 'd' deliverable, name, note?}; array order = sibling order.
function info(nodes) {
  const kids = {}, code = {}, lvl = {};
  for (const n of nodes) (kids[n.p] ??= []).push(n);
  const walk = (pid, pre, d) => (kids[pid] || []).forEach((n, i) => {
    code[n.id] = pre + (pre ? '.' : '') + (i + 1);
    lvl[n.id] = n.t === 'd' ? 7 : d;
    walk(n.id, code[n.id], d + 1);
  });
  walk('', '', 1);
  return { kids, code, lvl };
}
const dfs = I => { const o = [], w = pid => (I.kids[pid] || []).forEach(n => { o.push(n); w(n.id); }); w(''); return o; };
// Collapse to level N: ids of WBS elements at level N that have children (collapsing them hides everything deeper)
const collapseIds = (nodes, N) => { const I = info(nodes); return nodes.filter(n => n.t === 'w' && I.lvl[n.id] === N && (I.kids[n.id] || []).length).map(n => n.id); };

// Why node n (already in nodes) cannot go under np: the reason text, or null if it may. WBS max 6 levels, deliverables are leaves, no cycles.
function why(nodes, n, np) {
  for (let q = np; q; q = nodes.find(x => x.id === q).p) if (q === n.id) return 'That would put an element under itself (a cycle).';
  if (np && nodes.find(x => x.id === np).t !== 'w') return 'A deliverable cannot have children. Put it under a WBS element or the root.';
  if (n.t === 'd') return null;
  const I = info(nodes), below = id => Math.max(0, ...(I.kids[id] || []).filter(k => k.t === 'w').map(k => 1 + below(k.id)));
  return (np ? I.lvl[np] : 0) + 1 + below(n.id) <= 6 ? null : 'WBS is max 6 levels deep: that placement goes below level 6 (use a deliverable for level 7).';
}
const ok = (nodes, n, np) => why(nodes, n, np) === null;

// Baseline diff by id: a = older nodes, b = newer nodes
function diff(a, b) {
  const A = Object.fromEntries(a.map(n => [n.id, n])), B = Object.fromEntries(b.map(n => [n.id, n]));
  const IA = info(a), IB = info(b), reo = new Set();
  for (const pid in IB.kids) { // reorder = same parent, relative order of the shared siblings changed
    const common = new Set((IA.kids[pid] || []).filter(n => B[n.id] && B[n.id].p === pid).map(n => n.id));
    const sa = (IA.kids[pid] || []).filter(n => common.has(n.id)), sb = IB.kids[pid].filter(n => common.has(n.id));
    sb.forEach((n, i) => { if (sa[i].id !== n.id) reo.add(n.id); });
  }
  return {
    A, B, IA, IB,
    added: b.filter(n => !A[n.id]), removed: a.filter(n => !B[n.id]),
    ren: b.filter(n => A[n.id] && A[n.id].name !== n.name),
    mov: b.filter(n => A[n.id] && A[n.id].p !== n.p),
    note: b.filter(n => A[n.id] && (A[n.id].note || '') !== (n.note || '')),
    reo: b.filter(n => reo.has(n.id)),
  };
}

// Change log: one entry per change between baseline nodes (a) and current nodes (b). Entry = {at, item, code, name, kind, field, old, new}.
// kind: added | removed | moved (field 'parent') | reordered (field 'order') | changed (field = the node key, e.g. 'name', 'plannedStart', 'ms').
// old/new are display text, null when empty. `at` is kept from prev while the same change (item, kind, field, old, new) is still there;
// otherwise it is now. `updated` (the deliverable stamp) and `id` are not changes.
const CHG_SKIP = new Set(['id', 'p', 'updated']);
const blankV = v => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? null : typeof v === 'string' ? v : JSON.stringify(v));
function changesOf(a, b, prev = [], now = '') {
  const d = diff(a, b), { A, B, IA, IB } = d, out = [];
  const lab = (I, M, id) => (id ? `${I.code[id]} ${M[id].name}` : '(system root)');
  const put = (n, code, kind, field, old, nw) => out.push({ item: n.id, code, name: n.name ?? '', kind, field, old, new: nw });
  d.added.forEach(n => put(n, IB.code[n.id], 'added', null, null, null));
  d.removed.forEach(n => put(n, IA.code[n.id], 'removed', null, null, null));
  d.mov.forEach(n => put(n, IB.code[n.id], 'moved', 'parent', lab(IA, A, A[n.id].p), lab(IB, B, n.p)));
  const pos = (I, id, pid) => (I.kids[pid] || []).findIndex(x => x.id === id) + 1;
  d.reo.forEach(n => put(n, IB.code[n.id], 'reordered', 'order', `position ${pos(IA, n.id, n.p)}`, `position ${pos(IB, n.id, n.p)}`));
  for (const n of b) {
    const o = A[n.id];
    if (!o) continue;
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) {
      if (CHG_SKIP.has(k) || blankV(o[k]) === blankV(n[k])) continue;
      put(n, IB.code[n.id], 'changed', k, blankV(o[k]), blankV(n[k]));
    }
  }
  return keepAt(out, prev, now);
}
// `at` of each change: kept from prev while the same change (item, kind, field, old, new) is still there, otherwise now
function keepAt(out, prev, now) {
  const was = new Map(prev.map(e => [[e.item, e.kind, e.field].join('|'), e]));
  return out.map(({ at, ...e }) => {
    const o = was.get([e.item, e.kind, e.field].join('|'));
    return { at: o && o.old === e.old && o.new === e.new ? o.at : now, ...e };
  });
}
// Contracts and the critical path in the change log (schema 7). Each contract, each contract deliverable and the path is one record,
// matched by id; its fields compare as text (lists as JSON). a and b are a baseline and a system (or two baselines).
function recsOf(x) {
  const out = [];
  for (const c of x.contracts || []) {
    const { id, items, ...f } = c;
    out.push({ id, code: c.number || '', name: `Contract ${c.name || ''}`.trim(), f });
    for (const it of items || []) { const { id: iid, ...g } = it; out.push({ id: iid, code: c.number || '', name: `Contract deliverable ${it.name || ''}`.trim(), f: g }); }
  }
  if (x.cp && ((x.cp.links || []).length || (x.cp.crit || []).length || x.cp.start)) out.push({ id: 'cp', code: '', name: 'Critical path', f: x.cp });
  for (const h of x.handoffs || []) { const { id, ...f } = h; out.push({ id, code: '', name: `Interface ${h.name || ''}`.trim(), f }); }
  return out;
}
function extraChanges(a, b) {
  const A = new Map(recsOf(a).map(r => [r.id, r])), out = [];
  const put = (r, kind, field, old, nw) => out.push({ item: r.id, code: r.code, name: r.name, kind, field, old, new: nw });
  for (const r of recsOf(b)) {
    const o = A.get(r.id);
    if (!o) { put(r, 'added', null, null, null); continue; }
    A.delete(r.id);
    for (const k of new Set([...Object.keys(o.f), ...Object.keys(r.f)])) if (blankV(o.f[k]) !== blankV(r.f[k])) put(r, 'changed', k, blankV(o.f[k]), blankV(r.f[k]));
  }
  for (const r of A.values()) put(r, 'removed', null, null, null);
  return out;
}
// The pending change log of one system: changes since its last baseline (none before the first baseline): WBS, contracts, critical path.
const pendingOf = (sys, now = '') => { const last = sys.baselines.at(-1); return last ? keepAt([...changesOf(last.nodes, sys.nodes), ...extraChanges(last, sys)], sys.changes || [], now) : []; };

// Baseline compare / item history / restore (baseline view). rev 0 = the current working data, else a baseline's rev.
const revOf = (sys, rev) => (+rev ? sys.baselines.find(b => b.rev === +rev) : sys);
// Changes from rev a to rev b (WBS, contracts, critical path, interfaces); [] when either does not exist
const compareRevs = (sys, a, b) => { const A = revOf(sys, a), B = revOf(sys, b); return A && B ? [...changesOf(A.nodes, B.nodes), ...extraChanges(A, B)] : []; };
// Every logged change of one item across all baselines and the pending log, oldest first. q = item code (exact) or part of a name or id.
const itemHistory = (sys, q) => {
  q = String(q || '').trim().toLowerCase();
  if (!q) return [];
  const hit = e => e.code.toLowerCase() === q || e.name.toLowerCase().includes(q) || e.item.toLowerCase() === q;
  return [...sys.baselines.map(b => [b.rev, b.changes || []]), ['pending', sys.changes || []]].flatMap(([rev, L]) => L.filter(hit).map(e => ({ rev, ...e })));
};
// What kind of change a log entry is, for the Baselines filter: scope (what is in the WBS and who owns it), schedule (durations, dates, status), budget (money) or risk.
const CHANGE_TYPES = [['scope', 'Scope'], ['schedule', 'Schedule'], ['budget', 'Budget'], ['risk', 'Risk']];
const SCHED_FIELDS = new Set(['dur', 'evmStart', 'evmFinish', 'plannedStart', 'plannedFinish', 'actualStart', 'actualFinish', 'status', 'need', 'due', 'done', 'start', 'end', 'lastReport', 'freq']);
const changeType = e => (e.kind !== 'changed' ? 'scope' : /^(value|budget|cost)/.test(e.field) ? 'budget' : /^risk/.test(e.field) ? 'risk' : SCHED_FIELDS.has(e.field) ? 'schedule' : 'scope');
// Start from baseline rev: the working nodes, contracts, critical path and interfaces become copies of that baseline's. Baselines are never touched. false if no such baseline.
const restoreFrom = (sys, rev) => {
  const b = revOf(sys, +rev && rev);
  if (!b || b === sys) return false;
  sys.nodes = copy(b.nodes); delete sys.contracts; delete sys.cp; delete sys.handoffs; Object.assign(sys, extrasOf(b));
  return true;
};

// Schema-5 deliverable fields (#41). Blank or absent is fine; anything else must be a listed status or a real YYYY-MM-DD date.
const DELIV_STATUSES = ['Not started', 'In progress', 'Complete', 'On hold'], DATE_KEYS = ['evmStart', 'evmFinish', 'plannedStart', 'plannedFinish', 'actualStart', 'actualFinish'];
const isDate = v => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; const d = new Date(v + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; };
const BASE_KEYS = new Set(['id', 'p', 't', 'name', 'note', 'ms']);

// Checks one list of nodes (a system's WBS, or one baseline). `current` = the live list: its milestone tags must exist.
function checkNodes(label, nodes, msIds, bad, current) {
  if (nodes.some(n => !n || typeof n !== 'object')) { bad.push(`${label}: a node is not an object`); return; }
  const m = new Map();
  for (const n of nodes) {
    if (m.has(n.id)) bad.push(`${label}: duplicate id ${n.id}`);
    m.set(n.id, n);
    if (n.t !== 'w' && n.t !== 'd') bad.push(`${label}: "${n.name}" has a bad type`);
    for (const k of Object.keys(n)) if (!BASE_KEYS.has(k) && n[k] !== undefined && typeof n[k] !== 'string') bad.push(`${label}: "${n.name}" has a field that is not text (${k})`);
    if (n.ms !== undefined && n.ms !== null && n.ms !== '') {
      if (typeof n.ms !== 'string') bad.push(`${label}: "${n.name}" has a bad milestone tag`);
      else if (current && !msIds.has(n.ms)) bad.push(`${label}: "${n.name}" is tagged with a milestone that does not exist (${n.ms})`);
    }
    if (n.t === 'd') {
      if (n.status && !DELIV_STATUSES.includes(n.status)) bad.push(`${label}: "${n.name}" has a bad status "${n.status}"`);
      for (const k of DATE_KEYS) if (n[k] && !(typeof n[k] === 'string' && isDate(n[k]))) bad.push(`${label}: "${n.name}" has a bad date in ${k} (${n[k]})`);
      if (n.dur && !/^[1-9]\d*$/.test(n.dur)) bad.push(`${label}: "${n.name}" has a bad duration (${n.dur}): whole working days`);
    }
  }
  for (const n of nodes) {
    if (n.p !== '' && !m.has(n.p)) { bad.push(`${label}: "${n.name}" has a missing parent (${n.p})`); continue; }
    if (n.p && m.get(n.p).t !== 'w') bad.push(`${label}: "${n.name}" is under a deliverable`);
    let d = 0, q = n;
    while (q && q.p !== '' && d < 50) { q = m.get(q.p); d++; }
    if (d >= 50) bad.push(`${label}: "${n.name}" is in a cycle`);
    else if (n.t === 'w' && d + 1 > 6) bad.push(`${label}: "${n.name}" is deeper than level 6`);
  }
}

// Contracts (schema 7). Text fields, real dates, listed frequency and status, and links to items of the same list of nodes
// (a system's WBS, or the baseline's own copy). The page drops links to an item it deletes, so a dangling link here is an outside edit.
const FREQS = ['Weekly', 'Biweekly', 'Monthly', 'Quarterly', 'Annually', 'As required'], CONTRACT_STATUSES = ['Active', 'On hold', 'Closed'];
const HANDOFF_TEXT = ['name', 'fromOrg', 'fromPerson', 'toOrg', 'toPerson', 'need', 'status', 'keptOpen'];
const CONTRACT_TEXT = ['number', 'name', 'vendor', 'pm', 'value', 'status', 'notes', 'freq', 'start', 'end', 'lastReport'], CONTRACT_DATES = ['start', 'end', 'lastReport'];
function checkExtras(label, x, nodes, bad) {
  const type = new Map((Array.isArray(nodes) ? nodes : []).map(n => [n && n.id, n && n.t]));
  if (x.contracts !== undefined) {
    if (!Array.isArray(x.contracts)) bad.push(`${label}: contracts is not a list`);
    else {
      const seen = new Set();
      for (const c of x.contracts) {
        if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id) { bad.push(`${label}: a contract has no id`); continue; }
        const cl = `${label}, contract "${c.name ?? c.id}"`, items = Array.isArray(c.items) ? c.items : [];
        for (const k of CONTRACT_TEXT) if (c[k] !== undefined && typeof c[k] !== 'string') bad.push(`${cl}: ${k} is not text`);
        for (const k of CONTRACT_DATES) if (c[k] && !(typeof c[k] === 'string' && isDate(c[k]))) bad.push(`${cl}: bad date in ${k} (${c[k]})`);
        if (c.freq && !FREQS.includes(c.freq)) bad.push(`${cl}: bad reporting frequency "${c.freq}"`);
        if (c.status && !CONTRACT_STATUSES.includes(c.status)) bad.push(`${cl}: bad status "${c.status}"`);
        if (c.wbs !== undefined && !Array.isArray(c.wbs)) bad.push(`${cl}: wbs is not a list`);
        else for (const w of c.wbs || []) if (type.get(w) !== 'w') bad.push(`${cl}: linked WBS element ${w} does not exist`);
        if (c.items !== undefined && !Array.isArray(c.items)) bad.push(`${cl}: items is not a list`);
        for (const id of [c.id, ...items.map(i => i && i.id)]) { if (seen.has(id)) bad.push(`${cl}: duplicate id ${id}`); seen.add(id); }
        for (const it of items) {
          if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !it.id) { bad.push(`${cl}: a contract deliverable has no id`); continue; }
          if (it.name !== undefined && typeof it.name !== 'string') bad.push(`${cl}: a contract deliverable name is not text`);
          if (it.due && !(typeof it.due === 'string' && isDate(it.due))) bad.push(`${cl}: "${it.name}" has a bad contracted date (${it.due})`);
          if (it.done && !(typeof it.done === 'string' && isDate(it.done))) bad.push(`${cl}: "${it.name}" has a bad delivered date (${it.done})`);
          if (it.links !== undefined && !Array.isArray(it.links)) bad.push(`${cl}: "${it.name}" links is not a list`);
          else for (const d of it.links || []) if (type.get(d) !== 'd') bad.push(`${cl}: "${it.name}" links to a deliverable that does not exist (${d})`);
        }
      }
    }
  }
  if (x.handoffs !== undefined) { // interface handoffs: text fields, a real need date, links to deliverables of the same nodes
    if (!Array.isArray(x.handoffs)) bad.push(`${label}: handoffs is not a list`);
    else {
      const seen = new Set();
      for (const h of x.handoffs) {
        if (!h || typeof h !== 'object' || typeof h.id !== 'string' || !h.id) { bad.push(`${label}: a handoff has no id`); continue; }
        const hl = `${label}, handoff "${h.name ?? h.id}"`;
        if (seen.has(h.id)) bad.push(`${hl}: duplicate id`); seen.add(h.id);
        for (const k of HANDOFF_TEXT) if (h[k] !== undefined && typeof h[k] !== 'string') bad.push(`${hl}: ${k} is not text`);
        if (h.need && !(typeof h.need === 'string' && isDate(h.need))) bad.push(`${hl}: bad need date (${h.need})`);
        if (h.status && h.status !== 'Complete') bad.push(`${hl}: bad status "${h.status}"`);
        if (h.links !== undefined && !Array.isArray(h.links)) bad.push(`${hl}: links is not a list`);
        else for (const d of h.links || []) if (type.get(d) !== 'd') bad.push(`${hl}: links to a deliverable that does not exist (${d})`);
      }
    }
  }
  if (x.cp !== undefined) { // critical path: links [[from, to]] between deliverables, and crit (ids, or "from>to" for a link)
    const cp = x.cp;
    if (!cp || typeof cp !== 'object' || !Array.isArray(cp.links ?? []) || !Array.isArray(cp.crit ?? [])) bad.push(`${label}: critical path is malformed`);
    else {
      for (const l of cp.links || []) if (!Array.isArray(l) || l.length !== 2 || l.some(d => type.get(d) !== 'd')) bad.push(`${label}: critical path link ${JSON.stringify(l)} names a missing deliverable`);
      for (const c of cp.crit || []) if (typeof c !== 'string') bad.push(`${label}: critical path has an entry that is not text`);
      if (cp.start && !(typeof cp.start === 'string' && isDate(cp.start))) bad.push(`${label}: critical path has a bad project start (${cp.start})`);
      if (!bad.length && chainProblem(cp.links)) bad.push(`${label}: critical path has ${chainProblem(cp.links)}`);
    }
  }
}
// What a baseline copies besides the nodes (schema 7): contracts and the critical path, when there are any.
const copy = v => JSON.parse(JSON.stringify(v));
const extrasOf = x => ({ ...(x.contracts?.length ? { contracts: copy(x.contracts) } : {}), ...(x.cp ? { cp: copy(x.cp) } : {}), ...(x.handoffs?.length ? { handoffs: copy(x.handoffs) } : {}) });
// After items leave a system's WBS, drop every contract and critical-path link to them (so validate() stays clean).
// Copies an item with everything under it, placed right after the original. A copy starts fresh: status Not started, no actual
// dates, stamp or P6 ID (that would be a repeat). A copy waits on what its original waits on (predecessors, inside or outside the copy);
// successors outside the copy are not given a second predecessor.
function duplicateNode(s, id, uid) {
  const top = s.nodes.find(n => n.id === id);
  if (!top) return null;
  const ids = new Map([[id, uid()]]);
  for (let grew = true; grew;) { grew = false; for (const n of s.nodes) if (ids.has(n.p) && !ids.has(n.id)) { ids.set(n.id, uid()); grew = true; } }
  const copies = s.nodes.filter(n => ids.has(n.id)).map(n => {
    const c = { ...n, id: ids.get(n.id), p: n.id === id ? n.p : ids.get(n.p) };
    for (const k of ['p6id', 'actualStart', 'actualFinish', 'updated']) delete c[k];
    if (c.t === 'd') c.status = 'Not started';
    if (n.id === id) c.name = `${c.name} copy`;
    return c;
  });
  s.nodes.splice(s.nodes.indexOf(top) + 1, 0, ...copies);
  const links = (s.cp?.links || []).filter(([, t]) => ids.has(t));
  if (links.length) s.cp.links.push(...links.map(([f, t]) => [ids.get(f) ?? f, ids.get(t)]));
  return ids.get(id);
}
// Every WBS element and deliverable of every system as {sys, id, label}; labels are unique, so a typed or picked one names one item.
function searchItems(systems) {
  const out = [], seen = new Map();
  for (const s of systems) {
    const I = info(s.nodes);
    for (const n of dfs(I)) {
      const base = `${I.code[n.id]} ${n.name} — ${s.name}`, k = (seen.get(base) || 0) + 1;
      seen.set(base, k);
      out.push({ sys: s.id, id: n.id, label: k > 1 ? `${base} (${k})` : base });
    }
  }
  return out;
}
function pruneLinks(s, gone) {
  for (const c of s.contracts || []) {
    if (c.wbs) c.wbs = c.wbs.filter(id => !gone.has(id));
    for (const it of c.items || []) if (it.links) it.links = it.links.filter(id => !gone.has(id));
  }
  for (const h of s.handoffs || []) if (h.links) h.links = h.links.filter(id => !gone.has(id));
  if (s.cp) {
    s.cp.links = (s.cp.links || []).filter(l => !l.some(id => gone.has(id)));
    s.cp.crit = (s.cp.crit || []).filter(k => !k.split('>').some(id => gone.has(id)));
  }
}
// The Level 1 and 2 schedule (state.plan, schema 8): activities, ties, holidays, opportunity cards, its own baselines.
const OPP_STATUSES = ['Idea', 'Under review', 'Approved', 'Rejected'], RISK_IMPACTS = ['Low', 'Medium', 'High'];
// Risk cards are kept with the opportunity cards (kind 'risk'): the same schedule changes, but they cost time and money.
const RISK_STATUSES = ['Open', 'Mitigating', 'Mitigated', 'Realized'];
const isApplied = o => o.status === 'Approved' || o.status === 'Realized'; // its changes are in the working schedule
const isClosed = o => isApplied(o) || o.status === 'Rejected' || o.status === 'Mitigated';
// What a risk looks like once its mitigating actions are in place. residual = {likelihoodPct?, costLow?, costHigh?, schedule: 'same'|'none'|'changes', changes?}
const RESIDUAL_SCHEDULE = ['same', 'none', 'changes'];
function residualOf(o) {
  const r = o.residual;
  if (!r) return o;
  const cost = r.costLow !== undefined || r.costHigh !== undefined; // a dollar range is replaced as a pair
  return { ...o, likelihoodPct: r.likelihoodPct ?? o.likelihoodPct, costLow: cost ? r.costLow : o.costLow, costHigh: cost ? r.costHigh : o.costHigh,
    changes: r.schedule === 'none' ? [] : r.schedule === 'changes' ? r.changes || [] : o.changes };
}
// The plan as it would be with every open risk mitigated
const asResidual = plan => ({ ...plan, opps: (plan.opps || []).map(o => (o.kind === 'risk' && !isClosed(o) ? residualOf(o) : o)) });
const OPP_OPS = ['dur', 'tieAdd', 'tieEdit', 'tieDel', 'actAdd', 'actDel'];
const emptyPlan = () => ({ holidays: [], acts: [], ties: [], opps: [], changes: [], baselines: [] });
const PLAN_LISTS = Object.keys(emptyPlan());
// Problems in one set of activities and ties (the plan itself, or a baseline's copy)
// Rows may nest MAX_DEPTH deep: the Schedule tab walks them recursively, and thousands deep overflows the stack (#73). 
const MAX_DEPTH = 12, DEEP = `Rows can be nested at most ${MAX_DEPTH} deep.`;
const tooDeep = acts => {
  const up = new Map(acts.map(a => [a?.id, a?.p]));
  return acts.some(a => { let p = a?.p, d = 1; while (p && p !== a.id && d <= MAX_DEPTH) { p = up.get(p); d++; } return p !== a?.id && d > MAX_DEPTH; }); // a loop is left to the cycle check
};
function checkSchedule(label, plan, bad) {
  const acts = plan.acts || [], ties = plan.ties || [], byId = new Map(), text = ['name', 'start', 'finish', 'dur', 'systemId', 'nodeId', 'milestoneId'];
  for (const a of acts) {
    if (!a || typeof a !== 'object' || typeof a.id !== 'string' || !a.id) { bad.push(`${label}: an activity has no id`); return; }
    if (byId.has(a.id)) bad.push(`${label}: duplicate activity id ${a.id}`);
    byId.set(a.id, a);
  }
  if (tooDeep(acts)) { bad.push(`${label}: ${DEEP}`); return; } // before anything that recurses
  const parents = planParents(plan), tied = new Set(ties.map(t => t && t.to));
  for (const a of acts) {
    const al = `${label}, "${a.name ?? a.id}"`;
    for (const k of text) if (a[k] !== undefined && typeof a[k] !== 'string') bad.push(`${al}: ${k} is not text`);
    if (a.kind !== 'bar' && a.kind !== 'ms') bad.push(`${al}: must be a bar or a milestone`);
    if (a.level !== undefined && a.level !== 1 && a.level !== 2) bad.push(`${al}: level must be 1 or 2`);
    for (const k of ['start', 'finish']) if (a[k] && !isDate(a[k])) bad.push(`${al}: bad ${k} date (${a[k]})`);
    if (a.dur && !/^[1-9]\d*$/.test(a.dur)) bad.push(`${al}: bad duration (${a.dur}): whole working days`);
    if (a.p && !byId.has(a.p)) bad.push(`${al}: has a missing parent (${a.p})`);
    let q = a, n = 0;
    while (q && q.p && n <= acts.length) { q = byId.get(q.p); n++; }
    if (n > acts.length) bad.push(`${al}: is in a cycle`);
    const over = overConstraint(a, parents.has(a.id), tied.has(a.id));
    if (over) bad.push(`${al}: ${over}`);
    if (a.kind === 'ms' && parents.has(a.id)) bad.push(`${al}: a milestone cannot have rows under it`);
  }
  const seen = new Set(), pairs = new Set();
  for (const t of ties) {
    if (!t || typeof t.id !== 'string' || !t.id) { bad.push(`${label}: a tie has no id`); continue; }
    if (seen.has(t.id)) bad.push(`${label}: duplicate tie id ${t.id}`);
    seen.add(t.id);
    if (!TIE_TYPES.includes(t.type)) bad.push(`${label}: tie ${t.id} has a bad type`);
    if (t.lag !== undefined && !Number.isInteger(t.lag)) bad.push(`${label}: tie ${t.id} has a lag that is not a whole number`);
    if (!byId.has(t.from) || !byId.has(t.to)) bad.push(`${label}: tie ${t.id} names an activity that does not exist`);
    else if (parents.has(t.from) || parents.has(t.to)) bad.push(`${label}: tie ${t.id} is on a row with rows under it`);
    else if (t.from === t.to || pairs.has(t.from + '>' + t.to)) bad.push(`${label}: tie ${t.id} is doubled or ties an activity to itself`);
    pairs.add(t.from + '>' + t.to);
  }
  const loop = Object.entries(planSchedule({ acts, ties }).issues).find(([, i]) => i.msg.includes('loop'));
  if (loop) bad.push(`${label}: the ties make a loop (${byId.get(loop[0]).name})`);
}
function checkPlan(plan, bad) {
  if (plan === undefined) return;
  if (!plan || typeof plan !== 'object' || PLAN_LISTS.some(k => plan[k] !== undefined && !Array.isArray(plan[k]))) return void bad.push('schedule: is malformed');
  for (const h of plan.holidays || []) if (!h || !(typeof h.date === 'string' && isDate(h.date))) bad.push(`schedule: a holiday has a bad date (${h?.date})`);
  checkSchedule('schedule', plan, bad);
  const seen = new Set();
  for (const o of plan.opps || []) {
    if (!o || typeof o.id !== 'string' || !o.id) { bad.push('schedule: an opportunity has no id'); continue; }
    const isRisk = o.kind === 'risk', ol = `${isRisk ? 'risk card' : 'opportunity'} "${o.name ?? o.id}"`;
    if (o.kind !== undefined && !isRisk) bad.push(`${ol}: unknown kind of card`);
    if (seen.has(o.id)) bad.push(`${ol}: duplicate id`);
    seen.add(o.id);
    if (!(isRisk ? RISK_STATUSES : OPP_STATUSES).includes(o.status)) bad.push(`${ol}: bad status "${o.status}"`);
    if (o.cost !== undefined && !Number.isFinite(o.cost)) bad.push(`${ol}: cost is not a number`);
    for (const k of ['decideBy', 'decidedOn']) if (o[k] && !isDate(o[k])) bad.push(`${ol}: bad date in ${k} (${o[k]})`);
    if (o.leadDays !== undefined && !(Number.isInteger(o.leadDays) && o.leadDays >= 0)) bad.push(`${ol}: lead time must be a whole number of working days`);
    if (!Array.isArray(o.changes ?? []) || (o.changes || []).some(c => !c || !OPP_OPS.includes(c.op))) bad.push(`${ol}: has a schedule change that is not understood`);
    if (o.likelihoodPct !== undefined && !(Number.isFinite(o.likelihoodPct) && o.likelihoodPct >= 0 && o.likelihoodPct <= 100)) bad.push(`${ol}: likelihood must be 0 to 100 percent`);
    for (const k of ['costLow', 'costHigh']) if (o[k] !== undefined && !Number.isFinite(o[k])) bad.push(`${ol}: dollar impact is not a number`);
    if (o.costLow > o.costHigh) bad.push(`${ol}: dollar range is low above high`);
    const res = o.residual;
    if (res !== undefined) {
      if (!res || typeof res !== 'object' || !RESIDUAL_SCHEDULE.includes(res.schedule)) bad.push(`${ol}: the after-mitigation impact is not understood`);
      else {
        if (res.likelihoodPct !== undefined && !(Number.isFinite(res.likelihoodPct) && res.likelihoodPct >= 0 && res.likelihoodPct <= 100)) bad.push(`${ol}: likelihood after mitigation must be 0 to 100 percent`);
        for (const k of ['costLow', 'costHigh']) if (res[k] !== undefined && !Number.isFinite(res[k])) bad.push(`${ol}: dollar impact after mitigation is not a number`);
        if (res.costLow > res.costHigh) bad.push(`${ol}: dollar range after mitigation is low above high`);
        if (!Array.isArray(res.changes ?? []) || (res.changes || []).some(c => !c || !OPP_OPS.includes(c.op))) bad.push(`${ol}: has an after-mitigation change that is not understood`);
      }
    }
    if (o.realizeAs !== undefined && o.realizeAs !== 'residual') bad.push(`${ol}: unknown choice of impact to apply`);
    if (!Array.isArray(o.actions ?? [])) bad.push(`${ol}: mitigating actions are not a list`);
    else for (const m of o.actions || []) {
      if (!m || typeof m.id !== 'string') { bad.push(`${ol}: a mitigating action has no id`); continue; }
      if (m.due && !isDate(m.due)) bad.push(`${ol}: a mitigating action has a bad due date (${m.due})`);
      if (m.cost !== undefined && !Number.isFinite(m.cost)) bad.push(`${ol}: a mitigating action cost is not a number`);
    }
    if (!Array.isArray(o.risks ?? [])) { bad.push(`${ol}: risks is not a list`); continue; }
    for (const r of o.risks || []) {
      if (!r || typeof r.id !== 'string') { bad.push(`${ol}: a risk has no id`); continue; }
      if (r.likelihoodPct !== undefined && !(Number.isFinite(r.likelihoodPct) && r.likelihoodPct >= 0 && r.likelihoodPct <= 100)) bad.push(`${ol}: risk likelihood must be 0 to 100 percent`);
      if (r.impact && !RISK_IMPACTS.includes(r.impact)) bad.push(`${ol}: bad risk impact "${r.impact}"`);
      for (const k of ['costLow', 'costHigh']) if (r[k] !== undefined && !Number.isFinite(r[k])) bad.push(`${ol}: risk dollar amount is not a number`);
      if (r.costLow > r.costHigh) bad.push(`${ol}: risk dollar range is low above high`);
    }
  }
  for (const b of plan.baselines || []) {
    if (!b || !Array.isArray(b.acts)) bad.push('schedule: a baseline has no activities list');
    else checkSchedule(`schedule baseline ${b.rev}`, b, bad);
  }
}
// Returns a list of problems (empty = ok). Checks each system's WBS and baselines, and the milestone tags of the WBS.
function validate(S) {
  const bad = [];
  if (!S || !Array.isArray(S.systems)) return ['state needs a systems array'];
  if (!S.systems.length) return ['state needs at least one system'];
  const msIds = new Set(Array.isArray(S.milestones) ? S.milestones.map(m => m && m.id) : []);
  for (const m of Array.isArray(S.milestones) ? S.milestones : []) if (m?.target && !(typeof m.target === 'string' && isDate(m.target))) bad.push(`milestone "${m.name}" has a bad target date (${m.target})`);
  for (const s of S.systems) {
    if (!s || typeof s !== 'object') { bad.push('a system is not an object'); continue; }
    if (!Array.isArray(s.nodes)) bad.push(`${s.name}: has no nodes list`);
    else checkNodes(s.name, s.nodes, msIds, bad, true);
    checkExtras(s.name, s, s.nodes, bad);
    const bases = s.baselines ?? [];
    if (!Array.isArray(bases)) { bad.push(`${s.name}: baselines is not a list`); continue; }
    for (const b of bases) {
      if (!b || !Array.isArray(b.nodes)) bad.push(`${s.name}: a baseline has no nodes list`);
      else { checkNodes(`${s.name}, baseline ${b.rev}`, b.nodes, msIds, bad, false); checkExtras(`${s.name}, baseline ${b.rev}`, b, b.nodes, bad); }
    }
  }
  checkPeople(S, bad);
  checkPlan(S.plan, bad);
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), ones = v => isObj(v) && Object.values(v).every(x => x === '1');
  const str = v => v === undefined || typeof v === 'string', day = v => v === undefined || isDate(v);
  if (S.guide !== undefined && !(isObj(S.guide) && str(S.guide.summary) && day(S.guide.summaryDate) && day(S.guide.statusDate) && isObj(S.guide.reasons || {}) && Object.values(S.guide.reasons || {}).every(r => isObj(r) && typeof r.text === 'string' && typeof r.was === 'string') && ones(S.guide.skip || {}) && ['log', 'week', 'month'].every(k => isObj(S.guide[k] || {}) && Object.entries(S.guide[k] || {}).every(([d, e]) => isDate(d) && isObj(e) && ones(e.seen || {}))))) bad.push('guide data is malformed');
  return bad;
}
// cli.js set: a system or baseline whose file has no `changes` list keeps what is stored (approved changes match by rev);
// a system without one keeps its stored pending log, which pendingOf() then refreshes (it seeds the timestamps). A list in the file replaces the stored one (#42).
function keepChanges(S, stored = []) {
  for (const s of S.systems) {
    s.baselines ??= [];
    const ps = stored.find(x => x.id === s.id) ?? {};
    for (const b of s.baselines) if (!b.changes) b.changes = (ps.baselines ?? []).find(x => x.rev === b.rev)?.changes ?? [];
    s.changes ??= ps.changes ?? [];
  }
  return S;
}
// "Last updated" on deliverables: a deliverable whose content differs from its earlier copy (matched by system and id) gets
// updated = now. Key order is ignored; an existing stamp is ignored. Mutates nextSystems. Returns how many were stamped.
function stampChanged(prevSystems, nextSystems, now) {
  const canon = o => { const x = { ...o }; delete x.updated; return JSON.stringify(Object.keys(x).sort().map(k => [k, x[k]])); };
  const was = {};
  for (const s of prevSystems || []) for (const n of s.nodes) was[s.id + '|' + n.id] = n;
  let count = 0;
  for (const s of nextSystems) for (const n of s.nodes) {
    if (n.t !== 'd') continue;
    const o = was[s.id + '|' + n.id];
    if (!o || canon(o) !== canon(n)) { n.updated = now; count++; }
  }
  return count;
}
// CSV text for a table (rows of values). Fields with commas, quotes or line breaks are quoted. A byte-order mark lets Excel read accents.
function toCsv(rows) {
  // A cell starting with = + - @ or a tab would run as a formula in Excel, so it gets a leading apostrophe (negative numbers too)
  const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
// Data files (browser mode, export/import). The file is the state plus `schemaVersion`, the same number as SCHEMA in store.js.
// Additive changes need no migration. A rename or restructure adds MIGRATIONS[n] (turns a version-n state into n+1) and a test.
const FILE_SCHEMA = 9, MIGRATIONS = { 6: J => J, 7: J => J, 8: J => J }; // 6 -> 7 added contracts and cp, 7 -> 8 the schedule (all optional), 8 -> 9 changed only how the database stores baselines: nothing to change
// Text of a file -> state, migrated up to `to`. Throws a message the page can show. A file with no schemaVersion is read as current (files without it were written at schema 6, and the later steps change nothing).
function readFile(text, to = FILE_SCHEMA, mig = MIGRATIONS) {
  let J; try { J = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { throw new Error('This is not a JSON file.'); }
  if (!J || typeof J !== 'object' || Array.isArray(J)) throw new Error('This file is not PM-Central data.');
  let v = J.schemaVersion ?? FILE_SCHEMA;
  if (!Number.isInteger(v) || v < 1) throw new Error(`This file has a bad schemaVersion (${J.schemaVersion}).`);
  if (v > to) throw new Error(`This file is schema ${v}; this build reads up to schema ${to}. Open it with a newer build.`);
  delete J.schemaVersion; delete J.exportedAt; // exportedAt is read from the text by the importer
  for (; v < to; v++) { if (!mig[v]) throw new Error(`No migration from schema ${v} to ${v + 1}.`); J = mig[v](J); }
  return J;
}
const writeFile = (state, v = FILE_SCHEMA) => JSON.stringify({ schemaVersion: v, ...state });
// Export file: the project (systems, milestones and the Level 1 and 2 schedule, not the screen layout) with schemaVersion and the time it was written.
const exportText = (S, now) => JSON.stringify({ schemaVersion: FILE_SCHEMA, exportedAt: now, milestones: S.milestones || [], ...(S.orgs ? { orgs: S.orgs } : {}), systems: S.systems, ...(S.plan ? { plan: S.plan } : {}), ...(S.guide ? { guide: S.guide } : {}) }); // orgs: people point at them (#62)
// What an import would replace or bring in, for the preview.
const countsOf = S => {
  const c = { systems: 0, elements: 0, deliverables: 0, baselines: 0 };
  for (const s of S.systems || []) { c.systems++; c.baselines += (s.baselines || []).length; for (const n of s.nodes || []) c[n.t === 'd' ? 'deliverables' : 'elements']++; }
  if (S.plan) c.activities = (S.plan.acts || []).length;
  return c;
};
// Latest recorded change or baseline time, or '' if none. An import file older than this would overwrite newer work.
// ponytail: only changes logged after a first baseline are seen; edits before any baseline are not. Add a project-level saved-at if that bites.
const lastChangeAt = S => [...(S.systems || []), ...(S.plan ? [S.plan] : [])].flatMap(s => [...(s.changes || []), ...(s.baselines || []).flatMap(b => [{ at: b.date }, ...(b.changes || [])])]).reduce((m, c) => (c.at && c.at > m ? c.at : m), '');
// ---- Overview tab (pure, shared with the tests). Dates are local YYYY-MM-DD strings, so plain string compares order them. ----
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (day, n) => { const t = new Date(day + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const isOverdue = (n, today) => n.t === 'd' && !!n.plannedFinish && n.plannedFinish < today && n.status !== 'Complete';
// Every deliverable has a status; none set (data typed before 2026-12-19, or cli.js) counts as Not started.
const STATUS_BUCKETS = [...DELIV_STATUSES], statusOf = n => n.status || 'Not started';
// Deliverables of every system after the filters f = { ms: '' | 'none' | milestone id, sys: '' | system id, l1: '' | level-1 element id },
// each with its system, code and level-2 element (deliverables above level 2 have none).
function ovItems(S, f = {}) {
  const out = [];
  for (const s of S.systems) {
    if (f.sys && s.id !== f.sys) continue;
    const I = info(s.nodes), byId = Object.fromEntries(s.nodes.map(n => [n.id, n]));
    const l1Of = n => { for (let q = n.p; q && byId[q]; q = byId[q].p) if (I.lvl[q] === 1) return q; return ''; };
    for (const n of dfs(I)) {
      if (n.t !== 'd' || (f.ms && (f.ms === 'none' ? n.ms : n.ms !== f.ms))) continue;
      const l1 = l1Of(n);
      if (f.l1 && l1 !== f.l1) continue;
      out.push({ n, s, code: I.code[n.id], l1, l1Name: l1 ? `${I.code[l1]} ${byId[l1].name}` : '(system root)' });
    }
  }
  return out;
}
// Status counts, one row per group: by 'count' (one row), 'sys' (per system) or 'l1' (per level-1 element)
function ovCounts(items, by = 'count') {
  const key = by === 'sys' ? x => x.s.name : by === 'l1' ? x => `${x.s.name} · ${x.l1Name}` : () => 'All deliverables';
  const rows = new Map();
  if (by === 'count') rows.set('All deliverables', null);
  for (const x of items) {
    const k = key(x);
    const r = rows.get(k) || { label: k, counts: Object.fromEntries(STATUS_BUCKETS.map(b => [b, 0])), total: 0 };
    r.counts[statusOf(x.n)]++; r.total++; rows.set(k, r);
  }
  return [...rows.entries()].map(([label, r]) => r || { label, counts: Object.fromEntries(STATUS_BUCKETS.map(b => [b, 0])), total: 0 });
}
// What needs a status: the 16 open deliverables updated longest ago, leaving out any updated in the current calendar week (Monday-Sunday).
const ovStale = (items, now = Date.now(), n = 16) => items.filter(x => x.n.status !== 'Complete' && notThisWeek(x.n.updated, now))
  .sort((a, b) => { const x = a.n.updated || '', y = b.n.updated || ''; return x < y ? -1 : x > y ? 1 : 0; }).slice(0, n);
// Due within `days` (and overdue): open WBS deliverables by planned finish. Sorted by date, so overdue items come first.
const ovUpcoming = (items, today, days = 30) => {
  const end = addDays(today, days);
  return items.filter(x => x.n.plannedFinish && x.n.status !== 'Complete' && x.n.plannedFinish <= end)
    .map(x => ({ type: 'wbs', date: x.n.plannedFinish, overdue: x.n.plannedFinish < today, item: x }))
    .sort((a, b) => a.date.localeCompare(b.date));
};
// ---- Contracts (schema 7) ----
// Next report due: the last report (or the contract start) plus the reporting frequency; '' when As required or no date is known.
// Months keep the day of the month, clamped to the month's end (31 Jan + 1 month = 28/29 Feb).
const FREQ_STEP = { Weekly: [0, 7], Biweekly: [0, 14], Monthly: [1, 0], Quarterly: [3, 0], Annually: [12, 0] };
function nextReport(c) {
  const st = FREQ_STEP[c.freq], from = c.lastReport || c.start;
  if (!st || !from) return '';
  const t = new Date(from + 'T00:00:00Z');
  if (st[0]) {
    const day = t.getUTCDate(); t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() + st[0]);
    t.setUTCDate(Math.min(day, new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()));
  } else t.setUTCDate(t.getUTCDate() + st[1]);
  return t.toISOString().slice(0, 10);
}
// The flag asked for on 2026-12-19: a contract deliverable whose contracted date is AFTER a linked WBS deliverable's planned finish.
// Returns those linked WBS deliverables (a WBS finish after the contracted date is not flagged).
const contractAfterWbs = (it, byId) => (it.due ? (it.links || []).map(id => byId[id]).filter(n => n && n.plannedFinish && it.due > n.plannedFinish) : []);
// Overview: contract deliverables (contracted date, not yet delivered) and contract reports (next report due) within `days`, or overdue.
// Only the system filter applies (contract items have no milestone or WBS level). Closed contracts are left out.
function ovContractUpcoming(S, f, today, days = 30) {
  const end = addDays(today, days), out = [];
  for (const s of S.systems) {
    if (f.sys && s.id !== f.sys) continue;
    const I = info(s.nodes), byId = Object.fromEntries(s.nodes.map(n => [n.id, n]));
    for (const c of s.contracts || []) {
      if (c.status === 'Closed') continue;
      const cn = [c.number, c.name].filter(Boolean).join(' ') || '(unnamed contract)';
      for (const it of c.items || []) {
        if (!it.due || it.done || it.due > end) continue;
        const after = contractAfterWbs(it, byId);
        out.push({ type: 'contract', cid: c.id, iid: it.id, date: it.due, overdue: it.due < today, label: `${cn}: ${it.name || '(unnamed)'}`, sys: s, flag: after.length > 0,
          detail: after.length ? `Contract date after WBS finish: ${after.map(n => `${I.code[n.id]} (${n.plannedFinish})`).join(', ')}` : `PM ${personName(s, c.pm) || '—'}` });
      }
      const r = nextReport(c);
      if (r && r <= end) out.push({ type: 'report', cid: c.id, date: r, overdue: r < today, label: `${cn}: ${c.freq} report`, sys: s, detail: `PM ${personName(s, c.pm) || '—'}` });
    }
  }
  return out;
}
// ---- Overview alerts: red = act, yellow = watch ----
// Due dates: red when past, yellow within 7 days. Updates are due every calendar week (Monday-Sunday, decided 2026-12-19): a deliverable
// updated this week is not listed; otherwise red when older than 4 weeks (or never updated), yellow at 2-4 weeks, no colour below 2 weeks.
const dueLv = (date, today) => (!date ? '' : date < today ? 'r' : date <= addDays(today, 7) ? 'y' : '');
const daysSince = (stamp, now = Date.now()) => (stamp ? Math.floor((now - Date.parse(stamp)) / 864e5) : null);
const ageLv = days => (days === null || days > 28 ? 'r' : days >= 14 ? 'y' : '');
const weekStart = (now = Date.now()) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }; // local Monday 00:00
const notThisWeek = (stamp, now = Date.now()) => !stamp || Date.parse(stamp) < weekStart(now);
// Red and yellow counts per Overview box. items = ovItems(...), con = ovContractUpcoming(...). WBS deliverables: red = overdue or the same
// person in two sign-off roles, yellow = due within 7 days or On hold (D has the four counts). A contract item is also yellow when its
// contracted date is after a linked WBS finish. Stale counts every open deliverable in the filters not updated this week, not only the 16 shown.
function ovAlerts(items, con, today, now = Date.now()) {
  const n = (list, f, l) => list.filter(x => f(x) === l).length;
  const wbs = ovUpcoming(items, today), cl = e => dueLv(e.date, today) || (e.flag ? 'y' : '');
  const stale = items.filter(x => x.n.status !== 'Complete' && notThisWeek(x.n.updated, now)), lvS = x => ageLv(daysSince(x.n.updated, now));
  const D = { overdue: n(wbs, e => dueLv(e.date, today), 'r'), clash: items.filter(x => roleClash(x.n)).length, soon: n(wbs, e => dueLv(e.date, today), 'y'), hold: items.filter(x => x.n.status === 'On hold').length };
  return { wbs: [D.overdue + D.clash, D.soon + D.hold], D, con: [n(con, cl, 'r'), n(con, cl, 'y')], stale: [n(stale, lvS, 'r'), n(stale, lvS, 'y')] };
}
// ---- Resource pool (schema 7): people per system (systems[].people), organizations shared by all systems (S.orgs). ----
// Person fields hold a person id: deliverable manager, preparer, reviewer, approver; WBS element CAM (node keys below); contract pm.
// A value that is no person id (typed before the pool, or by cli.js) still shows as text.
const PERSON_KEYS = ['manager', 'preparer', 'reviewer', 'approver', 'cam'], SIGN_KEYS = ['preparer', 'reviewer', 'approver'];
const DEFAULT_ORGS = ['Project management', 'Engineering', 'Supply chain', 'Procurement', 'Construction', 'Commissioning', 'Operations'];
const personName = (s, v) => (v ? (s?.people || []).find(p => p.id === v)?.name ?? v : '');
// Preparer, reviewer and approver must be three different people (decided 2026-12-19: allowed, but flagged red)
const roleClash = n => { const v = SIGN_KEYS.map(k => n[k]).filter(Boolean); return new Set(v).size < v.length; };
// Every place a person is named in a system's current data, by role
function personItems(s, pid) {
  const I = info(s.nodes), out = [];
  for (const n of dfs(I)) for (const k of PERSON_KEYS) if (n[k] === pid) out.push({ kind: 'node', id: n.id, role: k, label: `${I.code[n.id]} ${n.name}` });
  for (const c of s.contracts || []) if (c.pm === pid) out.push({ kind: 'contract', id: c.id, role: 'pm', label: [c.number, c.name].filter(Boolean).join(' ') || '(unnamed contract)' });
  for (const h of s.handoffs || []) for (const k of ['fromPerson', 'toPerson']) if (h[k] === pid) out.push({ kind: 'handoff', id: h.id, role: k, label: h.name || '(unnamed interface)' });
  return out;
}
// A person's deliverables (manager/preparer/reviewer/approver), one row per deliverable; ov = planned dates overlap another row's
function personTasks(s, pid) {
  const I = info(s.nodes), R = { manager: 'Manager', preparer: 'Preparer', reviewer: 'Reviewer', approver: 'Approver' };
  const rows = dfs(I).filter(n => n.t === 'd' && Object.keys(R).some(k => n[k] === pid)).map(n => ({ id: n.id, code: I.code[n.id], name: n.name,
    role: Object.keys(R).filter(k => n[k] === pid).map(k => R[k]).join(', '), status: n.status || 'Not started', start: n.plannedStart || '', finish: n.plannedFinish || '', days: n.dur || '' }));
  for (const r of rows) r.ov = !!(r.start && r.finish) && rows.some(o => o !== r && o.start && o.finish && o.start <= r.finish && r.start <= o.finish);
  return rows;
}
// Moves the given items (default: all) from one person to another; to = '' clears the field
function reassign(s, from, to, items = personItems(s, from)) {
  for (const it of items) {
    const o = it.kind === 'node' ? s.nodes.find(n => n.id === it.id) : it.kind === 'handoff' ? (s.handoffs || []).find(h => h.id === it.id) : (s.contracts || []).find(c => c.id === it.id);
    if (!o || o[it.role] !== from) continue;
    if (to) o[it.role] = to; else delete o[it.role];
  }
}
// Typed names -> people (the schema-7 migration): each distinct name in a system's person fields, current and baselines, becomes a person
// of that system (imported: '1', organization, title and email blank) and the fields hold its id. Organizations start with DEFAULT_ORGS.
function namesToPeople(S, mkId) {
  S.orgs ??= DEFAULT_ORGS.map(name => ({ id: mkId(), name }));
  for (const s of S.systems) {
    s.people ??= [];
    const ids = new Set(s.people.map(p => p.id)), byName = new Map(s.people.map(p => [p.name.toLowerCase(), p.id]));
    const fix = (o, k) => {
      const v = typeof o[k] === 'string' ? o[k].trim() : '';
      if (!v || ids.has(v)) return;
      let id = byName.get(v.toLowerCase());
      if (!id) { id = mkId(); s.people.push({ id, name: v, imported: '1' }); byName.set(v.toLowerCase(), id); ids.add(id); }
      o[k] = id;
    };
    const fixAll = (nodes, contracts) => { for (const n of nodes) PERSON_KEYS.forEach(k => fix(n, k)); for (const c of contracts || []) fix(c, 'pm'); };
    fixAll(s.nodes, s.contracts);
    for (const b of s.baselines || []) fixAll(b.nodes, b.contracts);
  }
  return S;
}
// Schema-7 defaults (migration): every deliverable gets a status (Not started when none) and an update stamp (now when none), so
// nothing is 'never updated'. Baseline copies get the same status default, so the migration adds no pending changes.
function deliverableDefaults(S, now) {
  for (const s of S.systems) {
    for (const n of s.nodes) if (n.t === 'd') { n.status ||= 'Not started'; n.updated ||= now; }
    for (const b of s.baselines || []) for (const n of b.nodes) if (n.t === 'd') n.status ||= 'Not started';
  }
  return S;
}
// People and organizations: ids, text fields, organization and reports-to must exist
function checkPeople(S, bad) {
  if (S.orgs !== undefined && (!Array.isArray(S.orgs) || S.orgs.some(o => !o || typeof o.id !== 'string' || typeof o.name !== 'string'))) bad.push('organizations: each needs an id and a name');
  const orgIds = new Set((Array.isArray(S.orgs) ? S.orgs : []).map(o => o && o.id));
  for (const s of S.systems) {
    if (!s || s.people === undefined) continue;
    if (!Array.isArray(s.people)) { bad.push(`${s.name}: people is not a list`); continue; }
    const ids = new Set();
    for (const p of s.people) {
      if (!p || typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name.trim()) { bad.push(`${s.name}: a person has no id or name`); continue; }
      if (ids.has(p.id)) bad.push(`${s.name}: duplicate person id ${p.id}`);
      ids.add(p.id);
      for (const k of ['org', 'title', 'email', 'reportsTo', 'left', 'imported']) if (p[k] !== undefined && typeof p[k] !== 'string') bad.push(`${s.name}: "${p.name}" ${k} is not text`);
      if (p.org && !orgIds.has(p.org)) bad.push(`${s.name}: "${p.name}" is in an organization that does not exist (${p.org})`);
    }
    for (const p of s.people) if (p && p.reportsTo && !ids.has(p.reportsTo)) bad.push(`${s.name}: "${p.name}" reports to a person who does not exist (${p.reportsTo})`);
  }
}
// ---- Interface dates (schema 7): handoffs per system (systems[].handoffs). One organization and person gives something to another by a
// need date. The planned date is the latest planned finish of the linked deliverables. Red when planned is after need; yellow when planned
// is within 7 days before need, or when the handoff was kept open after all its deliverables completed. A Complete handoff has no flag.
const handoffPlanned = (h, byId) => (h.links || []).map(id => byId[id]?.plannedFinish).filter(Boolean).sort().at(-1) || '';
const linksDone = (h, byId) => (h.links || []).length > 0 && h.links.every(id => byId[id]?.status === 'Complete');
function handoffLv(h, byId) {
  if (h.status === 'Complete') return '';
  if (h.keptOpen) return 'y';
  const pl = handoffPlanned(h, byId);
  if (!pl || !h.need) return '';
  return pl > h.need ? 'r' : pl >= addDays(h.need, -7) ? 'y' : '';
}
// Handoffs of every system (f.sys filters), each with its system, planned date, slip in days (planned - need) and flag
function handoffRows(S, f = {}) {
  const out = [];
  for (const s of S.systems) {
    if (f.sys && s.id !== f.sys) continue;
    const byId = Object.fromEntries(s.nodes.map(n => [n.id, n]));
    for (const h of s.handoffs || []) {
      if (f.open && h.status === 'Complete') continue;
      const planned = handoffPlanned(h, byId);
      out.push({ h, s, planned, lv: handoffLv(h, byId), done: linksDone(h, byId), slip: planned && h.need ? Math.round((Date.parse(planned) - Date.parse(h.need)) / 864e5) : null });
    }
  }
  return out.sort((a, b) => { const x = a.h.need || '~', y = b.h.need || '~'; return x < y ? -1 : x > y ? 1 : 0; }); // no need date last (plain compare: '~' after any date)
}
// Handoffs whose deliverables are all Complete and that are still open and not yet asked about: the page asks to complete or keep open
const handoffsToAsk = s => { const byId = Object.fromEntries(s.nodes.map(n => [n.id, n])); return (s.handoffs || []).filter(h => h.status !== 'Complete' && !h.keptOpen && linksDone(h, byId)); };
// ---- Critical path (schema 7): s.cp = {links: [[from, to]], start?: project start}. Each deliverable with a duration (node.dur, whole
// working days, as text) starts the working day after its latest predecessor finishes (finish-to-start), or at the project start when it
// has none. The latest finish is the project end; float = working days an item can slip without moving the end; float 0 = critical.
// Fixed: a Complete item keeps its actual (else planned) dates; an In progress item starts at its actual start. An item with no duration
// but a typed planned finish counts as fixed too. Working days are Mon-Fri. ponytail: no holiday calendar; add one when it matters.
const isWork = d => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w > 0 && w < 6; };
const onWork = (d, step = 1) => { while (!isWork(d)) d = addDays(d, step); return d; }; // d, or the nearest working day ahead (step -1: back)
// whole weeks in one step (5 working days = 7 calendar days), then at most 4 single days: cheap on large systems
const addWork = (d, n) => { const k = n < 0 ? -1 : 1, m = Math.abs(n); d = addDays(onWork(d, k), k * 7 * Math.floor(m / 5)); for (let i = 0; i < m % 5; i++) d = onWork(addDays(d, k), k); return d; };
const workBetween = (a, b) => { if (b <= a) return 0; const n = Math.round((Date.parse(b) - Date.parse(a)) / 864e5), w = Math.floor(n / 7); let c = 5 * w; for (let d = addDays(a, 7 * w); d < b; d = addDays(d, 1)) if (isWork(addDays(d, 1))) c++; return c; }; // after a, up to b
const durOf = n => (/^[1-9]\d*$/.test(n.dur || '') ? +n.dur : 0);
// The longest unbroken chain of links (deliverables from the first to the last), worked out without recursion. Links in a loop are not counted.
// A system may not have a chain longer than MAX_CHAIN: schedule() and flowOf() walk a chain by recursion, and 250 is far below the stack limit.
const MAX_CHAIN = 250;
function chainLen(links) {
  const out = new Map(), indeg = new Map(), len = new Map();
  for (const [f, t] of links || []) { (out.get(f) || out.set(f, []).get(f)).push(t); indeg.set(t, (indeg.get(t) || 0) + 1); if (!indeg.has(f)) indeg.set(f, 0); }
  const todo = [...indeg].filter(([, n]) => !n).map(([id]) => id);
  let best = 0;
  for (let i = 0; i < todo.length; i++) {
    const id = todo[i], l = (len.get(id) || 0) + 1;
    if (l > best) best = l;
    for (const t of out.get(id) || []) { if (l > (len.get(t) || 0)) len.set(t, l); indeg.set(t, indeg.get(t) - 1); if (!indeg.get(t)) todo.push(t); }
  }
  return best;
}
// Why a new link from -> to cannot be added to a system's links, or '' when it can (one search, no recursion)
function linkProblem(links, from, to) {
  if (from === to) return 'A deliverable cannot be its own predecessor.';
  if ((links || []).some(l => l[0] === from && l[1] === to)) return 'That link is already there.';
  const out = {}; for (const [f, t] of links || []) (out[f] ||= []).push(t);
  const st = [to], seen = new Set();
  while (st.length) { const x = st.pop(); if (x === from) return 'That link would make a loop.'; if (!seen.has(x)) { seen.add(x); st.push(...(out[x] || [])); } }
  const p = chainProblem([...(links || []), [from, to]]);
  return p ? `That link would make ${p}.` : '';
}
const chainProblem = links => (chainLen(links) > MAX_CHAIN ? `a chain of more than ${MAX_CHAIN} linked deliverables (the limit)` : '');
function schedule(s) {
  const D = new Map(s.nodes.filter(n => n.t === 'd').map(n => [n.id, n])), start = s.cp?.start;
  const links = (s.cp?.links || []).filter(([f, t]) => D.has(f) && D.has(t)), pre = {}, suc = {};
  for (const [f, t] of links) { (pre[t] ||= []).push(f); (suc[f] ||= []).push(t); }
  const es = {}, ef = {}, held = {}, busy = new Set();
  const F = id => {
    if (id in ef) return ef[id];
    if (busy.has(id)) return null; // a loop in the links: that link is ignored
    busy.add(id);
    const n = D.get(id), dur = durOf(n);
    let a = null, b = null;
    if (n.status === 'Complete' && (n.actualFinish || n.plannedFinish)) { b = n.actualFinish || n.plannedFinish; a = n.actualStart || n.plannedStart || b; held[id] = 1; }
    else if (dur) {
      if (n.status === 'In progress' && n.actualStart) { a = n.actualStart; held[id] = 1; }
      else { const p = (pre[id] || []).map(F).filter(Boolean).sort(); a = p.length ? addWork(p.at(-1), 1) : start || n.plannedStart ? onWork(start || n.plannedStart) : null; }
      if (a) b = addWork(a, dur - 1);
    } else if (n.plannedFinish) { b = n.plannedFinish; a = n.plannedStart || b; held[id] = 1; }
    busy.delete(id);
    es[id] = a; ef[id] = b; return b;
  };
  for (const id of D.keys()) F(id);
  // A deliverable with no duration and no links (level of effort, e.g. monthly reports) is drawn from its typed dates but does not set the
  // project finish and is never critical: otherwise it finishes last and every real chain looks like it has float.
  const counts = id => durOf(D.get(id)) || id in pre || id in suc;
  const end = [...D.keys()].filter(id => ef[id] && counts(id)).map(id => ef[id]).sort().at(-1) || '', lf = {}, ls = {}, fl = {};
  const L = id => {
    if (id in ls) return ls[id];
    if (busy.has(id)) return null;
    busy.add(id);
    const ss = (suc[id] || []).filter(t => ef[t]).map(L).filter(Boolean).sort();
    lf[id] = ss.length ? addWork(ss[0], -1) : end;
    busy.delete(id);
    return (ls[id] = held[id] ? es[id] : addWork(lf[id], 1 - durOf(D.get(id))));
  };
  for (const id of D.keys()) if (ef[id] && counts(id)) { L(id); fl[id] = workBetween(ef[id], lf[id]); }
  const crit = new Set(Object.keys(fl).filter(id => fl[id] === 0 && D.get(id).status !== 'Complete'));
  return { es, ef, lf, fl, end, crit, pre, links };
}
// Flow view: the targets and every deliverable that feeds them (cp.links walked backward). col = left-to-right column (0 = no predecessors).
function flowOf(s, targets) {
  const pre = {}; for (const [f, t] of s.cp?.links || []) (pre[t] ||= []).push(f);
  const col = {}, busy = new Set();
  const C = id => { if (id in col) return col[id]; if (busy.has(id)) return 0; busy.add(id); col[id] = Math.max(-1, ...(pre[id] || []).map(C)) + 1; busy.delete(id); return col[id]; };
  const seen = new Set(), st = [...targets];
  while (st.length) { const x = st.pop(); if (!seen.has(x)) { seen.add(x); st.push(...(pre[x] || [])); } }
  seen.forEach(C);
  return { ids: [...seen], col, links: (s.cp?.links || []).filter(([f, t]) => seen.has(f) && seen.has(t)) };
}
// Writes the scheduled dates into plannedStart/plannedFinish of each deliverable with a duration (not Complete: its planned dates are
// locked). Returns how many changed. The page runs it on every data change; the dates then feed the Overview, Interfaces and Contracts.
// ponytail: reschedules the whole system on every change (~150 ms at 5,000 linked deliverables on the Mac); skip unchanged systems if Windows needs it.
function applySchedule(s) {
  const sc = schedule(s);
  let n = 0;
  for (const x of s.nodes) if (x.t === 'd' && durOf(x) && x.status !== 'Complete' && sc.ef[x.id] && (x.plannedStart !== sc.es[x.id] || x.plannedFinish !== sc.ef[x.id])) { x.plannedStart = sc.es[x.id]; x.plannedFinish = sc.ef[x.id]; n++; }
  return n;
}
// Actual dates from status changes (old vs new systems, matched by id): In progress or Complete stamps actualStart (Complete straight from
// Not started uses a past planned start, else today); Complete stamps actualFinish; leaving Complete clears actualFinish. Both stay editable.
function stampActuals(prevSystems, nextSystems, today) {
  const was = {};
  for (const s of prevSystems || []) for (const n of s.nodes) was[s.id + '|' + n.id] = n.status;
  for (const s of nextSystems) for (const n of s.nodes) {
    const w = was[s.id + '|' + n.id];
    if (n.t !== 'd' || w === n.status) continue;
    if (n.status === 'In progress' || n.status === 'Complete') n.actualStart ||= n.status === 'Complete' && n.plannedStart && n.plannedStart < today ? n.plannedStart : today;
    if (n.status === 'Complete') n.actualFinish ||= today;
    else if (w === 'Complete') delete n.actualFinish;
  }
}
// A milestone's forecast: the latest finish (actual when Complete) of its deliverables in every system; late when after its target.
const finishOf = n => (n.status === 'Complete' && n.actualFinish) || n.plannedFinish || '';
function msForecast(S, m) {
  const f = S.systems.flatMap(s => s.nodes.filter(n => n.t === 'd' && n.ms === m.id).map(finishOf)).filter(Boolean).sort().at(-1) || '';
  return { forecast: f, late: !!(f && m.target && f > m.target), days: f && m.target ? Math.round((Date.parse(f) - Date.parse(m.target)) / 864e5) : null };
}

// Every system meets the same milestones on its own dates. A system's date for a milestone is the latest finish of its deliverables tagged with it
// (finishOf); it has met it when all of them are Complete. The project meets it when the last system does. cells[j] / project[j] follow S.milestones.
function msBySystem(S) {
  const ms = S.milestones || [], gap = (t, f) => (t && f ? Math.round((Date.parse(f) - Date.parse(t)) / 864e5) : null);
  const rows = (S.systems || []).map(sys => ({ sys, cells: ms.map(m => {
    const d = sys.nodes.filter(n => n.t === 'd' && n.ms === m.id), forecast = d.map(finishOf).filter(Boolean).sort().at(-1) || '', nDone = d.filter(n => n.status === 'Complete').length;
    return { n: d.length, nDone, forecast, done: d.length > 0 && nDone === d.length, days: gap(m.target, forecast) };
  }) }));
  const project = ms.map((m, j) => {
    const cs = rows.map(r => r.cells[j]).filter(c => c.n), forecast = cs.map(c => c.forecast).filter(Boolean).sort().at(-1) || '';
    return { n: cs.length, forecast, done: cs.length > 0 && cs.every(c => c.done), days: gap(m.target, forecast), by: (forecast && rows.find(r => r.cells[j].forecast === forecast)?.sys.name) || '' };
  });
  return { ms, rows, project };
}

// ---- Level 1 and 2 schedule: its own activities and ties, apart from the system WBS. ----
// Working-day calendar, Mon-Fri less the holidays. Working days are numbered, so adding or comparing is arithmetic, not a day-by-day walk.
// at(d) = number of the first working day on or after d; upTo(d) = of the last one on or before d; date(i) = the date of working day i.
function planCalendar(holidays = []) {
  const dayNo = d => Date.parse(d + 'T00:00:00Z') / 864e5 - 4; // days since Monday 1970-01-05
  const weekdays = n => { const q = Math.floor(n / 7); return 5 * q + Math.min(n - 7 * q, 5); }; // Mon-Fri days before day n
  const off = [...new Set(holidays.map(h => (typeof h === 'string' ? h : h.date)).filter(d => isDate(d) && isWork(d)).map(d => weekdays(dayNo(d))))].sort((a, b) => a - b);
  const adj = off.map((w, k) => w - k);
  const under = (list, x, orEqual) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] < x || (orEqual && list[m] === x)) lo = m + 1; else hi = m; } return lo; };
  const before = n => { const w = weekdays(n); return w - under(off, w); };
  const date = i => { const w = i + under(adj, i, true), q = Math.floor(w / 5); return new Date((7 * q + w - 5 * q + 4) * 864e5).toISOString().slice(0, 10); };
  return { at: d => before(dayNo(d)), upTo: d => before(dayNo(d) + 1) - 1, date };
}
const TIE_TYPES = ['FS', 'SS', 'FF'];
const planParents = plan => new Set((plan.acts || []).map(a => a.p).filter(Boolean));
// Why a tie from -> to cannot be added to the plan, or null. Ties connect milestones and bars with nothing under them, and never loop.
function tieProblem(plan, from, to, type = 'FS', skipTie) {
  const byId = new Map((plan.acts || []).map(a => [a.id, a])), parents = planParents(plan);
  if (!TIE_TYPES.includes(type)) return 'The tie type must be FS, SS or FF.';
  if (!byId.has(from) || !byId.has(to)) return 'The tie names an activity that does not exist.';
  if (from === to) return 'An activity cannot be tied to itself.';
  if (parents.has(from) || parents.has(to)) return 'Ties connect milestones and bars with no rows under them.';
  const next = new Map();
  for (const t of plan.ties || []) {
    if (t.id === skipTie) continue;
    if (t.from === from && t.to === to) return 'These two are already tied.';
    (next.get(t.from) || next.set(t.from, []).get(t.from)).push(t.to);
  }
  const seen = new Set(), todo = [to];
  while (todo.length) {
    const id = todo.pop();
    if (id === from) return 'That tie would make a loop.';
    if (seen.has(id)) continue;
    seen.add(id); todo.push(...(next.get(id) || []));
  }
  return null;
}
// Why what is typed on activity a over-constrains it, or null. hasKids: rows under it. tied: it has a predecessor.
function overConstraint(a, hasKids, tied) {
  const typed = [a.start && 'start', a.finish && 'finish', a.dur && 'duration'].filter(Boolean);
  if (hasKids) return typed.length ? 'A row with rows under it takes its dates from them: clear its start, finish and duration.' : null;
  if (a.kind === 'ms') {
    if (a.finish || a.dur) return 'A milestone has one date only.';
    return tied && a.start ? 'This milestone is driven by its ties: clear its date.' : null;
  }
  if (tied) return a.start || a.finish ? 'An activity with a predecessor takes a duration only: clear its start and finish.' : null;
  return typed.length === 3 ? 'Enter any two of start, finish and duration, not all three.' : null;
}
// A date or duration box of row a that cannot be typed: rows under it, a tied milestone, or the start and finish of a tied bar
const dateLocked = (a, field, kids, tied) => !!kids || (a.kind === 'ms' ? field !== 'start' || !!tied : !!tied && field !== 'dur');
// One edit of start, finish or dur (value '' clears it). Returns what is then typed on the row, never all three: {start?, finish?, dur?}, or {error}.
// A new duration or start moves the finish; a new finish changes the duration.
function applyDateEdit(a, field, value, { kids = false, tied = false, holidays = [] } = {}) {
  if (dateLocked(a, field, kids, tied)) return { error: 'That is worked out here and cannot be typed.' };
  const v = String(value ?? '').trim(), cur = {};
  for (const k of ['start', 'finish', 'dur']) if (a[k]) cur[k] = a[k];
  if (v && (field === 'dur' ? !/^[1-9]\d*$/.test(v) : !isDate(v))) return { error: field === 'dur' ? 'Duration is a whole number of working days, 1 or more.' : `The ${field} date is not a real date.` };
  if (a.kind === 'ms') return v ? { start: v } : {};
  if (tied) return v ? { dur: v } : {};
  if (!v) { delete cur[field]; return cur; }
  const one = x => planSchedule({ acts: [{ id: 'x', ...x }], holidays }), all = { ...cur, ...one(cur).dates.x }; // the third, worked out
  const dur = all.dur && String(all.dur);
  const next = field === 'dur' ? (all.start ? { start: all.start, dur: v } : { ...cur, dur: v })
    : field === 'start' ? (dur ? { start: v, dur } : { ...cur, start: v })
    : all.start ? { start: all.start, finish: v } : { ...cur, finish: v };
  const bad = one(next).issues.x;
  return bad?.kind === 'blocked' ? { error: bad.msg } : next;
}
// Dates of every activity, worked out from what is typed and the ties. Returns { dates: {id: {start, finish, dur, ms?, summary?}},
// issues: {id: {kind: 'blocked'|'missing', msg}}, start, finish }. An activity with an issue has no dates, so no bar.
function planSchedule(plan) {
  const acts = plan?.acts || [], cal = planCalendar(plan?.holidays);
  const byId = new Map(acts.map(a => [a.id, a])), kids = new Map();
  for (const a of acts) if (a.p && byId.has(a.p)) (kids.get(a.p) || kids.set(a.p, []).get(a.p)).push(a);
  const pre = new Map(), suc = new Map(), wait = new Map();
  for (const t of plan?.ties || []) {
    if (!byId.has(t.from) || !byId.has(t.to) || kids.has(t.from) || kids.has(t.to) || !TIE_TYPES.includes(t.type)) continue;
    (pre.get(t.to) || pre.set(t.to, []).get(t.to)).push(t);
    (suc.get(t.from) || suc.set(t.from, []).get(t.from)).push(t.to);
    wait.set(t.to, (wait.get(t.to) || 0) + 1);
  }
  const dates = {}, issues = {};
  const flag = (id, msg, kind = 'missing') => { issues[id] = { kind, msg }; };
  const place = a => {
    const tied = pre.get(a.id), bad = overConstraint(a, false, !!tied), ms = a.kind === 'ms', dur = ms ? 0 : durOf(a);
    if (bad) return flag(a.id, bad, 'blocked');
    for (const k of ['start', 'finish']) if (a[k] && !isDate(a[k])) return flag(a.id, `The ${k} date is not a real date.`, 'blocked');
    if (tied) {
      if (!ms && !dur) return flag(a.id, 'Needs a duration.');
      let s = -Infinity;
      for (const t of tied) {
        const p = dates[t.from], lag = Number(t.lag) || 0;
        if (!p) return flag(a.id, `Waiting on “${byId.get(t.from).name}”, which has no dates.`);
        // a milestone falls on the day its predecessor finishes (FS), so it adds no day to a chain; a bar starts the next working day
        const from = t.type === 'SS' ? cal.at(p.start) + lag : cal.upTo(p.finish) + lag + (t.type === 'FS' && !ms ? 1 : 0);
        s = Math.max(s, t.type === 'FF' && !ms ? from - dur + 1 : from);
      }
      const start = cal.date(s);
      return void (dates[a.id] = ms ? { start, finish: start, dur: 0, ms: true } : { start, finish: cal.date(s + dur - 1), dur });
    }
    if (ms) return a.start ? void (dates[a.id] = { start: a.start, finish: a.start, dur: 0, ms: true }) : flag(a.id, 'Needs a date or a predecessor.');
    const { start, finish } = a;
    if (start && finish) {
      const n = cal.upTo(finish) - cal.at(start) + 1;
      if (finish < start || n < 1) return flag(a.id, 'No working days between the start and finish.', 'blocked');
      dates[a.id] = { start, finish, dur: n };
    } else if (start && dur) dates[a.id] = { start, finish: cal.date(cal.at(start) + dur - 1), dur };
    else if (finish && dur) dates[a.id] = { start: cal.date(cal.upTo(finish) - dur + 1), finish, dur };
    else flag(a.id, 'Needs two of start, finish and duration.');
  };
  // ties are worked in order (no recursion, so a long chain is fine); whatever is never reached is in a loop or behind one
  const todo = acts.filter(a => !kids.has(a.id) && !wait.has(a.id));
  for (let i = 0; i < todo.length; i++) {
    const a = todo[i];
    place(a);
    for (const to of suc.get(a.id) || []) { wait.set(to, wait.get(to) - 1); if (!wait.get(to)) todo.push(byId.get(to)); }
  }
  for (const [id, n] of wait) if (n > 0) flag(id, 'Its ties go round in a loop.', 'blocked');
  // rows with rows under them: earliest start to latest finish of what is under them
  const done = new Set();
  const roll = a => {
    if (done.has(a.id)) return dates[a.id];
    done.add(a.id);
    let s = '', f = '';
    for (const k of kids.get(a.id)) {
      const d = kids.has(k.id) ? roll(k) : dates[k.id];
      if (!d) continue;
      if (!s || d.start < s) s = d.start;
      if (!f || d.finish > f) f = d.finish;
    }
    if (overConstraint(a, true)) flag(a.id, overConstraint(a, true), 'blocked');
    if (s) dates[a.id] = { start: s, finish: f, dur: Math.max(0, cal.upTo(f) - cal.at(s) + 1), summary: true };
    else delete dates[a.id];
    return dates[a.id];
  };
  for (const a of acts) if (kids.has(a.id)) roll(a);
  let start = '', finish = '';
  for (const d of Object.values(dates)) { if (!start || d.start < start) start = d.start; if (!finish || d.finish > finish) finish = d.finish; }
  return { dates, issues, start, finish };
}
// The critical path to one activity or milestone: the rows and ties that decide its date. A tie decides when it sets the successor's start
// (the same sums planSchedule uses); a row with no ties starts the chain. Returns {acts: Set, ties: Set, days: working days from the chain's start to the target's finish}.
function criticalTo(plan, sc, target) {
  const byId = new Map((plan.acts || []).map(a => [a.id, a])), parents = planParents(plan), cal = planCalendar(plan.holidays), pre = new Map();
  for (const t of plan.ties || []) if (byId.has(t.from) && byId.has(t.to) && !parents.has(t.from) && !parents.has(t.to) && TIE_TYPES.includes(t.type)) (pre.get(t.to) || pre.set(t.to, []).get(t.to)).push(t);
  const acts = new Set(), ties = new Set(), todo = [target];
  let first = sc.dates[target]?.start;
  while (todo.length) {
    const id = todo.pop(), d = sc.dates[id];
    if (acts.has(id) || !d) continue;
    acts.add(id);
    if (d.start < first) first = d.start;
    const ms = byId.get(id).kind === 'ms', at = cal.at(d.start);
    for (const t of pre.get(id) || []) {
      const p = sc.dates[t.from]; if (!p) continue;
      const lag = Number(t.lag) || 0, from = t.type === 'SS' ? cal.at(p.start) + lag : cal.upTo(p.finish) + lag + (t.type === 'FS' && !ms ? 1 : 0);
      if ((t.type === 'FF' && !ms ? from - d.dur + 1 : from) === at) { ties.add(t.id); todo.push(t.from); }
    }
  }
  const f = sc.dates[target];
  return { acts, ties, days: f && first ? cal.upTo(f.finish) - cal.at(first) + 1 : 0 };
}
// Working days from date a to date b (negative when b is earlier)
const planDays = (cal, a, b) => cal.upTo(b) - cal.upTo(a);

// ---- Schedule tab: rows and edits (pure; the page asks before anything typed is cleared) ----
const levelOf = (a, depth) => a.level || (depth <= 2 ? 1 : 2); // plant and system rows are Level 1, lower rows Level 2, unless set
// The rows to show, in tree order: [{a, depth (1 = top), code, kids}]. lv1: Level 1 rows only. closed: {id: 1} hides what is under a row.
function planRows(plan, { lv1 = false, closed = {} } = {}) {
  const I = info(plan?.acts || []), out = [];
  const walk = (pid, depth) => (I.kids[pid] || []).forEach(a => {
    if (!lv1 || levelOf(a, depth) === 1) out.push({ a, depth, code: I.code[a.id], kids: (I.kids[a.id] || []).length });
    if (!closed[a.id]) walk(a.id, depth + 1);
  });
  walk('', 1);
  return out;
}
const planUnder = (plan, id) => { const I = info(plan.acts), out = [], w = x => (I.kids[x] || []).forEach(a => { out.push(a.id); w(a.id); }); w(id); return out; };
const actName = a => a?.name || '(unnamed)';
// A row that gets something under it loses what was typed on it; reports what, so the page can ask first
function clearParent(plan, pid, clears, dropTies) {
  const q = plan.acts.find(a => a.id === pid);
  if (!q) return null;
  if (q.kind === 'ms') return `“${actName(q)}” is a milestone, so nothing can go under it.`;
  if (dropTies) plan.ties = plan.ties.filter(t => t.from !== pid && t.to !== pid);
  else if (plan.ties.some(t => t.from === pid || t.to === pid)) return `“${actName(q)}” has ties, so nothing can go under it. Remove its ties first.`;
  if (q.start || q.finish || q.dur) { delete q.start; delete q.finish; delete q.dur; clears.push(`the typed dates of “${actName(q)}” (it now takes them from the rows under it)`); }
  return null;
}
// Adds or changes one activity and its predecessor ties. edit = {id, name, kind, p, level?, start?, finish?, dur?, ties: [{from, type, lag}]}.
// Returns {plan, clears: [what would be cleared]} or {error}. The plan passed in is not changed.
function editAct(plan, edit, mkId) {
  const P = { ...emptyPlan(), ...copy(plan || {}) }, clears = [];
  let a = P.acts.find(x => x.id === edit.id);
  if (!a) { a = { id: edit.id || mkId() }; P.acts.push(a); }
  const name = String(edit.name || '').trim();
  if (!name) return { error: 'Give the activity a name.' };
  a.name = name; a.kind = edit.kind === 'ms' ? 'ms' : 'bar';
  if (edit.p === a.id || planUnder(P, a.id).includes(edit.p)) return { error: 'That would put a row under itself.' };
  a.p = edit.p || '';
  if (tooDeep(P.acts)) return { error: DEEP };
  if (edit.level === 1 || edit.level === 2) a.level = edit.level; else delete a.level;
  for (const k of ['start', 'finish', 'dur']) { const v = String(edit[k] ?? '').trim(); if (v) a[k] = v; else delete a[k]; }
  if (a.kind === 'ms') { delete a.finish; delete a.dur; }
  if (a.dur && !/^[1-9]\d*$/.test(a.dur)) return { error: 'Duration is a whole number of working days, 1 or more.' };
  const hasKids = P.acts.some(x => x.p === a.id);
  if (hasKids && a.kind === 'ms') return { error: 'A milestone cannot have rows under it.' };
  if (a.p) { const e = clearParent(P, a.p, clears); if (e) return { error: e }; }
  const old = P.ties.filter(t => t.to === a.id);
  P.ties = P.ties.filter(t => t.to !== a.id);
  for (const t of edit.ties || []) {
    if (!t.from) continue;
    const lag = Number(t.lag || 0);
    if (!Number.isInteger(lag)) return { error: 'Lag is a whole number of working days.' };
    const bad = tieProblem(P, t.from, a.id, t.type);
    if (bad) return { error: bad };
    P.ties.push({ id: old.find(o => o.from === t.from)?.id || mkId(), from: t.from, to: a.id, type: t.type, lag });
  }
  if (P.ties.some(t => t.to === a.id) && (a.start || a.finish)) {
    delete a.start; delete a.finish;
    clears.push(`the typed dates of “${a.name}” (its ties set them now)`);
  }
  const over = overConstraint(a, hasKids, P.ties.some(t => t.to === a.id));
  return over ? { error: over } : { plan: P, id: a.id, clears };
}
// Moves a row (and what is under it) under pid, before the row `before` (null = last)
function moveAct(plan, id, pid, before = null, dropTies = false) {
  const P = { ...emptyPlan(), ...copy(plan) }, a = P.acts.find(x => x.id === id), clears = [];
  if (!a || id === before) return { error: 'Nothing to move.' };
  if (pid === id || planUnder(P, id).includes(pid)) return { error: 'That would put a row under itself.' };
  if (pid && pid !== a.p) { const e = clearParent(P, pid, clears, dropTies); if (e) return { error: e }; }
  a.p = pid || '';
  if (tooDeep(P.acts)) return { error: DEEP };
  P.acts.splice(P.acts.indexOf(a), 1);
  const at = before ? P.acts.findIndex(x => x.id === before) : -1;
  P.acts.splice(at < 0 ? P.acts.length : at, 0, a);
  return { plan: P, clears };
}
// Drops row `id` into the leaf row `tid` and builds what is under it in one step. spec = {rows: [{id?, name, dur?, follow?: 'FS'|'SS'}], tieTo: {tieId: row index | -1}}:
// rows in order (the dragged row has its id, new ones do not); follow ties a row to the one above it; tieTo says which row takes each tie
// that `tid` had (default: ties in go to the first row, ties out leave from the last; -1 deletes the tie). Returns {plan, clears, id} or {error}.
function dropInto(plan, id, tid, spec, mkId) {
  const old = (plan.ties || []).filter(t => t.from === tid || t.to === tid);
  const mv = moveAct(plan, id, tid, null, true);
  if (mv.error) return mv;
  const P = mv.plan, clears = mv.clears, rows = spec.rows || [];
  if (!rows.some(r => r.id === id)) return { error: 'The dropped row must stay in the list.' };
  const made = [];
  for (const r of rows) {
    if (r.id) { made.push(P.acts.find(a => a.id === r.id)); continue; }
    const dur = String(r.dur ?? '').trim();
    if (dur && !/^[1-9]\d*$/.test(dur)) return { error: 'Duration is a whole number of working days, 1 or more.' };
    made.push({ id: mkId(), p: tid, name: String(r.name || '').trim() || 'New activity', kind: 'bar', ...(dur ? { dur } : {}) });
  }
  P.acts = P.acts.filter(a => !made.includes(a));
  P.acts.splice(P.acts.findIndex(a => a.id === tid) + 1, 0, ...made);
  const ids = made.map(a => a.id), tie = (from, to, type, lag, tid2) => {
    const bad = tieProblem(P, from, to, type);
    if (bad === 'These two are already tied.') return null;
    if (bad) return bad;
    P.ties.push({ id: tid2 || mkId(), from, to, type, lag }); return null;
  };
  for (let i = 1; i < rows.length; i++) if (rows[i].follow === 'FS' || rows[i].follow === 'SS') { const bad = tie(ids[i - 1], ids[i], rows[i].follow, 0); if (bad) return { error: bad }; }
  for (const t of old) {
    const other = t.to === tid ? t.from : t.to;
    if (ids.includes(other)) continue; // a tie between the dropped row and the target goes away
    const d = spec.tieTo && t.id in spec.tieTo ? spec.tieTo[t.id] : t.to === tid ? 0 : ids.length - 1;
    if (d < 0 || !ids[d]) continue;
    const bad = t.to === tid ? tie(t.from, ids[d], t.type, t.lag, t.id) : tie(ids[d], t.to, t.type, t.lag, t.id);
    if (bad) return { error: bad };
  }
  for (const a of made) if ((a.start || a.finish) && P.ties.some(t => t.to === a.id)) { delete a.start; delete a.finish; clears.push(`the typed dates of “${a.name}” (its ties set them now)`); }
  return { plan: P, clears, id };
}
// Removes a row, what is under it and their ties. left: the successors that now have neither a predecessor nor enough dates.
function removeAct(plan, id) {
  const P = { ...emptyPlan(), ...copy(plan) }, gone = new Set([id, ...planUnder(P, id)]);
  const names = P.acts.filter(a => gone.has(a.id)).map(actName), succ = new Set(P.ties.filter(t => gone.has(t.from) && !gone.has(t.to)).map(t => t.to));
  P.acts = P.acts.filter(a => !gone.has(a.id));
  P.ties = P.ties.filter(t => !gone.has(t.from) && !gone.has(t.to));
  const sc = planSchedule(P);
  return { plan: P, gone: names, left: P.acts.filter(a => succ.has(a.id) && !sc.dates[a.id]).map(actName) };
}
// Copy and paste of rows. clipActs takes a row, what is under it and the ties that lead into them; pasteActs puts a fresh copy
// (new ids, root named "... copy") beside `afterId` (after its rows), or after the original when afterId is empty. Ties from rows that are gone are dropped.
function clipActs(plan, id) {
  const P = plan || emptyPlan(), ids = new Set([id, ...planUnder(P, id)]);
  if (!P.acts.some(a => a.id === id)) return null;
  return { root: id, acts: copy(P.acts.filter(a => ids.has(a.id))), ties: copy(P.ties.filter(t => ids.has(t.to))) };
}
function pasteActs(plan, clip, afterId, mkId) {
  const P = { ...emptyPlan(), ...copy(plan || {}) }, map = new Map(clip.acts.map(a => [a.id, mkId()]));
  const at = P.acts.find(a => a.id === afterId) || P.acts.find(a => a.id === clip.root);
  const parent = at ? at.p : clip.acts.find(a => a.id === clip.root).p, keep = new Set(P.acts.map(a => a.id));
  const made = clip.acts.map(a => ({ ...copy(a), id: map.get(a.id), p: a.id === clip.root ? (parent && keep.has(parent) ? parent : '') : map.get(a.p) }));
  made[0].name += ' copy';
  let i = P.acts.length;
  if (at) { const gone = new Set([at.id, ...planUnder(P, at.id)]); i = Math.max(...P.acts.map((a, k) => (gone.has(a.id) ? k : -1))) + 1; }
  P.acts.splice(i, 0, ...made);
  const ties = clip.ties.filter(t => map.has(t.from) || keep.has(t.from)).map(t => ({ ...copy(t), id: mkId(), from: map.get(t.from) || t.from, to: map.get(t.to) }));
  P.ties.push(...ties);
  if (tooDeep(P.acts)) return { error: DEEP };
  return { plan: P, id: map.get(clip.root) };
}
// Holiday list typed as lines "YYYY-MM-DD name". Returns {holidays} or {error}.
function parseHolidays(text) {
  const out = new Map();
  for (const line of String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const [, date, name = ''] = /^(\S+)\s*(.*)$/.exec(line);
    if (!isDate(date)) return { error: `“${line}” does not start with a date like 2027-01-18.` };
    out.set(date, { date, name });
  }
  return { holidays: [...out.values()].sort((a, b) => (a.date < b.date ? -1 : 1)) };
}

// ---- Opportunities: a card holds schedule changes (ops) that are previewed on a copy, or applied when approved. ----
// ops: {op:'dur', act, dur} | {op:'tieAdd', tie} | {op:'tieEdit', tie: id, type, lag} | {op:'tieDel', tie: id}
//      | {op:'actAdd', act, ties: [tie]} | {op:'actDel', act: id}
const tieText = (P, t) => `${actName(P.acts.find(a => a.id === t.from))} → ${actName(P.acts.find(a => a.id === t.to))} ${t.type}${t.lag ? (t.lag > 0 ? '+' : '') + t.lag : ''}`;
function opText(plan, o) {
  const name = id => actName(plan.acts.find(a => a.id === id)), tie = id => (plan.ties || []).find(t => t.id === id);
  if (o.op === 'dur') return `${name(o.act)}: duration to ${o.dur} days`;
  if (o.op === 'tieAdd') return `Add tie ${tieText(plan, o.tie)}`;
  if (o.op === 'tieEdit') { const t = tie(o.tie); return t ? `Tie ${tieText(plan, t)} becomes ${o.type}${o.lag ? (o.lag > 0 ? '+' : '') + o.lag : ''}` : 'Change a tie that no longer exists'; }
  if (o.op === 'tieDel') { const t = tie(o.tie); return t ? `Remove tie ${tieText(plan, t)}` : 'Remove a tie that no longer exists'; }
  if (o.op === 'actAdd') return `Add ${o.act.kind === 'ms' ? 'milestone' : 'activity'} “${actName(o.act)}”${o.act.dur ? ` (${o.act.dur} days)` : ''}`;
  if (o.op === 'actDel') return `Remove “${name(o.act)}”`;
  return 'Unknown change';
}
// The cards applied, in order, to a copy of the plan. Returns {plan, changed: Set of activity ids, problems: [text]}.
function applyOpps(plan, opps) {
  let P = { ...emptyPlan(), ...copy(plan || {}) };
  const changed = new Set(), problems = [];
  const byId = id => P.acts.find(a => a.id === id);
  const freeDates = a => { if (a && (a.start || a.finish) && P.ties.some(t => t.to === a.id)) { delete a.start; delete a.finish; } };
  for (const o of opps) for (const c of o.changes || []) {
    const fail = why => problems.push(`${o.name || 'Opportunity'}: ${why}`);
    if (c.op === 'dur') {
      const a = byId(c.act);
      if (!a || a.kind === 'ms' || planParents(P).has(c.act)) { fail('the activity whose duration it changes is gone or has no duration of its own'); continue; }
      a.dur = String(c.dur); if (a.start && a.finish) delete a.finish; // a typed start and finish: the start stays
      changed.add(a.id);
    } else if (c.op === 'tieAdd') {
      const bad = tieProblem(P, c.tie.from, c.tie.to, c.tie.type);
      if (bad) { fail(bad); continue; }
      P.ties.push({ ...c.tie }); freeDates(byId(c.tie.to)); changed.add(c.tie.to);
    } else if (c.op === 'tieEdit' || c.op === 'tieDel') {
      const t = P.ties.find(x => x.id === c.tie);
      if (!t) { fail('the tie it changes is gone'); continue; }
      changed.add(t.to);
      if (c.op === 'tieDel') P.ties = P.ties.filter(x => x !== t); else { t.type = c.type; t.lag = c.lag || 0; }
    } else if (c.op === 'actAdd') {
      if (byId(c.act.id)) { fail('the activity it adds is already there'); continue; }
      if (c.act.p && !byId(c.act.p)) { fail('the row it adds under is gone'); continue; }
      if (c.act.p) { const e = clearParent(P, c.act.p, []); if (e) { fail(e); continue; } }
      P.acts.push({ ...c.act }); changed.add(c.act.id);
      for (const t of c.ties || []) { const bad = tieProblem(P, t.from, t.to, t.type); if (bad) fail(bad); else { P.ties.push({ ...t }); freeDates(byId(t.to)); changed.add(t.to); } }
    } else if (c.op === 'actDel') {
      if (!byId(c.act)) { fail('the activity it removes is already gone'); continue; }
      for (const t of P.ties) if (t.from === c.act) changed.add(t.to);
      const r = removeAct(P, c.act); P = r.plan;
      if (r.left.length) fail(`removing it leaves ${r.left.join(', ')} without logic or dates`);
    }
  }
  return { plan: P, changed, problems };
}
// What a card touches, for conflicts: items it changes, activities it relies on, activities it removes
function oppTouches(plan, o) {
  const items = new Set(), uses = new Set(), dels = new Set(), ties = plan.ties || [];
  const tie = t => { if (t) { uses.add(t.from); uses.add(t.to); } };
  for (const c of o.changes || []) {
    if (c.op === 'dur') { items.add('dur:' + c.act); uses.add(c.act); }
    if (c.op === 'tieAdd') { items.add('pair:' + c.tie.from + '>' + c.tie.to); tie(c.tie); }
    if (c.op === 'tieEdit' || c.op === 'tieDel') { items.add('tie:' + c.tie); const t = ties.find(x => x.id === c.tie); if (t) { items.add('pair:' + t.from + '>' + t.to); tie(t); } }
    if (c.op === 'actAdd') { items.add('act:' + c.act.id); if (c.act.p) uses.add(c.act.p); (c.ties || []).forEach(tie); }
    if (c.op === 'actDel') { items.add('act:' + c.act); for (const id of [c.act, ...planUnder(plan, c.act)]) dels.add(id); }
  }
  return { items, uses, dels };
}
// True when two cards change the same item, or one removes what the other relies on
function oppConflict(plan, a, b) {
  const x = oppTouches(plan, a), y = oppTouches(plan, b), meet = (s, t) => [...s].some(v => t.has(v));
  return meet(x.items, y.items) || meet(x.dels, y.uses) || meet(y.dels, x.uses) || meet(x.dels, y.dels);
}
// Working days gained (positive = earlier) on the project finish and on each milestone
function planGain(cal, base, after, plan) {
  const days = (was, now) => (was && now ? planDays(cal, now, was) : 0);
  const ms = (plan.acts || []).filter(a => a.kind === 'ms').map(a => ({ id: a.id, name: actName(a), was: base.dates[a.id]?.start, now: after.dates[a.id]?.start }))
    .map(m => ({ ...m, days: days(m.was, m.now) })).filter(m => m.days);
  return { finish: days(base.finish, after.finish), ms };
}
// Several cards at once, worked out together (savings are never added up)
function oppSet(plan, ids, base = planSchedule(plan)) {
  const on = (plan.opps || []).filter(o => ids.includes(o.id) && !isClosed(o) && !o.archivedRev);
  const r = applyOpps(plan, on), sc = planSchedule(r.plan), cal = planCalendar(plan.holidays);
  // a risk card counts as one risk itself; its mitigation spend is shown on the card, not as a cost of the set
  const risks = on.flatMap(o => (o.kind === 'risk' ? [o] : o.risks || []));
  return { ...r, sc, on, gain: planGain(cal, base, sc, r.plan), cost: on.reduce((n, o) => n + (o.cost || 0), 0), risk: riskTotals(risks) };
}
const riskRating = pct => (pct === undefined || pct === null || pct === '' ? '' : pct < 20 ? 'Low' : pct < 70 ? 'Medium' : 'High');
function riskTotals(risks = []) {
  const t = { count: risks.length, rating: '', low: 0, high: 0, wLow: 0, wHigh: 0 }, order = ['', 'Low', 'Medium', 'High'];
  for (const r of risks) {
    const lo = r.costLow ?? r.costHigh ?? 0, hi = r.costHigh ?? r.costLow ?? 0, p = (r.likelihoodPct || 0) / 100, g = riskRating(r.likelihoodPct);
    t.low += lo; t.high += hi; t.wLow += Math.round(lo * p); t.wHigh += Math.round(hi * p);
    if (order.indexOf(g) > order.indexOf(t.rating)) t.rating = g;
  }
  return t;
}
// Approving: the card's changes go into the working schedule, and what each item was before and after is kept so it can be undone.
function approveOpp(plan, id) {
  const o = plan.opps.find(x => x.id === id), base = planSchedule(plan);
  const r = applyOpps(plan, [o.realizeAs === 'residual' ? residualOf(o) : o]); // a risk may come true at its after-mitigation size
  const diffList = (a, b) => {
    const A = new Map(a.map((x, i) => [x.id, [x, i]])), B = new Map(b.map(x => [x.id, x])), out = [];
    for (const x of b) { const was = A.get(x.id); if (!was) out.push({ id: x.id, before: null, after: x }); else if (JSON.stringify(was[0]) !== JSON.stringify(x)) out.push({ id: x.id, before: was[0], after: x, at: was[1] }); }
    for (const [x, i] of A.values()) if (!B.has(x.id)) out.push({ id: x.id, before: x, after: null, at: i });
    return copy(out);
  };
  const applied = { acts: diffList(plan.acts, r.plan.acts), ties: diffList(plan.ties, r.plan.ties), gain: planGain(planCalendar(plan.holidays), base, planSchedule(r.plan), r.plan) };
  const P = r.plan;
  Object.assign(P.opps.find(x => x.id === id), { status: o.kind === 'risk' ? 'Realized' : 'Approved', applied });
  return { plan: P, problems: r.problems };
}
// Taking an approval back. edited: items changed again since the approval (their later edits are overwritten).
function revertOpp(plan, id, status) {
  const P = { ...emptyPlan(), ...copy(plan) }, o = P.opps.find(x => x.id === id), edited = [];
  for (const key of ['acts', 'ties']) for (const rec of o.applied?.[key] || []) {
    const i = P[key].findIndex(x => x.id === rec.id), now = i < 0 ? null : P[key][i];
    if (JSON.stringify(now) !== JSON.stringify(rec.after)) edited.push(key === 'acts' ? actName(now || rec.after || rec.before) : 'a tie');
    if (rec.before === null) { if (i >= 0) P[key].splice(i, 1); }
    else if (i >= 0) P[key][i] = rec.before; else P[key].splice(Math.min(rec.at ?? P[key].length, P[key].length), 0, rec.before);
  }
  const ids = new Set(P.acts.map(a => a.id)); // a later edit may still point at something just taken out
  P.ties = P.ties.filter(t => ids.has(t.from) && ids.has(t.to));
  for (const a of P.acts) if (a.p && !ids.has(a.p)) a.p = '';
  delete o.applied; o.status = status;
  return { plan: P, edited };
}
// When a decision is needed. {date, from: text, warn: text, flag: 'past'|'soon'|''}; soon = within 30 days.
function decideInfo(plan, o, sc, today) {
  const cal = planCalendar(plan.holidays), starts = id => sc.dates[id]?.start;
  const touched = [];
  for (const c of o.changes || []) {
    if (c.op === 'dur' || c.op === 'actDel') touched.push(c.act);
    if (c.op === 'tieAdd') touched.push(c.tie.to);
    if (c.op === 'tieEdit' || c.op === 'tieDel') touched.push((plan.ties || []).find(t => t.id === c.tie)?.to);
    if (c.op === 'actAdd') touched.push(...(c.ties || []).map(t => t.to));
  }
  // an approved card's changes are in the schedule already, so its activities are read from what it changed
  const first = [...new Set(touched)].filter(starts).sort((a, b) => (starts(a) < starts(b) ? -1 : 1))[0];
  let date = '', from = '', warn = '';
  if (o.decideSource === 'act') {
    const ref = o.decideRef && starts(o.decideRef) ? o.decideRef : first;
    if (o.decideRef && !starts(o.decideRef)) warn = 'The activity it was tied to is gone or has no dates.';
    if (ref) { date = cal.date(cal.at(starts(ref)) - (o.leadDays || 0)); from = `${o.leadDays || 0} working days before ${actName(plan.acts.find(a => a.id === ref))} starts`; }
  } else if (o.decideBy) {
    date = o.decideBy;
    from = o.decideSource === 'file' ? `from ${o.decideRef?.file || 'a schedule file'}: ${o.decideRef?.name || ''}` : 'fixed date';
    if (o.decideSource === 'file' && o.decideRef?.missing) warn = 'That activity is not in the last file loaded.';
    if (first && date > starts(first) && o.kind !== 'risk') warn = 'This date is later than the affected work starts.';
  }
  const open = !isClosed(o);
  const flag = !date || !open ? '' : date < today ? 'past' : date <= addDays(today, 30) ? 'soon' : '';
  return { date, from, warn, flag };
}
// What the Overview asks of the schedule cards. risks: open risk cards past or within 30 days of their expected date.
// actions: their unfinished mitigating actions that are overdue or due within 30 days. decisions: open opportunities to decide
// (date passed or within 30 days). undated: open cards with no date, so they cannot be flagged.
function ovCards(plan, today) {
  const P = { ...emptyPlan(), ...(plan || {}) }, out = { risks: [], actions: [], decisions: [], undated: 0 };
  const open = P.opps.filter(o => !o.archivedRev && !isClosed(o));
  if (!open.length) return out;
  const sc = planSchedule(P), limit = addDays(today, 30);
  for (const o of open) {
    const { date } = decideInfo(P, o, sc, today), risk = o.kind === 'risk';
    if (!date) out.undated++;
    else if (date <= limit) out[risk ? 'risks' : 'decisions'].push({ o, date });
    if (risk) for (const m of o.actions || []) if (!m.done && m.due && m.due <= limit) out.actions.push({ o, m, date: m.due });
  }
  for (const k of ['risks', 'actions', 'decisions']) out[k].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}
// Activities and dates from a P6 XER, P6 XML or Microsoft Project XML file (only names and dates are read). uid: task code / activity id / UID.
function parseScheduleFile(text) {
  const out = [], day = v => (isDate(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '');
  const unxml = v => v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  const tag = (block, name) => unxml(new RegExp(`<${name}>([^<]*)</${name}>`).exec(block)?.[1] || '');
  text = String(text).replace(/^\uFEFF/, '');
  if (text.startsWith('ERMHDR') || /^%T\t/m.test(text)) {
    let table = '', fields = [];
    for (const line of text.split(/\r?\n/)) {
      const cells = line.split('\t');
      if (cells[0] === '%T') table = cells[1];
      else if (cells[0] === '%F') fields = cells.slice(1);
      else if (cells[0] === '%R' && table === 'TASK') {
        const r = Object.fromEntries(fields.map((f, i) => [f, cells[i + 1] || '']));
        const date = day(r.task_type === 'TT_FinMile' ? r.act_end_date || r.early_end_date || r.target_end_date : r.act_start_date || r.early_start_date || r.target_start_date);
        if (date) out.push({ uid: r.task_code || r.task_id, name: r.task_name || r.task_code, date });
      }
    }
  } else if (/^\s*</.test(text)) {
    const project = /<Project[\s>]/.test(text) && /<Tasks>/.test(text);
    const blocks = text.match(project ? /<Task>[\s\S]*?<\/Task>/g : /<Activity>[\s\S]*?<\/Activity>/g) || [];
    for (let b of blocks) {
      b = b.replace(/<(Baseline|ExtendedAttribute|TimephasedData|PredecessorLink)>[\s\S]*?<\/\1>/g, '');
      const finishMs = /finish milestone/i.test(tag(b, 'Type'));
      const date = day(project ? tag(b, 'Start') : finishMs ? tag(b, 'FinishDate') || tag(b, 'PlannedFinishDate') : tag(b, 'ActualStartDate') || tag(b, 'StartDate') || tag(b, 'PlannedStartDate'));
      const uid = project ? tag(b, 'UID') : tag(b, 'Id'), name = tag(b, 'Name');
      if (date && uid && name) out.push({ uid, name, date });
    }
  } else return { error: 'This is not a P6 XER, P6 XML or Project XML file. A .mpp file has to be saved as XML in Project first.' };
  return out.length ? { activities: out } : { error: 'No activities with dates were found in this file.' };
}
// Re-reads a newer file: every card that took its date from a file gets the new one. Returns what moved and what went missing.
function reloadDecideDates(plan, file, activities) {
  const by = new Map(activities.map(a => [a.uid, a])), moved = [], missing = [];
  for (const o of plan.opps || []) {
    if (o.decideSource !== 'file' || !o.decideRef) continue;
    const a = by.get(o.decideRef.uid);
    if (!a) { o.decideRef.missing = true; missing.push(o.name); continue; }
    if (a.date !== o.decideBy) moved.push(`${o.name}: ${o.decideBy || 'no date'} → ${a.date}`);
    o.decideBy = a.date; o.decideRef = { uid: a.uid, name: a.name, file };
  }
  return { moved, missing };
}

// ---- Schedule baseline: its own control, built like the system baselines. plan.changes = pending; plan.baselines = history. ----
// Ties and cards are matched by id. `applied` is bookkeeping for taking an approval back, not a change of its own.
function planRecs(x) {
  const names = new Map((x.acts || []).map(a => [a.id, actName(a)])), out = [];
  for (const t of x.ties || []) { const { id, ...f } = t; out.push({ id, code: '', name: `Tie ${names.get(t.from) ?? '?'} → ${names.get(t.to) ?? '?'}`, f }); }
  for (const o of x.opps || []) { const { id, applied, ...f } = o; out.push({ id, code: '', name: `${o.kind === 'risk' ? 'Risk' : 'Opportunity'} ${o.name || ''}`.trim(), f }); }
  for (const h of x.holidays || []) out.push({ id: 'hol-' + h.date, code: '', name: `Holiday ${h.date}`, f: { name: h.name || '' } });
  return out;
}
function planPending(plan, now = '') {
  const last = plan?.baselines?.at(-1);
  if (!last) return [];
  const out = changesOf(last.acts, plan.acts || []), put = (r, kind, field, old, nw) => out.push({ item: r.id, code: r.code, name: r.name, kind, field, old, new: nw });
  const A = new Map(planRecs(last).map(r => [r.id, r]));
  for (const r of planRecs(plan)) {
    const o = A.get(r.id);
    if (!o) { put(r, 'added', null, null, null); continue; }
    A.delete(r.id);
    for (const k of new Set([...Object.keys(o.f), ...Object.keys(r.f)])) if (blankV(o.f[k]) !== blankV(r.f[k])) put(r, 'changed', k, blankV(o.f[k]), blankV(r.f[k]));
  }
  for (const r of A.values()) put(r, 'removed', null, null, null);
  return keepAt(out, plan.changes || [], now);
}
// Level 1 milestones in date order: date, working days since the one before (the first: since the schedule starts), and how far
// each has moved since the previous baseline (positive = later)
function majorMilestones(plan, sc, previous) {
  const cal = planCalendar(plan.holidays);
  const list = planRows(plan).filter(r => r.a.kind === 'ms' && levelOf(r.a, r.depth) === 1 && sc.dates[r.a.id])
    .map(r => ({ id: r.a.id, name: actName(r.a), date: sc.dates[r.a.id].start })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return list.map((m, i) => {
    const dur = planDays(cal, i ? list[i - 1].date : sc.start, m.date), was = previous?.milestones?.find(x => x.id === m.id);
    return { ...m, dur, ...(was ? { dateChange: planDays(cal, was.date, m.date), durChange: dur - was.dur } : {}) };
  });
}
// Saves a numbered baseline. Decided cards move to History (archivedRev); undecided ones stay.
function approveBaseline(plan, note, now, today) {
  const P = { ...emptyPlan(), ...copy(plan) }, rev = P.baselines.length + 1, sc = planSchedule(P), previous = P.baselines.at(-1);
  const onScreen = P.opps.filter(o => !o.archivedRev);
  const decisions = onScreen.map(o => {
    const decided = isClosed(o), d = decideInfo(P, o, sc, today);
    return { oppId: o.id, name: o.name, ...(o.kind ? { kind: o.kind } : {}), status: o.status, ...(o.decidedOn ? { decidedOn: o.decidedOn } : {}), ...(o.decidedBy ? { decidedBy: o.decidedBy } : {}),
      ...(!decided && d.date ? { decideBy: d.date, passed: d.date < today } : {}) };
  });
  for (const o of onScreen) if (isClosed(o)) o.archivedRev = rev;
  if (P.sets) P.sets = Object.fromEntries(Object.entries(P.sets).map(([k, l]) => [k, l.filter(id => !P.opps.find(o => o.id === id)?.archivedRev)]));
  const changes = planPending(P, now); // after archiving, so that moving a card to History is part of this baseline, not a new change
  P.baselines.push({ rev, date: now, note: note || '', ...copy({ acts: P.acts, ties: P.ties, holidays: P.holidays, opps: P.opps }), changes, decisions, milestones: majorMilestones(P, sc, previous) });
  P.changes = [];
  return P;
}
// Back to the last baseline: activities, ties, holidays, and the cards with their decisions
function rejectPlan(plan) {
  const last = plan.baselines.at(-1), P = { ...copy(plan), ...copy({ acts: last.acts, ties: last.ties, holidays: last.holidays || [], opps: last.opps }), changes: [] };
  if (P.sets) P.sets = Object.fromEntries(Object.entries(P.sets).map(([k, l]) => [k, l.filter(id => P.opps.some(o => o.id === id && !o.archivedRev))]));
  return P;
}

// ---- Guide side bar: the steps for building a project from scratch. Each step ticks itself from the data. ----
const guidePlural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
function guideSteps(S) {
  const P = S.plan || {}, acts = P.acts || [], systems = S.systems || [];
  const byId = new Map(acts.map(a => [a.id, a])), kids = new Map(), roots = [], depth = new Map();
  for (const a of acts) if (a.p && byId.has(a.p)) (kids.get(a.p) || kids.set(a.p, []).get(a.p)).push(a); else roots.push(a);
  const walk = (a, d) => { if (depth.has(a.id)) return; depth.set(a.id, d); for (const k of kids.get(a.id) || []) walk(k, d + 1); };
  for (const r of roots) walk(r, 1);
  // Real schedules are organized by system: one top bar with bars under it is the plant; its bars are the systems, anything below them is WBS
  const plant = roots.length === 1 && (kids.get(roots[0].id) || []).some(k => k.kind !== 'ms');
  const sysRows = (plant ? kids.get(roots[0].id) : roots).filter(a => a.kind !== 'ms');
  const wbsRows = [], under = a => { for (const k of kids.get(a.id) || []) if (k.kind !== 'ms') { wbsRows.push(k); under(k); } };
  sysRows.forEach(under);
  const sysIds = new Set(systems.map(s => s.id)), nodeIds = new Set(systems.flatMap(s => s.nodes.map(n => n.id)));
  const unlinked = sysRows.filter(a => !sysIds.has(a.systemId)).length + wbsRows.filter(a => !nodeIds.has(a.nodeId)).length;
  const flagged = acts.length ? Object.keys(planSchedule(P).issues) : [];
  const ms = S.milestones || [], msIds = new Set(ms.map(m => m.id)), norm = t => String(t || '').trim().toLowerCase(), msNames = new Set(ms.map(m => norm(m.name)));
  const keyMs = acts.filter(a => a.kind === 'ms' && levelOf(a, depth.get(a.id) || 1) === 1);
  const offList = keyMs.filter(a => !msIds.has(a.milestoneId) && !msNames.has(norm(a.name)));
  const without = f => systems.filter(s => !f(s));
  const noDeliv = without(s => s.nodes.some(n => n.t === 'd')), noContract = without(s => s.contracts?.length), noIf = without(s => s.handoffs?.length), noBase = without(s => s.baselines?.length);
  const deliv = systems.flatMap(s => s.nodes.filter(n => n.t === 'd').map(n => ({ s, n })));
  const noMgr = deliv.filter(x => !x.n.manager), noDate = deliv.filter(x => !x.n.dur && !x.n.plannedFinish);
  const lacking = list => (list.length ? `${guidePlural(list.length, 'system')} with none` : '');
  const step = (id, phase, title, done, note, tab, sys) => ({ id, phase, title, done: !!done, note: done ? '' : note, tab, ...(sys ? { sys } : {}) });
  return [
    step('calendar', 'Schedule', 'Project calendar', P.holidays?.length, 'No holidays entered yet', 'sch'),
    step('schedule', 'Schedule', 'Level 1 and 2 schedule', acts.length, 'No activities yet', 'sch'),
    step('logic', 'Schedule', 'Schedule logic', acts.length && !flagged.length, flagged.length ? `${guidePlural(flagged.length, 'row')} flagged` : 'Needs a schedule', 'sch'),
    step('milestones', 'Schedule', 'Milestones', keyMs.length && !offList.length, offList.length ? `${offList.length} not on the Milestones list` : 'No Level 1 milestones in the schedule', 'ms'),
    step('systems', 'Scope', 'Systems and WBS', sysRows.length && !unlinked, sysRows.length ? `${guidePlural(unlinked, 'schedule row')} not linked` : 'No system rows in the schedule', 'wbs'),
    step('deliverables', 'Scope', 'Deliverables', systems.length && !noDeliv.length, lacking(noDeliv), 'del', noDeliv[0]?.id),
    step('people', 'Scope', 'People', systems.some(s => s.people?.length), 'The resource list is empty', 'rs'),
    step('owners', 'Scope', 'Owners and dates', deliv.length && !noMgr.length && !noDate.length,
      deliv.length ? [noMgr.length ? `${noMgr.length} with no manager` : '', noDate.length ? `${noDate.length} with no duration or finish` : ''].filter(Boolean).join(', ') : 'Needs deliverables', 'del', (noMgr[0] || noDate[0])?.s.id),
    step('contracts', 'Contracts and control', 'Contracts', systems.length && !noContract.length, lacking(noContract), 'ct', noContract[0]?.id),
    step('interfaces', 'Contracts and control', 'Interfaces', systems.length && !noIf.length, lacking(noIf), 'if', noIf[0]?.id),
    step('risks', 'Contracts and control', 'Risks and opportunities', P.opps?.length, 'No cards yet', 'sch'),
    step('baselines', 'Contracts and control', 'Baselines', P.baselines?.length && !noBase.length,
      [P.baselines?.length ? '' : 'Schedule not baselined', noBase.length ? `${guidePlural(noBase.length, 'system')} not baselined` : ''].filter(Boolean).join(', '), P.baselines?.length ? 'base' : 'sch', noBase[0]?.id),
  ];
}
// Guide, daily list: everything due today or earlier that is not finished, in fixed groups. Items carry the ids a quick update needs.
function dailyItems(S, today) {
  const due = d => !!d && d <= today, systems = S.systems || [], cards = ovCards(S.plan, today);
  const g = { deliv: [], actions: [], cards: [], citems: [], reports: [], handoffs: [] };
  for (const s of systems) {
    const byId = Object.fromEntries(s.nodes.map(n => [n.id, n]));
    for (const n of s.nodes) if (n.t === 'd' && due(n.plannedFinish) && n.status !== 'Complete') g.deliv.push({ id: n.id, sys: s.id, name: n.name, who: personName(s, n.manager), where: s.name, date: n.plannedFinish });
    for (const c of s.contracts || []) {
      if (c.status === 'Closed') continue;
      const where = c.name || c.number || c.vendor || 'Contract';
      for (const it of c.items || []) if (due(it.due) && !it.done) g.citems.push({ id: it.id, sub: c.id, sys: s.id, name: it.name || 'Contract deliverable', who: personName(s, c.pm), where, date: it.due });
      const next = c.status === 'On hold' ? '' : nextReport(c);
      if (due(next)) g.reports.push({ id: c.id, sys: s.id, name: `${where}: ${c.freq.toLowerCase()} report`, who: personName(s, c.pm), where: s.name, date: next });
    }
    for (const h of s.handoffs || []) if (h.status !== 'Complete' && due(h.need)) g.handoffs.push({ id: h.id, sys: s.id, name: h.name || 'Interface', who: personName(s, h.toPerson), where: s.name, date: h.need, planned: handoffPlanned(h, byId) });
  }
  for (const x of cards.actions) if (due(x.date)) g.actions.push({ id: x.m.id, sub: x.o.id, name: x.m.desc || 'Action', who: x.m.owner || '', where: x.o.name, date: x.date });
  for (const x of [...cards.risks, ...cards.decisions]) if (due(x.date)) g.cards.push({ id: x.o.id, name: x.o.name, who: x.o.owner || '', where: x.o.kind === 'risk' ? 'Risk: expected date' : 'Opportunity: decide by', date: x.date });
  const titles = { deliv: 'Deliverables due', actions: 'Mitigating actions due', cards: 'Risk and decision dates', citems: 'Contract deliverables due', reports: 'Contract reports due', handoffs: 'Interfaces due' };
  return Object.entries(titles).map(([id, title]) => ({ id, title, items: g[id].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) }));
}
// The period a check belongs to: the day, the week's Monday or the first of the month
const periodKey = (mode, today) => (mode === 'monthly' ? today.slice(0, 8) + '01' : mode === 'weekly' ? addDays(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7)) : today);
const byDate = (a, b) => ((a.date || '') < (b.date || '') ? -1 : (a.date || '') > (b.date || '') ? 1 : 0);
const grouped = (titles, g) => Object.entries(titles).map(([id, title]) => ({ id, title, items: g[id].sort(byDate) }));
// The status date is the date progress has been recorded up to. It is set by the person (never just the day they are looking);
// unset, or somehow in the future, it is today.
const statusDateOf = (S, today) => (S.guide?.statusDate && S.guide.statusDate < today ? S.guide.statusDate : today);
// Unfinished deliverables whose planned finish has passed the status date, or whose planned start has with no actual start.
function behindItems(S, date) {
  const out = [];
  for (const s of S.systems || []) for (const n of s.nodes) {
    if (n.t !== 'd' || n.status === 'Complete') continue;
    const st = statusOf(n), finish = !!n.plannedFinish && n.plannedFinish < date, start = !!n.plannedStart && n.plannedStart < date && !n.actualStart && st !== 'In progress';
    if (finish || start) out.push({ kind: st === 'Not started' ? 'start' : st === 'In progress' ? 'deliv' : 'hold', id: n.id, sys: s.id, name: n.name, who: personName(s, n.manager), where: s.name,
      date: finish ? n.plannedFinish : n.plannedStart, note: finish ? 'Should have finished' : 'Should have started' });
  }
  return out.sort(byDate);
}
// The dates and scope that moved and so need a reason in the status report: Level 1 milestones against the schedule baseline,
// late milestones against their target, and deliverables added, removed or re-dated against each system's baseline.
function keyChanges(S) {
  const out = [], P = { ...emptyPlan(), ...(S.plan || {}) }, prev = P.baselines.at(-1);
  if (prev && P.acts.length) for (const m of majorMilestones(P, planSchedule(P), prev)) if (m.dateChange) out.push({ key: 'pm:' + m.id, name: m.name, where: 'Level 1 milestone', what: `${prev.milestones.find(x => x.id === m.id).date} → ${m.date}` });
  for (const m of S.milestones || []) { const f = msForecast(S, m); if (f.late) out.push({ key: 'ms:' + m.id, name: m.name, where: 'Milestone', what: `Forecast ${f.forecast}, target ${m.target}` }); }
  for (const s of S.systems || []) {
    const last = s.baselines?.at(-1);
    if (!last) continue;
    const was = new Map(last.nodes.filter(n => n.t === 'd').map(n => [n.id, n])), add = (n, what) => out.push({ key: 'd:' + n.id, name: n.name, where: s.name, what });
    for (const n of s.nodes) {
      if (n.t !== 'd') continue;
      const o = was.get(n.id); was.delete(n.id);
      if (!o) add(n, 'Added to scope');
      else if ((o.plannedFinish || '') !== (n.plannedFinish || '')) add(n, `Planned finish ${o.plannedFinish || 'none'} → ${n.plannedFinish || 'none'}`);
    }
    for (const o of was.values()) add(o, 'Removed from scope');
  }
  return out;
}
// A system's critical path (float 0) and near-critical work (1 to 5 working days of float), unfinished only, against its last baseline.
// null when the system has no logic links.
function criticalSummary(s) {
  if (!s.cp?.links?.length) return null;
  const sc = schedule(s), last = s.baselines?.at(-1), was = last?.cp?.links?.length ? schedule({ nodes: last.nodes, cp: last.cp }) : null;
  const open = s.nodes.filter(n => n.t === 'd' && n.status !== 'Complete' && sc.ef[n.id]);
  const list = (lo, hi) => open.filter(n => sc.fl[n.id] >= lo && sc.fl[n.id] <= hi).map(n => ({ n, finish: sc.ef[n.id], float: sc.fl[n.id], isNew: !!was && !was.crit.has(n.id) && sc.fl[n.id] === 0 }))
    .sort((a, b) => (a.finish < b.finish ? -1 : a.finish > b.finish ? 1 : 0));
  return { end: sc.end, baseEnd: was?.end || '', crit: list(0, 0), near: list(1, 5), left: was ? [...was.crit].filter(id => !sc.crit.has(id)).map(id => s.nodes.find(n => n.id === id)).filter(n => n && n.status !== 'Complete') : [] };
}
// Guide, weekly list: open deliverables in play and not updated this week, interfaces in the next 14 days (or forecast late), and every open card.
function weeklyItems(S, today) {
  const soon = addDays(today, 14), now = Date.parse(today + 'T12:00:00'), g = { behind: behindItems(S, statusDateOf(S, today)), status: [], handoffs: [], actions: [], cards: [] };
  const behind = new Set(g.behind.map(i => i.id));
  for (const s of S.systems || []) {
    const byId = Object.fromEntries(s.nodes.map(n => [n.id, n]));
    for (const n of s.nodes) {
      if (n.t !== 'd' || n.status === 'Complete' || behind.has(n.id) || !notThisWeek(n.updated, now)) continue;
      if (!(n.status === 'In progress' || (n.plannedStart && n.plannedStart <= addDays(today, 7)) || (n.plannedFinish && n.plannedFinish <= soon))) continue;
      const st = statusOf(n);
      g.status.push({ kind: st === 'Not started' ? 'start' : st === 'In progress' ? 'deliv' : 'hold', id: n.id, sys: s.id, name: n.name, who: personName(s, n.manager), where: s.name, date: n.plannedFinish || '', note: st });
    }
    for (const h of s.handoffs || []) {
      if (h.status === 'Complete') continue;
      const planned = handoffPlanned(h, byId), late = !!(h.need && planned > h.need);
      if (late || (h.need && h.need <= soon)) g.handoffs.push({ id: h.id, sys: s.id, name: h.name || 'Interface', who: personName(s, h.toPerson), where: s.name, date: h.need || '', note: late ? `Forecast ${planned}, after need date` : '' });
    }
  }
  const P = { ...emptyPlan(), ...(S.plan || {}) }, open = P.opps.filter(o => !o.archivedRev && !isClosed(o)), sc = open.length ? planSchedule(P) : null;
  for (const o of open) {
    const risk = o.kind === 'risk', { date } = decideInfo(P, o, sc, today);
    g.cards.push({ id: o.id, name: o.name, who: o.owner || '', where: risk ? 'Risk' : 'Opportunity', date: date || '', note: `${o.status}${date ? '' : ', no date'}` });
    if (risk) for (const m of o.actions || []) if (!m.done && m.due && m.due <= soon) g.actions.push({ id: m.id, sub: o.id, name: m.desc || 'Action', who: m.owner || '', where: o.name, date: m.due });
  }
  return grouped({ behind: 'Behind the status date', status: 'Deliverable status to update', handoffs: 'Interfaces: next 14 days', actions: 'Actions: next 14 days', cards: 'Review risks and opportunities' }, g);
}
// Guide, monthly list: contract reports due by month end, milestones late or due within 30 days, and changes waiting for a baseline.
function monthlyItems(S, today) {
  const g = { reports: [], miles: [], bases: [] };
  const t = new Date(today + 'T00:00:00Z'), end = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  for (const s of S.systems || []) {
    for (const c of s.contracts || []) {
      if (c.status === 'Closed' || c.status === 'On hold') continue;
      const next = nextReport(c);
      if (next && next <= end) g.reports.push({ id: c.id, sys: s.id, name: `${c.name || c.number || c.vendor || 'Contract'}: ${c.freq.toLowerCase()} report`, who: personName(s, c.pm), where: s.name, date: next });
    }
    const pending = s.baselines.length ? pendingOf(s).length : 0;
    if (s.nodes.length && (pending || !s.baselines.length)) g.bases.push({ kind: 'base', id: s.id, sys: s.id, name: s.name, who: '', where: 'System baseline', note: s.baselines.length ? guidePlural(pending, 'change') : 'No baseline yet' });
  }
  for (const m of S.milestones || []) {
    const f = msForecast(S, m);
    const done = (S.systems || []).every(s => s.nodes.every(n => n.t !== 'd' || n.ms !== m.id || n.status === 'Complete')) && !!f.forecast;
    if (!done && (f.late || (m.target && m.target <= addDays(today, 30)))) g.miles.push({ kind: 'ms', id: m.id, name: m.name, who: '', where: 'Milestone', date: m.target || '', note: f.late ? `Forecast ${f.forecast}, ${f.days} days after target` : `Target ${m.target}` });
  }
  const P = { ...emptyPlan(), ...(S.plan || {}) };
  if (P.acts.length) {
    const pending = P.baselines.length ? planPending(P).length : 0;
    if (pending || !P.baselines.length) g.bases.push({ kind: 'pbase', id: 'plan', name: 'Level 1 and 2 schedule', who: '', where: 'Schedule baseline', note: P.baselines.length ? guidePlural(pending, 'change') : 'No baseline yet' });
  }
  return grouped({ reports: 'Contract reports this month', miles: 'Milestones late or due in 30 days', bases: 'Changes since baseline' }, g);
}
const checkItems = (mode, S, today) => ({ daily: dailyItems, weekly: weeklyItems, monthly: monthlyItems }[mode])(S, today);
if (typeof module !== 'undefined') module.exports = { dateLocked, applyDateEdit, duplicateNode, searchItems, MIGRATIONS, MAX_CHAIN, chainLen, chainProblem, linkProblem, statusDateOf, behindItems, keyChanges, criticalSummary, periodKey, weeklyItems, monthlyItems, checkItems, dailyItems, guideSteps, info, dfs, collapseIds, ok, why, diff, changesOf, pendingOf, validate, toCsv, stampChanged, keepChanges, FILE_SCHEMA, readFile, writeFile, exportText, countsOf, lastChangeAt, extraChanges, extrasOf, pruneLinks, FREQS, CONTRACT_STATUSES, nextReport, contractAfterWbs, ovContractUpcoming, localDay, addDays, isOverdue, STATUS_BUCKETS, statusOf, weekStart, notThisWeek, deliverableDefaults, ovItems, ovCounts, ovStale, ovUpcoming, dueLv, daysSince, ageLv, ovAlerts, PERSON_KEYS, SIGN_KEYS, DEFAULT_ORGS, personName, roleClash, personItems, reassign, namesToPeople, checkPeople, handoffPlanned, linksDone, handoffLv, handoffRows, handoffsToAsk, isWork, addWork, workBetween, durOf, schedule, applySchedule, stampActuals, finishOf, msForecast, planCalendar, planSchedule, planDays, criticalTo, tieProblem, overConstraint, planParents, TIE_TYPES, emptyPlan, checkPlan, OPP_STATUSES, RISK_STATUSES, isApplied, isClosed, residualOf, asResidual, RISK_IMPACTS, levelOf, planRows, planUnder, editAct, moveAct, removeAct, clipActs, pasteActs, dropInto, parseHolidays, opText, applyOpps, oppConflict, planGain, oppSet, riskRating, riskTotals, approveOpp, revertOpp, decideInfo, ovCards, parseScheduleFile, reloadDecideDates, planPending, majorMilestones, approveBaseline, rejectPlan , flowOf, personTasks, compareRevs, msBySystem, changeType, CHANGE_TYPES, itemHistory, restoreFrom};
