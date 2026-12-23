// MCP tool layer for PM-Central Lite (phase 1: plain functions, no transport, no dependency).
// Each tool: {name, description, inputSchema (JSON schema object), run(args, ctx)}. callTool() wraps run() into {ok, result} | {ok:false, error}.
// Reads and writes use store.js only (no raw SQL). Every write uses the same guard as `cli.js set`: read the state and its
// fingerprint, then store.saveIf writes only if the stored data still has that fingerprint. A stale write is retried once
// with fresh state; if it is stale again, the call is refused and nothing is written. Writes run validate() (logic.js) and
// the same stamps the app uses (Last updated, pending change log).
// Data: the dev copy by default, never live. PMCL_DATA=<folder> points it elsewhere (as for cli.js); ctx.file overrides both.
const path = require('path'), crypto = require('crypto');
const L = require('./logic.js'), store = require('./store.js');

const DEV_FILE = path.join(store.dataFolder('pm-central-lite-dev'), 'pmcl.db');
const LIVE_FILE = path.join(store.dataFolder('pm-central-lite'), 'pmcl.db');
const defaultFile = () => (process.env.PMCL_DATA ? path.join(process.env.PMCL_DATA, 'pmcl.db') : DEV_FILE);

class ToolError extends Error {}
const fail = msg => { throw new ToolError(msg); };
const FIELD_KEYS_SKIP = new Set(['id', 'p', 't', 'name', 'note', 'ms']);
const ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789';

// ---- data access (store.js only) ----
function openDb(ctx) {
  const file = ctx.file || defaultFile();
  // Live data is refused unless the MCP is started with PMCL_MCP_ALLOW_LIVE=1 (set that only after ship).
  if (store.isInside(file, path.dirname(LIVE_FILE)) && !process.env.PMCL_MCP_ALLOW_LIVE) fail('This is the live database. The MCP refuses it unless PMCL_MCP_ALLOW_LIVE=1 is set.');
  try { return { file, db: store.open(file, { allowMigrate: false }) }; } // an older db is not migrated from here (use cli.js in the dev folder)
  catch (e) { fail(e.message); }
}
function readState(ctx) {
  const { db } = openDb(ctx);
  try { return store.load(db) ?? { systems: [] }; } finally { db.close(); }
}
// The write guard. mutate(S, now) changes the fresh state S and returns a result; it may throw ToolError to refuse.
function write(ctx, mutate) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { file, db } = openDb(ctx);
    try {
      const cur = store.load(db);
      const base = store.fingerprint(cur); // what cli.js get would have printed as _base
      if (ctx.beforeCommit) ctx.beforeCommit(attempt, db); // test hook: lets a test change the data between read and write
      let result;
      try {
        const saved = store.commitGuarded(db, file, base, (S, now) => {
          if (!S) fail('The database has no data yet.');
          result = mutate(S, now);
          return S;
        }, 'mcp');
        if (saved) return result;
      } catch (e) {
        if (e instanceof store.GuardError) fail('Refused, nothing written:\n' + e.problems.join('\n'));
        throw e;
      }
    } finally { db.close(); }
  }
  fail('The data changed while this write was running, so nothing was written. Run the call again.');
}

// ---- helpers ----
const text = (v, label) => { if (typeof v !== 'string' || !v.trim()) fail(`${label} is required (text).`); return v.trim(); };
function sysOf(S, ref) {
  const list = S.systems ?? [];
  const byId = list.filter(s => s.id === ref), hit = byId.length ? byId : list.filter(s => s.name === ref);
  if (hit.length === 1) return hit[0];
  if (!hit.length) fail(`No system with id or name "${ref}".`);
  fail(`More than one system is named "${ref}". Use its id.`);
}
const nodeOf = (sys, id) => sys.nodes.find(n => n.id === id) ?? fail(`No node ${id} in "${sys.name}".`);
function newId(S) {
  const used = new Set();
  for (const s of S.systems) for (const n of [...s.nodes, ...(s.baselines ?? []).flatMap(b => b.nodes)]) used.add(n.id);
  for (;;) {
    const id = [...crypto.randomBytes(7)].map(x => ALNUM[x % ALNUM.length]).join('');
    if (!used.has(id)) return id;
  }
}
const shapeTree = sys => {
  const I = L.info(sys.nodes);
  const build = pid => (I.kids[pid] || []).map(n => {
    const o = { id: n.id, code: I.code[n.id], level: I.lvl[n.id], type: n.t === 'd' ? 'deliverable' : 'WBS', name: n.name };
    for (const k of Object.keys(n)) if (!FIELD_KEYS_SKIP.has(k) && n[k] !== undefined && n[k] !== null && n[k] !== '') o[k] = n[k];
    if (n.note) o.note = n.note;
    if (n.ms) o.ms = n.ms;
    o.children = build(n.id);
    return o;
  });
  return build('');
};
const SYS_SCHEMA = { type: 'string', description: 'System id, or its exact name if unique.' };
const NODE_ID = { type: 'string', description: 'Node id (7 characters).' };
const PARENT = { type: 'string', description: "Parent node id, or '' for the system root." };

// ---- tools ----
const tools = [
  {
    name: 'list_systems',
    description: 'List the systems with id, name and counts (WBS elements, deliverables, baselines, pending changes).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: (args, ctx) => readState(ctx).systems.map(s => ({
      id: s.id, name: s.name,
      wbsElements: s.nodes.filter(n => n.t === 'w').length,
      deliverables: s.nodes.filter(n => n.t === 'd').length,
      baselines: (s.baselines ?? []).length,
      pendingChanges: (s.changes ?? []).length,
    })),
  },
  {
    name: 'get_system',
    description: 'One system: its WBS tree (ids, codes, names, levels) with deliverables and their fields (milestone, owners, dates, status).',
    inputSchema: { type: 'object', properties: { system: SYS_SCHEMA }, required: ['system'], additionalProperties: false },
    run: (args, ctx) => { const s = sysOf(readState(ctx), text(args.system, 'system')); return { id: s.id, name: s.name, tree: shapeTree(s) }; },
  },
  {
    name: 'add_element',
    description: 'Add a WBS element or a deliverable under a parent (appended as the last child). WBS max 6 levels; deliverables have no children.',
    inputSchema: {
      type: 'object',
      properties: {
        system: SYS_SCHEMA, parent: PARENT,
        type: { type: 'string', enum: ['WBS', 'deliverable'] },
        name: { type: 'string' },
        note: { type: 'string' },
        ms: { type: 'string', description: 'Milestone id (deliverables only).' },
      },
      required: ['system', 'parent', 'type', 'name'], additionalProperties: false,
    },
    run: (args, ctx) => {
      const t = args.type === 'WBS' ? 'w' : args.type === 'deliverable' ? 'd' : fail('type must be "WBS" or "deliverable".');
      const name = text(args.name, 'name'), parent = args.parent;
      if (typeof parent !== 'string') fail("parent must be a node id, or '' for the root.");
      if (args.note !== undefined && typeof args.note !== 'string') fail('note must be text.');
      if (args.ms && t !== 'd') fail('Only a deliverable can have a milestone.');
      return write(ctx, S => {
        const s = sysOf(S, text(args.system, 'system'));
        if (parent !== '' && !s.nodes.some(n => n.id === parent)) fail(`No node ${parent} in "${s.name}" (use '' for the root).`);
        const n = { id: newId(S), p: parent, t, name, ...(t === 'd' ? { status: 'Not started' } : {}) }; // every deliverable has a status
        if (args.note) n.note = args.note;
        if (args.ms) n.ms = args.ms;
        const why = L.why(s.nodes, n, parent);
        if (why) fail(why);
        s.nodes.push(n);
        return { id: n.id, code: L.info(s.nodes).code[n.id], type: args.type, system: s.name };
      });
    },
  },
  {
    name: 'rename',
    description: 'Rename a WBS element or deliverable.',
    inputSchema: { type: 'object', properties: { system: SYS_SCHEMA, id: NODE_ID, name: { type: 'string' } }, required: ['system', 'id', 'name'], additionalProperties: false },
    run: (args, ctx) => {
      const name = text(args.name, 'name');
      return write(ctx, S => {
        const s = sysOf(S, text(args.system, 'system')), n = nodeOf(s, args.id);
        n.name = name;
        return { id: n.id, name, system: s.name };
      });
    },
  },
  {
    name: 'move',
    description: "Re-parent or reorder a node. parent = new parent id ('' for root). before = optional sibling id under that parent to insert before (omit to append). Cycles and levels are refused.",
    inputSchema: {
      type: 'object',
      properties: { system: SYS_SCHEMA, id: NODE_ID, parent: PARENT, before: { type: 'string', description: 'Sibling id under the new parent.' } },
      required: ['system', 'id', 'parent'], additionalProperties: false,
    },
    run: (args, ctx) => {
      const parent = args.parent;
      if (typeof parent !== 'string') fail("parent must be a node id, or '' for the root.");
      return write(ctx, S => {
        const s = sysOf(S, text(args.system, 'system')), n = nodeOf(s, args.id);
        if (parent !== '' && !s.nodes.some(x => x.id === parent)) fail(`No node ${parent} in "${s.name}" (use '' for the root).`);
        const b = args.before ? s.nodes.find(x => x.id === args.before) : null;
        if (args.before && (!b || b.p !== parent || b.id === n.id)) fail(`before must be a sibling under the new parent (${args.before}).`);
        const why = L.why(s.nodes, n, parent);
        if (why) fail(why);
        s.nodes.splice(s.nodes.indexOf(n), 1);
        n.p = parent;
        s.nodes.splice(b ? s.nodes.indexOf(b) : s.nodes.length, 0, n);
        return { id: n.id, code: L.info(s.nodes).code[n.id], system: s.name };
      });
    },
  },
  {
    name: 'snap_baseline',
    description: 'Approve the current state of a system as a new baseline. Records the pending changes as that baseline\'s changes and clears the pending list, as the app does.',
    inputSchema: { type: 'object', properties: { system: SYS_SCHEMA, note: { type: 'string' } }, required: ['system'], additionalProperties: false },
    run: (args, ctx) => {
      const note = typeof args.note === 'string' ? args.note.trim() : '';
      return write(ctx, (S, now) => {
        const s = sysOf(S, text(args.system, 'system'));
        s.changes = L.pendingOf(s, now);
        s.baselines ??= [];
        const approved = s.changes;
        s.baselines.push({ rev: s.baselines.length + 1, date: now, note, nodes: structuredClone(s.nodes), changes: approved, ...L.extrasOf(s) });
        s.changes = [];
        return { system: s.name, rev: s.baselines.length, changes: approved.length };
      });
    },
  },
];
// NO delete tool: deletes need the user's explicit confirmation and are not offered here.

// Runs a tool by name. Returns {ok:true, result} or {ok:false, error}. Never throws.
function callTool(name, args = {}, ctx = {}) {
  const t = tools.find(x => x.name === name);
  if (!t) return { ok: false, error: `Unknown tool ${name}.` };
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return { ok: false, error: 'Arguments must be an object.' };
  const missing = (t.inputSchema.required || []).filter(k => args[k] === undefined);
  if (missing.length) return { ok: false, error: `Missing argument(s) for ${name}: ${missing.join(', ')}.` };
  try { return { ok: true, result: t.run(args, ctx) }; }
  catch (e) { return { ok: false, error: e instanceof ToolError ? e.message : `Unexpected error: ${e.message}` }; }
}

module.exports = { tools, callTool, DEV_FILE, LIVE_FILE, ToolError };
