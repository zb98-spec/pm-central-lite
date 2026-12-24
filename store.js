// Storage for PM-Central Lite (node only: main.js, cli.js, test.js). The app works on one state object (see CLAUDE.md);
// this file maps it to SQLite tables and back. Schema 9: one WBS + deliverables list per system. Deliverables carry
// one milestone per deliverable (node.ms = milestone id); milestones are in meta. Any other node field (owner, dates, status...)
// is kept as JSON in the `props` column, so new fields need no schema change. Older dbs migrate on open, backup first:
//   schema 4 = no props column; migration 4 -> 5 adds it
//   schema 5 = no change log; migration 5 -> 6 adds table `changes` and fills it (see migrateV5)
//   schema 6 = no contracts, critical path or people; migration 6 -> 7 adds columns `contracts` and `cp` (JSON) to systems and baselines,
//   `people` (JSON) to systems, `handoffs` (JSON, interface dates) to systems and baselines, and turns typed person names into people (logic.namesToPeople); organizations go in meta (`orgs`)
//   schema 7 = no Level 1 and 2 schedule; migration 7 -> 8 only sets the number (the schedule is `plan`, kept in meta once it exists),
//   so an older build refuses the file instead of editing around a schedule it does not know about
//   schema 8 = every baseline stored as a full copy; migration 8 -> 9 adds `baselines.ids` and rewrites the baselines as differences
// Baselines (schema 9): `ids` null = baseline_nodes holds the whole list (the first baseline of a system). Otherwise it holds only the
// nodes that differ from the previous baseline, and `ids` is the node ids in order as JSON, or '=' for the previous order.
// Databases older than schema 4 (the blob, schemas 1-3) are refused, not migrated: none is kept any more.
// Contracts and the critical path (schema 7) are JSON text per system and per baseline (null when there are none).
// ponytail: the whole contracts list of a system is one value, rewritten when any contract changes; fine for tens of contracts, use tables for hundreds.
// Change log (schema 6): one row per change. rev 0 = the pending changes of a system (since its last baseline);
// rev n = the changes that baseline n approved. Each entry: at, item (node id), code, name, kind, field, old, new.
const { DatabaseSync } = require('node:sqlite'), { createHash } = require('node:crypto'), path = require('path'), os = require('os'), fs = require('fs');
const { validate, changesOf, pendingOf, planPending, stampChanged, stampActuals, applySchedule, localDay, namesToPeople, deliverableDefaults } = require('./logic.js'), backup = require('./backup.js');
// The data folder for a db name: 'pm-central-lite' (live) or 'pm-central-lite-dev' (dev). Used by cli.js and mcp-tools.js. main.js uses Electron's appData.
const dataFolder = name => path.join({ darwin: path.join(os.homedir(), 'Library/Application Support'), win32: process.env.APPDATA }[process.platform] || path.join(os.homedir(), '.config'), name);
// The real location of a file: its folder and the file itself with links followed (missing parts stay as written).
// ponytail: realpath only resolves links that exist now; a link made later is not seen.
const canonical = p => {
  const abs = path.resolve(p), dir = path.dirname(abs);
  let d = dir; try { d = fs.realpathSync(dir); } catch {}
  const f = path.join(d, path.basename(abs));
  try { return fs.realpathSync(f); } catch { return f; }
};
// True when the file really is inside the folder. The live guard (#20, #74) uses this: every project in the live folder is live data,
// and so is a copy whose pmcl.db links into it.
const isInside = (file, dir) => {
  let d = path.resolve(dir); try { d = fs.realpathSync(d); } catch {}
  const rel = path.relative(d, canonical(file));
  return !!rel && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel);
};
const SCHEMA = '9', TABLES = ['meta', 'systems', 'nodes', 'baselines', 'baseline_nodes', 'changes'];

// Current layout (schema 9), used for a new database and by migrateV5 (create-if-not-exists: only the new table is added on an older db).
const DDL = `
create table if not exists meta(key text primary key, value text not null);
create table if not exists systems(id text primary key, pos integer not null, name text not null, contracts text, cp text, people text, handoffs text);
create table if not exists nodes(system_id text not null, id text not null, pos integer not null,
  parent_id text not null, type text not null, name text not null, note text, ms text, props text, primary key(system_id, id));
create table if not exists baselines(system_id text not null, rev integer not null, pos integer not null,
  date text not null, note text, contracts text, cp text, handoffs text, ids text, primary key(system_id, rev));
create table if not exists baseline_nodes(system_id text not null, rev integer not null, pos integer not null,
  id text not null, parent_id text not null, type text not null, name text not null, note text, ms text, props text,
  primary key(system_id, rev, pos));
create table if not exists changes(system_id text not null, rev integer not null, pos integer not null,
  at text not null, item text not null, code text, name text not null, kind text not null, field text, old_val text, new_val text,
  primary key(system_id, rev, pos));`;

const hasTable = (db, name) => !!db.prepare("select 1 from sqlite_master where type='table' and name=?").get(name);
// A deliverable has one milestone (node.ms = id). Rows saved before that stored a list: the first entry is kept.
const msOf = r => { if (r.ms === null) return {}; const v = JSON.parse(r.ms), id = Array.isArray(v) ? v[0] : v; return id ? { ms: id } : {}; };

// opts.allowMigrate: false refuses to migrate an older database (cli.js and the packaged app use this on live data; #20, #36).
// Nothing is written before the schema is known, and a backup is taken only when a migration is about to run (#32).
// Later migrations: STEPS[n](db) turns a schema-n database into schema n+1 (n >= 8). open() takes the backup, runs each step in its own
// transaction with the number bumped in the same one, and stops at the first failure with the database still at the old number.
// Going from 9 to 13 = write STEPS[9] to STEPS[12], raise SCHEMA, add the same steps to MIGRATIONS in logic.js (files), and add a test.
const STEPS = { 8: db => { // full-copy baselines -> differences: the same state, written again
  addColumns(db, 'baselines', ['ids']);
  const S = load(db);
  if (S) writeChanged(db, S);
} };
const addColumns = (db, table, cols) => {
  const have = new Set(db.prepare(`pragma table_info(${table})`).all().map(c => c.name));
  for (const c of cols) if (!have.has(c)) db.exec(`alter table ${table} add column ${c} text`);
};
function open(file, opts = {}) {
  const db = new DatabaseSync(file);
  try {
    const hasMeta = hasTable(db, 'meta');
    const schema = hasMeta ? db.prepare("select value from meta where key='schema'").get()?.value ?? null : null;
    const to = String(opts.to ?? SCHEMA), steps = opts.steps ?? STEPS; // `to` and `steps` are for tests
    if (schema === to) return db;
    if (schema === null && !hasTable(db, 'state')) { db.exec(DDL); return db; } // new database
    // Refused before anything is written or backed up (#56). The blob and schemas 1-3 are not migrated by this build.
    if (schema === null) throw new Error('This is a pre-schema-2 database (a JSON blob). This build does not migrate it. Nothing was changed.');
    if (/^[1-3]$/.test(schema)) throw new Error(`This database is schema ${schema}. This build migrates from schema 4 only. Nothing was changed.`);
    if (!(+schema >= 4 && +schema < +to)) throw new Error(`Unknown database schema ${schema}`); // newer than this build, or not a number
    for (let v = Math.max(+schema, 8); v < +to; v++) if (!steps[v]) throw new Error(`No migration from schema ${v} to ${v + 1}. Nothing was changed.`); // before any write
    refuseIf(opts, schema);
    backup(file, 'migrate');
    if (+schema < 8) {
      if (schema === '4') { migrateV4(db); }
      // the schema-7 columns first (migrateV5 writes rows in the current layout). On a 4/5 db the schema number is left to migrateV5,
      // so a failed migrateV5 leaves the db at its old number and the next open retries (the column add is idempotent).
      if (schema !== '7') {
        migrateV6(db, schema === '6');
        if (schema !== '6') migrateV5(db);
      }
      db.exec("update meta set value='8' where key='schema'");
    }
    for (let v = Math.max(+schema, 8); v < +to; v++) {
      db.exec('begin');
      try { steps[v](db); db.prepare("update meta set value=? where key='schema'").run(String(v + 1)); db.exec('commit'); } catch (e) { db.exec('rollback'); throw e; }
    }
    if (+schema < 9) db.exec('vacuum'); // the full baseline copies are gone: give the space back
    return db;
  } catch (e) { db.close(); throw e; }
}
function refuseIf(opts, schema) {
  if (opts.allowMigrate === false) throw new Error(`This database is schema ${schema}; the code expects ${SCHEMA}. Migrations run from the live folder: PMCL_ALLOW_MIGRATE=1 node cli.js get`);
}

// Schema 6 -> 7: contracts and critical path columns (none yet: null). Also run before migrateV5 on older dbs.
function migrateV6(db, setSchema = true) {
  db.exec('begin');
  try {
    addColumns(db, 'systems', ['contracts', 'cp', 'people', 'handoffs']);
    addColumns(db, 'baselines', ['contracts', 'cp', 'handoffs', 'ids']); // ids: these migrations write rows in the current layout
    if (setSchema) { // from schema 6: typed names become people now; a 4/5 db does it in migrateV5
      const S = load(db);
      if (S) { toPeople(S); writeChanged(db, S); }
      db.exec("update meta set value='7' where key='schema';");
    }
    db.exec('commit');
  } catch (e) { db.exec('rollback'); throw e; }
}
// Typed person names become people (logic.namesToPeople), deliverables get their defaults (logic.deliverableDefaults); the pending log is
// then worked out again, as person fields now hold ids.
const mkId = () => Math.random().toString(36).slice(2, 9).padEnd(7, '0');
function toPeople(S) {
  const now = new Date().toISOString();
  namesToPeople(S, mkId);
  deliverableDefaults(S, now); // status Not started and an update stamp where none
  for (const s of S.systems) s.changes = pendingOf(s, now);
}
// Schema 5 -> 6: adds the change log. Each baseline gets the changes it approved (against the baseline before it;
// the first baseline has none), and the pending log is worked out from the current data.
function migrateV5(db) {
  db.exec('begin');
  try {
    db.exec(DDL + "update meta set value='7' where key='schema';");
    const S = load(db), now = new Date().toISOString();
    for (const s of S.systems) {
      s.baselines.forEach((b, i) => { b.changes = i ? changesOf(s.baselines[i - 1].nodes, b.nodes, [], b.date) : []; });
      s.changes = pendingOf(s, now);
    }
    toPeople(S);
    writeChanged(db, S); // only the change rows (and people) differ from what is stored
    db.exec('commit');
  } catch (e) { db.exec('rollback'); throw e; }
}

// Schema 4 -> 5: adds the props column for extra deliverable fields. Existing rows get no props.
function migrateV4(db) {
  db.exec('begin');
  try {
    db.exec("alter table nodes add column props text; alter table baseline_nodes add column props text; update meta set value='5' where key='schema';");
    db.exec('commit');
  } catch (e) { db.exec('rollback'); throw e; }
}


// Returns the state object, or null if nothing has been saved yet.
function load(db) {
  if (!db.prepare("select 1 from meta where key='schema'").get()) return null;
  const S = {};
  for (const r of db.prepare("select key, value from meta where key<>'schema'").all()) S[r.key] = JSON.parse(r.value);
  const optNote = (o, r) => (r.note === null ? o : { ...o, note: r.note });
  const nodeOf = r => optNote({ id: r.id, p: r.parent_id, t: r.type, name: r.name, ...msOf(r), ...(r.props === null ? {} : JSON.parse(r.props)) }, r);
  const nodesQ = db.prepare('select id, parent_id, type, name, note, ms, props from nodes where system_id=? order by pos');
  const bnodesQ = db.prepare('select id, parent_id, type, name, note, ms, props from baseline_nodes where system_id=? and rev=? order by pos');
  const basesQ = db.prepare('select * from baselines where system_id=? order by pos'); // *: an older db being migrated has no `ids`
  const extras = r => ({ ...(r.contracts === null ? {} : { contracts: JSON.parse(r.contracts) }), ...(r.cp === null ? {} : { cp: JSON.parse(r.cp) }), ...(r.handoffs === null ? {} : { handoffs: JSON.parse(r.handoffs) }) });
  const chgQ = db.prepare('select at, item, code, name, kind, field, old_val, new_val from changes where system_id=? and rev=? order by pos');
  const chgOf = (sid, rev) => chgQ.all(sid, rev).map(r => ({ at: r.at, item: r.item, code: r.code, name: r.name, kind: r.kind, field: r.field, old: r.old_val, new: r.new_val }));
  // The baselines of a system, each rebuilt from the one before it. Every baseline gets its own node objects.
  const basesOf = sid => {
    let byId = new Map(), order = [];
    return basesQ.all(sid).map(b => {
      const rows = bnodesQ.all(sid, b.rev).map(nodeOf);
      let nodes = rows;
      if (b.ids == null) { byId = new Map(rows.map(n => [n.id, n])); order = rows.map(n => n.id); } else {
        for (const n of rows) byId.set(n.id, n);
        if (b.ids !== '=') order = JSON.parse(b.ids);
        nodes = order.map(id => {
          const n = byId.get(id);
          if (!n) throw new Error(`Baseline ${b.rev} is damaged: item ${id} is missing.`);
          return { ...n };
        });
      }
      return optNote({ rev: b.rev, date: b.date, nodes, changes: chgOf(sid, b.rev), ...extras(b) }, b);
    });
  };
  S.systems = db.prepare('select id, name, contracts, cp, people, handoffs from systems order by pos').all().map(s => ({
    id: s.id, name: s.name,
    nodes: nodesQ.all(s.id).map(nodeOf),
    changes: chgOf(s.id, 0),
    baselines: basesOf(s.id),
    ...extras(s),
    ...(s.people === null ? {} : { people: JSON.parse(s.people) }),
  }));
  return S;
}

// Replaces all stored data with S (tests and helpers). Same write as saveIf, with no check.
function save(db, S) {
  saveIf(db, () => true, () => S);
}

// Column names and primary-key width of each table. The primary key is always the first columns of a row.
const COLS = {
  meta: ['key', 'value'], systems: ['id', 'pos', 'name', 'contracts', 'cp', 'people', 'handoffs'],
  nodes: ['system_id', 'id', 'pos', 'parent_id', 'type', 'name', 'note', 'ms', 'props'],
  baselines: ['system_id', 'rev', 'pos', 'date', 'note', 'contracts', 'cp', 'handoffs', 'ids'],
  baseline_nodes: ['system_id', 'rev', 'pos', 'id', 'parent_id', 'type', 'name', 'note', 'ms', 'props'],
  changes: ['system_id', 'rev', 'pos', 'at', 'item', 'code', 'name', 'kind', 'field', 'old_val', 'new_val'],
};
const PK = { meta: 1, systems: 1, nodes: 2, baselines: 2, baseline_nodes: 3, changes: 3 };

// The rows a state is stored as: table -> Map(primary key text -> row values, in COLS order). Both writes use this.
// Change rows: rev 0 = the pending changes of a system; a baseline's approved changes are under its rev.
function rowsOf(S) {
  const R = Object.fromEntries(TABLES.map(t => [t, new Map()]));
  const put = (t, row) => R[t].set(JSON.stringify(row.slice(0, PK[t])), row);
  put('meta', ['schema', SCHEMA]);
  for (const [k, v] of Object.entries(S)) if (k !== 'systems') put('meta', [k, JSON.stringify(v)]);
  const tags = n => (n.ms ? JSON.stringify(n.ms) : null);
  const BASE = new Set(['id', 'p', 't', 'name', 'note', 'ms']);
  const props = n => { const o = Object.fromEntries(Object.entries(n).filter(([k]) => !BASE.has(k))); return Object.keys(o).length ? JSON.stringify(o) : null; };
  const changeRows = (sid, rev, list = []) => list.forEach((c, i) => put('changes', [sid, rev, i, c.at, c.item, c.code ?? null, c.name, c.kind, c.field ?? null, c.old ?? null, c.new ?? null]));
  // empty lists are stored as null, so a system with no contracts and no path reads back without the keys
  const ctr = x => (x.contracts?.length ? JSON.stringify(x.contracts) : null), cpOf = x => (x.cp && Object.values(x.cp).some(v => (Array.isArray(v) ? v.length : v != null && v !== '')) ? JSON.stringify(x.cp) : null); // any content (e.g. box positions), not only links
  const hof = x => (x.handoffs?.length ? JSON.stringify(x.handoffs) : null);
  S.systems.forEach((s, si) => {
    put('systems', [s.id, si, s.name, ctr(s), cpOf(s), s.people?.length ? JSON.stringify(s.people) : null, hof(s)]);
    s.nodes.forEach((n, i) => put('nodes', [s.id, n.id, i, n.p, n.t, n.name, n.note ?? null, tags(n), props(n)]));
    let prev = null; // the baseline before: {sigs: id -> stored content, order}
    s.baselines.forEach((b, bi) => {
      const ids = b.nodes.map(n => n.id), rows = b.nodes.map(n => [n.p, n.t, n.name, n.note ?? null, tags(n), props(n)]);
      const sigs = new Map(rows.map((r, i) => [ids[i], JSON.stringify(r)])), order = JSON.stringify(ids);
      const unique = sigs.size === ids.length, delta = prev && unique; // repeated ids cannot be rebuilt by id: kept whole
      put('baselines', [s.id, b.rev, bi, b.date, b.note ?? null, ctr(b), cpOf(b), hof(b), delta ? (order === prev.order ? '=' : order) : null]);
      rows.forEach((r, i) => { if (!delta || prev.sigs.get(ids[i]) !== sigs.get(ids[i])) put('baseline_nodes', [s.id, b.rev, i, ids[i], ...r]); });
      prev = unique ? { sigs, order } : null;
      changeRows(s.id, b.rev, b.changes);
    });
    changeRows(s.id, 0, s.changes);
  });
  return R;
}

// Changed-rows write (saveIf, save, the migrations): compares the stored rows with the new state and writes only the difference,
// in the caller's transaction. Unchanged rows are not touched, and a state equal to the stored one writes nothing.
function writeChanged(db, S) {
  const next = rowsOf(S);
  for (const t of TABLES) {
    const cols = COLS[t].join(',');
    const old = new Map(db.prepare(`select ${cols} from ${t}`).all().map(r => { const row = COLS[t].map(c => r[c]); return [JSON.stringify(row.slice(0, PK[t])), row]; }));
    const keyCols = COLS[t].slice(0, PK[t]);
    for (const [k, row] of old) if (!next[t].has(k)) db.prepare(`delete from ${t} where ${keyCols.map(c => `${c}=?`).join(' and ')}`).run(...row.slice(0, PK[t]));
    const ups = db.prepare(`insert or replace into ${t}(${cols}) values(${COLS[t].map(() => '?').join(',')})`);
    for (const [k, row] of next[t]) if (JSON.stringify(old.get(k)) !== JSON.stringify(row)) ups.run(...row);
  }
}

// Fingerprint of a state (the same canonical form load() gives; null for an empty database, which has one too (#37)).
// cli.js get records it as _base; set checks it.
const fingerprint = S => createHash('sha256').update(JSON.stringify(S ?? null)).digest('hex');
const revision = db => fingerprint(load(db));

// Checks and writes in one immediate transaction (#38, #55): isCurrent(stored) is evaluated while no other writer can
// commit. If it is true, build(stored) returns the state to write (it may also do side work, such as a backup, and it
// sees the same stored state the check saw). Returns false, writing nothing, when the check fails.
function saveIf(db, isCurrent, build) {
  db.exec('begin immediate');
  try {
    const stored = load(db);
    if (!isCurrent(stored)) { db.exec('rollback'); return false; }
    writeChanged(db, build(stored));
    db.exec('commit');
    return true;
  } catch (e) { db.exec('rollback'); throw e; }
}

// The write guard for cli.js set and the MCP (#38, #55), in one immediate transaction. If the stored data still has fingerprint
// `base`, mutate(S, now) changes the stored state S and returns the state to write. It is validated (GuardError with the
// problems, nothing written), stamped (Last updated, pending change log), backed up to `file`, and written. Returns false when `base` is stale.
// ponytail: one immediate transaction serialises writers; fine for one user, the lock is held only for the write.
class GuardError extends Error { constructor(problems) { super(problems.join('\n')); this.name = 'GuardError'; this.problems = problems; } }
function commitGuarded(db, file, base, mutate, label) {
  return saveIf(db, cur => fingerprint(cur) === base, stored => {
    const now = new Date().toISOString(), prev = structuredClone(stored?.systems ?? []);
    const next = mutate(stored, now);
    const problems = validate(next);
    if (problems.length) throw new GuardError(problems);
    stampActuals(prev, next.systems, localDay());                     // status -> actual dates, as the page does (#67)
    stampChanged(prev, next.systems, now);                            // Last updated on deliverables that changed
    next.systems.forEach(applySchedule);                              // durations and links -> planned dates, after the stamps (#67)
    next.systems.forEach(s => { s.changes = pendingOf(s, now); });     // the pending log is worked out from the data, as the app does
    if (next.plan?.baselines?.length) next.plan.changes = planPending(next.plan, now);
    backup(file, label);
    return next;
  });
}

// The stored form of the state (JSON text), or null when nothing is saved yet. The page compares its base with this text.
const storedText = db => { const S = load(db); return S ? JSON.stringify(S) : null; };
// The app's save (main.js 'save'): writes the page's state only if its base is still the stored text (#55). Returns the stored text
// after the call, and whether it was written; on false the page takes that text and resyncs.
function saveFromPage(db, json, base) {
  const S = JSON.parse(json);
  if (!Array.isArray(S.systems)) throw new Error('bad state');
  const ok = saveIf(db, cur => (cur ? JSON.stringify(cur) : null) === base, () => S);
  return { ok, json: storedText(db) };
}

// The backups beside a database, newest first.
function listBackups(file) {
  const dir = path.join(path.dirname(file), 'backups');
  let names = []; try { names = fs.readdirSync(dir).filter(f => f.endsWith('.db')); } catch { return []; }
  return names.map(name => { const st = fs.statSync(path.join(dir, name)); return { name, date: st.mtime.toISOString(), size: st.size, auto: name.startsWith('pmcl-auto-') }; })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
// Puts the data of one backup into the open database. The backup is read from a temporary copy (so an older one can be brought up
// to date without touching it), checked, and written over the current data after that is backed up. The database file is not replaced.
function restoreBackup(db, file, name) {
  if (!listBackups(file).some(b => b.name === name)) throw new Error('No such backup.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-restore-'));
  try {
    const copy = path.join(tmp, 'pmcl.db');
    fs.copyFileSync(path.join(path.dirname(file), 'backups', name), copy);
    const from = open(copy);
    let S; try { S = load(from); } finally { from.close(); }
    if (!S) throw new Error('That backup holds no data. Nothing was changed.');
    const bad = validate(S);
    if (bad.length) throw new Error('That backup has problems, nothing was changed:\n' + bad.slice(0, 5).join('\n'));
    backup(file, 'restore');
    save(db, S);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { listBackups, restoreBackup, open, load, save, saveIf, commitGuarded, GuardError, saveFromPage, storedText, revision, fingerprint, dataFolder, isInside };
