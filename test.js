// Run: node test.js
const assert = require('assert'), { info, dfs, ok, why, diff, changesOf, pendingOf, validate, toCsv, stampChanged, keepChanges } = require('./logic.js');
const N = (id, p, t, name = id) => ({ id, p, t, name });
let nodes = [], par = '';
for (let i = 1; i <= 6; i++) { nodes.push(N('w' + i, par, 'w')); par = 'w' + i; }
assert.equal(info(nodes).lvl.w6, 6);
const chk = (n, np) => ok([...nodes, n], n, np);
assert(!chk(N('x', 'w6', 'w'), 'w6'), 'WBS level 7 must be refused');
assert(chk(N('d1', 'w6', 'd'), 'w6'), 'deliverable under L6');
assert(chk(N('d2', '', 'd'), ''), 'deliverable straight under root');
assert.equal(info([...nodes, N('d1', 'w2', 'd')]).lvl.d1, 7, 'deliverables are L7 at any depth');
const withD = [...nodes, N('d1', 'w1', 'd')], x = N('x', '', 'w');
assert(!ok([...withD, x], x, 'd1'), 'no children under a deliverable');
assert(!ok(nodes, nodes[0], 'w3'), 'no cycles');
assert(!ok(nodes, nodes[1], 'w6'), 'moving a subtree must not push past level 6');
assert(ok(nodes, nodes[2], ''), 'subtree to root fits');

const a = [N('a', '', 'w'), N('b', '', 'w'), N('c', '', 'w')];
const b = [N('c', '', 'w'), N('a', '', 'w', 'A2'), N('b', 'a', 'w'), N('n', '', 'd')];
const d = diff(a, b);
assert.deepEqual([d.added.map(n => n.id), d.ren.map(n => n.id), d.mov.map(n => n.id)], [['n'], ['a'], ['b']]);
assert(d.reo.some(n => n.id === 'c'), 'reorder detected');

assert.deepEqual(validate({ systems: [{ name: 'S', nodes: nodes.concat(withD.slice(6)) }] }), []);
assert(validate({ systems: [{ name: 'S', nodes: [N('o', 'missing', 'w')] }] }).length, 'orphan flagged');
assert(validate({ systems: [{ name: 'S', nodes: [N('o', '', 'w'), N('o', '', 'w')] }] }).length, 'duplicate id flagged');
const MSS = [{ id: 'm1', name: 'M' }];
assert.deepEqual(validate({ milestones: MSS, systems: [{ name: 'S', nodes: [{ ...N('d', '', 'd'), ms: 'm1' }] }] }), [], 'a milestone on a deliverable is fine');
assert(validate({ milestones: MSS, systems: [{ name: 'S', nodes: [{ ...N('d', '', 'd'), ms: 'gone' }] }] }).some(m => /milestone that does not exist/.test(m)), 'dangling milestone tag flagged (#30)');
assert(validate({ systems: [{ name: 'S', nodes: [{ ...N('d', '', 'd'), ms: 'm1' }] }] }).length === 1, 'a tag with no milestone list is flagged');


// Change log (changesOf / pendingOf): every kind of change, with old/new values; `at` kept while a change is unchanged
const base = [N('w', '', 'w', 'Root'), N('x', '', 'w', 'Other'), { ...N('d1', 'w', 'd', 'Deliv'), manager: 'Ann', plannedStart: '2027-01-05', note: '' }, N('d2', 'w', 'd', 'Second')];
const cur = [
  { ...N('w', '', 'w', 'Root'), cam: 'Bo' },
  N('x', '', 'w', 'Other'),
  { ...N('d1', 'x', 'd', 'Deliv 1'), manager: 'Cy', updated: '2030' }, // renamed, moved, owner changed, date removed, stamp ignored
  N('d2', 'w', 'd', 'Second'),
  N('n', 'w', 'd', 'New one'),
];
const cl = changesOf(base, cur, [], 'T1');
assert.deepEqual(cl.map(e => [e.kind, e.item, e.field, e.old, e.new]), [
  ['added', 'n', null, null, null],
  ['moved', 'd1', 'parent', '1 Root', '2 Other'],
  ['changed', 'w', 'cam', null, 'Bo'],
  ['changed', 'd1', 'name', 'Deliv', 'Deliv 1'],
  ['changed', 'd1', 'manager', 'Ann', 'Cy'],
  ['changed', 'd1', 'plannedStart', '2027-01-05', null],
], 'every kind of change is listed; blank and absent values are the same');
assert.equal(cl.find(e => e.kind === 'moved').code, '2.1', 'code is the current code');
assert(cl.every(e => e.at === 'T1'), 'new changes get the time');
// a reorder is its own change
const r1 = changesOf([N('a', '', 'w'), N('b', '', 'w'), N('c', '', 'w')], [N('c', '', 'w'), N('b', '', 'w'), N('a', '', 'w')]);
assert(r1.some(e => e.kind === 'reordered' && e.item === 'c' && e.old === 'position 3' && e.new === 'position 1'), 'reorder with positions');
// unchanged changes keep their time; a change whose new value moved gets the new time
const again = changesOf(base, cur, cl, 'T2');
assert.deepEqual(again.map(e => e.at), ['T1', 'T1', 'T1', 'T1', 'T1', 'T1'], 'unchanged changes keep their time');
const cur2 = cur.map(n => (n.id === 'd1' ? { ...n, manager: 'Dee' } : n));
const moved2 = changesOf(base, cur2, cl, 'T3');
assert.equal(moved2.find(e => e.field === 'manager').at, 'T3', 'a change whose new value changed gets the new time');
assert.equal(moved2.find(e => e.field === 'name').at, 'T1', 'other changes keep their time');
// reverting leaves no change
assert.deepEqual(changesOf(base, base.map(n => ({ ...n }))), [], 'no change, no entries');
// removed items get the baseline code and name
const rem = changesOf(base, base.filter(n => n.id !== 'd2'));
assert.deepEqual([rem[0].kind, rem[0].code, rem[0].name], ['removed', '1.2', 'Second'], 'removed: baseline code and name');
// pendingOf: nothing before the first baseline, else the changes since the last one
assert.deepEqual(pendingOf({ nodes: cur, baselines: [] }, 'T'), [], 'no baseline, no pending changes');
assert.equal(pendingOf({ nodes: cur, baselines: [{ rev: 1, nodes: base }] }, 'T').length, cl.length, 'pending = changes since the last baseline');
// logic.js: codes, levels and traversal order
{
  const T = [N('a', '', 'w', 'A'), N('a1', 'a', 'w'), N('a2', 'a', 'w'), N('a1x', 'a1', 'd'), N('b', '', 'w'), N('d0', '', 'd')];
  const I = info(T);
  assert.deepEqual(I.code, { a: '1', a1: '1.1', a2: '1.2', a1x: '1.1.1', b: '2', d0: '3' }, 'codes come from sibling order');
  assert.deepEqual(I.lvl, { a: 1, a1: 2, a2: 2, a1x: 7, b: 1, d0: 7 }, 'deliverables are L7 wherever they sit');
  assert.deepEqual(dfs(I).map(n => n.id), ['a', 'a1', 'a1x', 'a2', 'b', 'd0'], 'dfs walks depth first in sibling order');
}
// ok(): placements the UI relies on
{
  const base = [N('a', '', 'w'), N('a1', 'a', 'w'), N('a2', 'a1', 'w'), N('b', '', 'w'), N('dx', 'a2', 'd')];
  assert(!ok(base, base[0], 'a2'), 'a node cannot go under its own descendant');
  assert(!ok(base, base[0], 'a'), 'a node cannot be its own parent');
  const x = N('x', '', 'w'), y = N('y', '', 'd');
  assert(!ok([...base, x], x, 'dx'), 'a WBS element cannot go under a deliverable');
  assert(!ok([...base, y], y, 'dx'), 'a deliverable cannot go under a deliverable');
  assert(ok([...base, y], y, 'a1'), 'a deliverable can hang off a WBS element at any depth');
  const chain = ['c1', 'c2', 'c3', 'c4'].map((id, i, arr) => N(id, i ? arr[i - 1] : '', 'w'));
  const e = [N('e', '', 'w'), N('e1', 'e', 'w'), N('e2', 'e1', 'w')];
  const all = [...chain, ...e];
  assert(!ok(all, e[0], 'c4'), 'a subtree 3 deep under L4 would reach L7');
  assert(ok(all, e[0], 'c3'), 'a subtree 3 deep under L3 reaches exactly L6');
  assert(ok(all, e[0], ''), 'a subtree can go to the root');
}
// diff(): rename, move, add, remove, note and reorder kinds, and what they do not count as
{
  const d = diff([N('a', '', 'w'), N('x', 'a', 'd')], [N('a', '', 'w', 'Renamed'), N('x', '', 'd'), N('n', 'a', 'w')]);
  assert.deepEqual(d.added.map(n => n.id), ['n']);
  assert.deepEqual(d.removed.map(n => n.id), []);
  assert.deepEqual(d.ren.map(n => n.id), ['a']);
  assert.deepEqual(d.mov.map(n => n.id), ['x']);
  assert.deepEqual(d.reo.map(n => n.id), [], 'a node moved in or out is not a reorder');
  assert.deepEqual(diff([N('a', '', 'w'), N('b', '', 'w')], [N('a', '', 'w')]).removed.map(n => n.id), ['b']);
  assert.deepEqual(diff([N('a', '', 'w')], [{ ...N('a', '', 'w'), note: 'hi' }]).note.map(n => n.id), ['a']);
  assert.equal(diff([{ ...N('a', '', 'w'), note: '' }], [N('a', '', 'w')]).note.length, 0, 'empty and missing notes are the same');
  assert.deepEqual(diff([N('a', '', 'w'), N('b', '', 'w')], [N('b', '', 'w'), N('a', '', 'w')]).reo.map(n => n.id), ['b', 'a'], 'swapped siblings are both reordered');
}
// validate(): the rules cli.js set relies on
{
  const S = nodes => ({ systems: [{ name: 'S', nodes }] });
  assert.equal(validate(null).length, 1, 'no state');
  assert.equal(validate({}).length, 1, 'no systems array');
  assert(validate(S([{ id: 'x', p: '', t: 'q', name: 'X' }])).some(m => /bad type/.test(m)), 'unknown node type');
  assert(validate(S([N('a', 'b', 'w'), N('b', 'a', 'w')])).some(m => /cycle/.test(m)), 'a cycle');
  assert(validate(S([N('d', '', 'd'), N('w', 'd', 'w')])).some(m => /under a deliverable/.test(m)), 'WBS under a deliverable');
  const chain = [...Array(7)].map((_, i) => N('c' + i, i ? 'c' + (i - 1) : '', 'w'));
  assert(validate(S(chain)).some(m => /deeper than level 6/.test(m)), 'WBS at level 7');
  assert.deepEqual(validate(S(chain.slice(0, 6))), [], 'six WBS levels are fine');
  assert.deepEqual(validate(S([...chain.slice(0, 6), N('dd', 'c5', 'd')])), [], 'a deliverable at L7 is fine');
}

// Storage (store.js)
// The store gives every system (and baseline) its change lists; whole-state comparisons add the empty lists
const withChanges = s => ({ ...s, systems: s.systems.map(x => ({ ...x, changes: x.changes ?? [], baselines: x.baselines.map(b => ({ changes: [], ...b })) })) });
const os = require('os'), fs = require('fs'), path = require('path'), { DatabaseSync } = require('node:sqlite'), store = require('./store.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-test-'));
const MS = [{ id: 'm1', name: 'Design freeze' }, { id: 'm2', name: 'Build' }];
const state = () => ({
  milestones: MS,
  systems: [
    { id: 's1', name: 'Sys', nodes: [
        { id: 'w1', p: '', t: 'w', name: 'Root', note: 'hi' },
        { id: 'd1', p: 'w1', t: 'd', name: 'Deliv', ms: 'm1', owner: 'Ann', plannedStart: '2027-01-05', status: 'In progress' },
        { id: 'd2', p: '', t: 'd', name: 'Untagged' } ],
      changes: [{ at: '2026-03-01T09:00:00.000Z', item: 'd1', code: '1.1', name: 'Deliv', kind: 'changed', field: 'owner', old: null, new: 'Ann' }],
      baselines: [{ rev: 1, date: '2026-01-01T00:00:00.000Z', nodes: [{ id: 'w1', p: '', t: 'w', name: 'Root' }],
        changes: [{ at: '2026-01-01T00:00:00.000Z', item: 'w1', code: '1', name: 'Root', kind: 'moved', field: 'parent', old: '(system root)', new: '1 Root' }] }] },
    { id: 's2', name: 'Empty', nodes: [], changes: [], baselines: [] },
  ],
  panes: [{ edit: null, collapsed: { x: true }, view: 'tree', sys: 's1', sel: null, msf: 'm2' }], tab: 'wbs', fp: 0,
});
let db = store.open(path.join(dir, 'new.db'));
assert.equal(store.load(db), null, 'nothing saved loads as null');
store.save(db, state());
assert.deepEqual(store.load(db), withChanges(state()), 'save then load gives the same state, including tags');
db.close();

// schema 4 -> 5: adds the props column; rows keep their fields
const v4 = path.join(dir, 'v4.db');
let old = new DatabaseSync(v4);
old.exec(`create table meta(key text primary key, value text not null);
  create table systems(id text primary key, pos integer not null, name text not null);
  create table nodes(system_id text not null, id text not null, pos integer not null, parent_id text not null, type text not null, name text not null, note text, ms text, primary key(system_id, id));
  create table baselines(system_id text not null, rev integer not null, pos integer not null, date text not null, note text, primary key(system_id, rev));
  create table baseline_nodes(system_id text not null, rev integer not null, pos integer not null, id text not null, parent_id text not null, type text not null, name text not null, note text, ms text, primary key(system_id, rev, pos));
  insert into meta values('schema','4'), ('milestones','[{"id":"m1","name":"M1"}]'), ('panes','[]'), ('tab','"wbs"'), ('fp','0');
  insert into systems values('s1',0,'Sys');
  insert into nodes values('s1','w1',0,'','w','Root',null,null), ('s1','d1',1,'w1','d','Deliv',null,'["m1"]');`);
old.close();
db = store.open(v4);
const got4 = store.load(db);
assert(got4.systems[0].nodes[1].updated, 'migration stamps a deliverable that was never updated');
assert.deepEqual(got4.systems[0].nodes.map(n => { const { updated, ...x } = n; return x; }), [{ id: 'w1', p: '', t: 'w', name: 'Root' }, { id: 'd1', p: 'w1', t: 'd', name: 'Deliv', ms: 'm1', status: 'Not started' }], 'schema-4 rows kept (a stored list reads as its first milestone); status defaults to Not started');
db.close();

// schema 5 -> 6: the change log. Baselines get the changes they approved; the pending log is worked out from the data.
const v5 = path.join(dir, 'v5.db');
old = new DatabaseSync(v5);
old.exec(`create table meta(key text primary key, value text not null);
  create table systems(id text primary key, pos integer not null, name text not null);
  create table nodes(system_id text not null, id text not null, pos integer not null, parent_id text not null, type text not null, name text not null, note text, ms text, props text, primary key(system_id, id));
  create table baselines(system_id text not null, rev integer not null, pos integer not null, date text not null, note text, primary key(system_id, rev));
  create table baseline_nodes(system_id text not null, rev integer not null, pos integer not null, id text not null, parent_id text not null, type text not null, name text not null, note text, ms text, props text, primary key(system_id, rev, pos));
  insert into meta values('schema','5'), ('milestones','[]'), ('panes','[]'), ('tab','"wbs"'), ('fp','0');
  insert into systems values('s1',0,'Sys');
  insert into nodes values('s1','w1',0,'','w','Root',null,null,null), ('s1','d1',1,'w1','d','Deliv',null,null,'{"plannedStart":"2027-02-01"}');
  insert into baselines values('s1',1,0,'2026-01-01T00:00:00.000Z',null), ('s1',2,1,'2026-02-01T00:00:00.000Z','second');
  insert into baseline_nodes values('s1',1,0,'w1','','w','Root',null,null,null);
  insert into baseline_nodes values('s1',2,0,'w1','','w','Root',null,null,null), ('s1',2,1,'d1','w1','d','Deliv',null,null,'{"plannedStart":"2027-01-05"}');`);
old.close();
const before = Date.now();
db = store.open(v5);
const got5 = store.load(db);
assert.deepEqual(got5.systems[0].baselines[0].changes, [], 'the first baseline approved nothing to compare');
assert.deepEqual(got5.systems[0].baselines[1].changes, [{ at: '2026-02-01T00:00:00.000Z', item: 'd1', code: '1.1', name: 'Deliv', kind: 'added', field: null, old: null, new: null }], 'baseline 2 gets what it approved');
const pend = got5.systems[0].changes;
assert.deepEqual(pend.map(c => [c.kind, c.item, c.field, c.old, c.new, c.code]), [['changed', 'd1', 'plannedStart', '2027-01-05', '2027-02-01', '1.1']], 'pending log from the current data');
assert(pend[0].at >= new Date(before).toISOString(), 'pending entry is timestamped on migration');
assert.equal(db.prepare("select value from meta where key='schema'").get().value, '9', 'schema is now 9');
assert.deepEqual(store.load(db), got5, 'opening a schema-7 db again changes nothing');
assert(fs.readdirSync(path.join(dir, 'backups')).some(f => f.endsWith('.db')), 'migration backs up first');
db.close();

// schema 6 -> 7: contracts and critical path columns; rows, baselines and change log unchanged; contracts round trip
{
  const v6 = path.join(dir, 'v6.db');
  let o = store.open(v6); store.save(o, got5); // a schema-7 db with got5's data...
  o.exec("alter table systems drop column contracts; alter table systems drop column cp; alter table systems drop column people; alter table systems drop column handoffs; alter table baselines drop column contracts; alter table baselines drop column cp; alter table baselines drop column handoffs; update meta set value='6' where key='schema'");
  o.close(); // ...turned back into the schema-6 layout
  assert.throws(() => store.open(v6, { allowMigrate: false }), /schema 6; the code expects 9/, 'refused without the flag');
  o = store.open(v6);
  assert.equal(o.prepare("select value from meta where key='schema'").get().value, '9');
  assert.deepEqual(store.load(o), got5, 'schema 6 data reads back the same after the migration');
  const S7 = structuredClone(got5), sy = S7.systems[0];
  sy.contracts = [{ id: 'c1', number: 'C-1', name: 'Build', pm: 'Pat', freq: 'Monthly', lastReport: '2026-01-15', wbs: ['w1'], items: [{ id: 'i1', name: 'Report', due: '2026-03-01', links: ['d1'] }] }];
  sy.cp = { links: [['d1', 'd1']], crit: ['d1'] };
  sy.baselines[1].contracts = [{ id: 'c1', name: 'Build' }];
  store.save(o, S7);
  assert.deepEqual(store.load(o), S7, 'contracts and critical path round trip, current and baseline');
  sy.contracts = []; delete sy.cp; store.save(o, S7);
  assert(!('contracts' in store.load(o).systems[0]), 'an empty contracts list reads back as absent');
  o.close();
}
// a failed 5 -> 7 migration leaves the db at schema 5, so it opens (and retries) next time (review of df33bc3)
{
  const f = path.join(dir, 'v5bad.db'), o = new DatabaseSync(f);
  o.exec(`create table meta(key text primary key, value text not null);
    create table systems(id text primary key, pos integer not null, name text not null);
    create table nodes(system_id text not null, id text not null, pos integer not null, parent_id text not null, type text not null, name text not null, note text, ms text, props text, primary key(system_id, id));
    create table baselines(system_id text not null, rev integer not null, pos integer not null, date text not null, note text, primary key(system_id, rev));
    create table baseline_nodes(system_id text not null, rev integer not null, pos integer not null, id text not null, parent_id text not null, type text not null, name text not null, note text, ms text, props text, primary key(system_id, rev, pos));
    insert into meta values('schema','5'), ('milestones','[]');
    insert into systems values('s1',0,'Sys');
    insert into nodes values('s1','w1',0,'','w','Root',null,null,'{bad');`);
  o.close();
  assert.throws(() => store.open(f), /JSON/, 'bad props stop the migration');
  assert.throws(() => store.open(f, { allowMigrate: false }), /schema 5/, 'still schema 5 afterwards, not a broken schema 7');
  const fix = new DatabaseSync(f); fix.exec("update nodes set props=null"); fix.close();
  const ok5 = store.open(f); assert.equal(store.load(ok5).systems[0].nodes.length, 1, 'the retry migrates'); ok5.close();
}
{ // a critical path holding only layout (no links yet) is kept
  const f = path.join(dir, 'cplayout.db'), o = store.open(f), st = structuredClone(got5);
  st.systems[0].cp = { links: [], crit: [], pos: { d1: [10, 20] } };
  store.save(o, st);
  assert.deepEqual(store.load(o).systems[0].cp.pos, { d1: [10, 20] });
  o.close();
}
// resource pool: typed names become people (schema-7 migration), reassign, role clash, validation
{
  const { namesToPeople, personItems, reassign, roleClash, personName } = require('./logic.js');
  let k = 0; const mk = () => 'p' + (++k);
  const S = { milestones: [], systems: [{ id: 's', name: 'S', nodes: [{ id: 'w', p: '', t: 'w', name: 'W', cam: 'Rosa' }, { id: 'd', p: 'w', t: 'd', name: 'D', manager: 'rosa', preparer: 'Bo', reviewer: 'Bo' }],
    contracts: [{ id: 'c', name: 'K', pm: 'Bo' }], baselines: [{ rev: 1, nodes: [{ id: 'd', p: '', t: 'd', name: 'D', manager: 'Old name' }] }] }] };
  namesToPeople(S, mk);
  const sy = S.systems[0];
  assert.deepEqual(S.orgs.map(o => o.name), ['Project management', 'Engineering', 'Supply chain', 'Procurement', 'Construction', 'Commissioning', 'Operations']);
  assert.deepEqual(sy.people.map(x => [x.name, x.imported]), [['Rosa', '1'], ['Bo', '1'], ['Old name', '1']], 'one person per distinct name (case ignored), baselines included');
  const rosa = sy.people[0].id, bo = sy.people[1].id;
  assert.deepEqual([sy.nodes[0].cam, sy.nodes[1].manager, sy.nodes[1].preparer, sy.contracts[0].pm, sy.baselines[0].nodes[0].manager], [rosa, rosa, bo, bo, sy.people[2].id]);
  assert.equal(personName(sy, bo), 'Bo'); assert.equal(personName(sy, 'typed'), 'typed', 'text that is no id shows as is');
  assert(roleClash(sy.nodes[1]), 'Bo prepares and reviews');
  assert.deepEqual(personItems(sy, bo).map(i => i.role), ['preparer', 'reviewer', 'pm']);
  { const { personTasks } = require('./logic.js'), q = { id: 's', name: 's', nodes: [{ id: 'a', p: '', t: 'd', name: 'A', preparer: 'x', plannedStart: '2026-01-05', plannedFinish: '2026-01-09' }, { id: 'b', p: '', t: 'd', name: 'B', reviewer: 'x', plannedStart: '2026-01-09', plannedFinish: '2026-01-12' }, { id: 'c', p: '', t: 'd', name: 'C', approver: 'x', plannedStart: '2026-02-01', plannedFinish: '2026-02-02' }] };
    assert.deepEqual(personTasks(q, 'x').map(r => r.ov), [true, true, false]); assert.equal(personTasks(q, 'x')[1].role, 'Reviewer'); }
  reassign(sy, bo, rosa, personItems(sy, bo).filter(i => i.role === 'reviewer'));
  assert(!roleClash(sy.nodes[1]) && sy.nodes[1].reviewer === rosa, 'one item moved');
  reassign(sy, bo, rosa);
  assert.deepEqual(personItems(sy, bo), [], 'all moved');
  assert.deepEqual(validate(S), []);
  const v = f => { const x = structuredClone(S); f(x); return validate(x); };
  assert(v(x => x.systems[0].people[0].org = 'nope').some(m => /organization that does not exist/.test(m)));
  assert(v(x => x.systems[0].people[0].reportsTo = 'nope').some(m => /reports to a person who does not exist/.test(m)));
  assert(v(x => x.systems[0].people.push({ id: rosa, name: 'Dup' })).some(m => /duplicate person id/.test(m)));
  // the 6 -> 7 migration turns typed names into people and keeps the pending log consistent
  const f6 = path.join(dir, 'names6.db');
  let o = store.open(f6);
  const st6 = { milestones: [], systems: [{ id: 's', name: 'S', nodes: [{ id: 'd', p: '', t: 'd', name: 'D', manager: 'Rosa' }], baselines: [{ rev: 1, date: '2026-01-01T00:00:00Z', nodes: [{ id: 'd', p: '', t: 'd', name: 'D', manager: 'Rosa' }], changes: [] }], changes: [] }] };
  store.save(o, st6);
  o.exec("alter table systems drop column people; alter table systems drop column handoffs; alter table baselines drop column handoffs; alter table systems drop column contracts; alter table systems drop column cp; alter table baselines drop column contracts; alter table baselines drop column cp; update meta set value='6' where key='schema'");
  o.exec("update nodes set props='{\"manager\":\"Rosa\"}'; update baseline_nodes set props='{\"manager\":\"Rosa\"}'; delete from meta where key='orgs'");
  o.close();
  o = store.open(f6);
  const m7 = store.load(o);
  assert.equal(m7.systems[0].people[0].name, 'Rosa');
  assert.equal(m7.systems[0].nodes[0].manager, m7.systems[0].people[0].id, 'the field now holds the person id');
  assert.equal(m7.systems[0].baselines[0].nodes[0].manager, m7.systems[0].people[0].id, 'baseline converted the same way');
  assert.deepEqual(m7.systems[0].changes, [], 'no false pending changes');
  assert.equal(m7.orgs.length, 7, 'organizations start with the usual seven');
  o.close();
}
// interface dates: planned date, flags, rows, the ask list, validation, change log
{
  const { handoffPlanned, handoffLv, handoffRows, handoffsToAsk, extraChanges } = require('./logic.js');
  const byId = { a: { id: 'a', t: 'd', plannedFinish: '2026-03-01', status: 'Complete' }, b: { id: 'b', t: 'd', plannedFinish: '2026-03-20', status: 'Complete' }, c: { id: 'c', t: 'd' } };
  assert.equal(handoffPlanned({ links: ['a', 'b', 'c'] }, byId), '2026-03-20', 'latest planned finish');
  assert.equal(handoffPlanned({ links: ['c'] }, byId), '', 'no planned finish yet');
  assert.deepEqual(['2026-03-19', '2026-03-20', '2026-03-27', '2026-03-28'].map(need => handoffLv({ links: ['b'], need }, byId)), ['r', 'y', 'y', ''], 'planned after need red; within 7 days before need yellow');
  assert.equal(handoffLv({ links: ['b'], need: '2026-03-01', status: 'Complete' }, byId), '', 'complete: no flag');
  assert.equal(handoffLv({ links: ['b'], need: '2027-01-01', keptOpen: '1' }, byId), 'y', 'kept open: yellow');
  const sys = { id: 's', name: 'S', baselines: [], nodes: Object.values(byId).map(n => ({ ...n, p: '', name: n.id })), handoffs: [
    { id: 'h1', name: 'Drawings', need: '2026-03-10', links: ['a', 'b'] }, { id: 'h2', name: 'Done', status: 'Complete', links: ['a'] }, { id: 'h3', name: 'Open', links: ['a', 'c'] }] };
  assert.deepEqual(handoffRows({ systems: [sys] }, { open: true }).map(r => [r.h.id, r.lv, r.slip]), [['h1', 'r', 10], ['h3', '', null]], 'open only, sorted by need date, with slip');
  assert.deepEqual(handoffsToAsk(sys).map(h => h.id), ['h1'], 'asked when every linked deliverable is complete');
  assert.deepEqual(validate({ milestones: [], systems: [sys] }), []);
  const bad = validate({ milestones: [], systems: [{ ...sys, handoffs: [{ id: 'x', need: 'soon', links: ['zz'], status: 'Done' }] }] });
  assert(bad.some(m => /bad need date/.test(m)) && bad.some(m => /does not exist/.test(m)) && bad.some(m => /bad status/.test(m)), bad.join('|'));
  assert.deepEqual(extraChanges({ handoffs: [{ id: 'h', name: 'D', need: '2026-01-01' }] }, { handoffs: [{ id: 'h', name: 'D', need: '2026-02-01' }] }).map(e => [e.item, e.field, e.old, e.new]), [['h', 'need', '2026-01-01', '2026-02-01']], 'a need date change is a pending change');
}
// contracts and critical path: validation and change log
{
  const { extraChanges } = require('./logic.js');
  const base = () => ({ id: 's', name: 'S', nodes: [N('w', '', 'w'), N('d', 'w', 'd')], baselines: [] });
  const ok7 = x => validate({ systems: [x], milestones: [] });
  const s = base(); s.contracts = [{ id: 'c', name: 'K', freq: 'Monthly', wbs: ['w'], items: [{ id: 'i', name: 'R', due: '2026-02-01', links: ['d'] }] }]; s.cp = { links: [['d', 'd']], crit: ['d'] };
  assert.deepEqual(ok7(s), [], 'a good contract and path pass');
  const bad = (f, re) => { const x = base(); f(x); assert(ok7(x).some(m => re.test(m)), re + ' ' + JSON.stringify(ok7(x))); };
  bad(x => x.contracts = [{ id: 'c', freq: 'Daily' }], /bad reporting frequency/);
  bad(x => x.contracts = [{ id: 'c', start: '2026-13-01' }], /bad date in start/);
  bad(x => x.contracts = [{ id: 'c', wbs: ['d'] }], /linked WBS element d does not exist/);
  bad(x => x.contracts = [{ id: 'c', items: [{ id: 'i', links: ['w'] }] }], /links to a deliverable that does not exist/);
  bad(x => x.contracts = [{ id: 'c', items: [{ id: 'c' }] }], /duplicate id c/);
  bad(x => x.contracts = [{ id: 'c', value: 5 }], /value is not text/);
  bad(x => x.cp = { links: [['d', 'zz']] }, /critical path link/);
  const a = { contracts: [{ id: 'c', number: 'C-1', name: 'K', pm: 'Ann', items: [{ id: 'i', name: 'R', due: '2026-02-01' }] }] };
  const b = { contracts: [{ id: 'c', number: 'C-1', name: 'K', pm: 'Bo', items: [{ id: 'i', name: 'R', due: '2026-02-01' }, { id: 'j', name: 'New' }] }], cp: { links: [['d', 'e']], crit: [] } };
  assert.deepEqual(extraChanges(a, b).map(e => [e.item, e.kind, e.field, e.old, e.new]),
    [['c', 'changed', 'pm', 'Ann', 'Bo'], ['j', 'added', null, null, null], ['cp', 'added', null, null, null]]);
  assert.deepEqual(extraChanges(b, a).map(e => [e.item, e.kind]), [['c', 'changed'], ['j', 'removed'], ['cp', 'removed']]);
  assert.deepEqual(extraChanges({ contracts: [{ id: 'c', wbs: [] }] }, { contracts: [{ id: 'c' }] }), [], 'an empty list is the same as none');
  const sys = { nodes: [], baselines: [{ rev: 1, nodes: [], ...a }], ...b, changes: [] };
  assert.equal(pendingOf(sys, 'T').length, 3, 'the pending log includes contract and path changes');
  assert(pendingOf(sys, 'T').every(e => e.at === 'T'));
  sys.changes = pendingOf(sys, 'T');
  assert(pendingOf(sys, 'LATER').every(e => e.at === 'T'), 'timestamps kept while the change stays the same');
}
// schemas 1-3 and the blob are refused, not migrated (none is kept): the file is byte-for-byte unchanged, no backup is taken
{
  const refused = (name, build, msg) => {
    const rd = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-refused-')), f = path.join(rd, name), o = new DatabaseSync(f);
    o.exec(build); o.close();
    const before = fs.readFileSync(f);
    assert.throws(() => store.open(f), msg, name + ' is refused');
    assert.deepEqual(fs.readFileSync(f), before, name + ': the file is unchanged');
    assert(!fs.existsSync(path.join(rd, 'backups')), name + ': no backup taken');
    fs.rmSync(rd, { recursive: true, force: true });
  };
  refused('blob.db', "create table state(id integer primary key, json text); insert into state values(1,'{\"systems\":[]}');", /pre-schema-2 database/);
  for (const v of ['2', '3']) refused('v' + v + '.db', `create table meta(key text primary key, value text not null); insert into meta values('schema','${v}');`, /migrates from schema 4 only/);
}

// milestone description and goal are kept with the milestone
{
  const mdb = store.open(path.join(dir, "milestones.db"));
  const mstate = { milestones: [{ id: "q1", name: "Design freeze", description: "Design locked", goal: "No open design changes" }, { id: "q2", name: "Test" }], systems: [], panes: [], tab: "ms", fp: 0 };
  store.save(mdb, mstate);
  assert.deepEqual(store.load(mdb).milestones, mstate.milestones, "description and goal round trip");
  mdb.close();
}
// Last updated: stampChanged (shared by the page and cli.js set)
{
  const prev = [{ id: "s", name: "S", nodes: [{ id: "d1", p: "", t: "d", name: "A", updated: "old" }, { id: "d2", p: "", t: "d", name: "B" }, { id: "w", p: "", t: "w", name: "W" }] }];
  const next = [{ id: "s", name: "S", nodes: [{ id: "d1", p: "", t: "d", name: "Renamed", updated: "old" }, { name: "B", t: "d", p: "", id: "d2" }, { id: "d3", p: "", t: "d", name: "New" }, { id: "w", p: "", t: "w", name: "W2" }] }];
  assert.equal(stampChanged(prev, next, "NOW"), 2, "changed and new deliverables are stamped");
  assert.equal(next[0].nodes[0].updated, "NOW", "renamed deliverable stamped");
  assert.equal(next[0].nodes[1].updated, undefined, "same content with keys reordered is not a change");
  assert.equal(next[0].nodes[2].updated, "NOW", "new deliverable stamped");
  assert.equal(next[0].nodes[3].updated, undefined, "WBS elements are not stamped");
}
// cli.js set stamps the deliverable it changed
{
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), "pmcl-stamp-"));
  const sdb = store.open(path.join(sdir, "pmcl.db")); store.save(sdb, state()); sdb.close();
  const scli = (args, input) => require("child_process").spawnSync("node", [path.join(__dirname, "cli.js"), ...args], { env: { ...process.env, PMCL_DATA: sdir }, input, encoding: "utf8" });
  const got = JSON.parse(scli(["get"]).stdout);
  const d1 = got.systems[0].nodes.find(n => n.id === "d1"); d1.name = "Changed by Claude";
  const res = scli(["set"], JSON.stringify(got)); assert.equal(res.status, 0, res.stderr);
  const after = store.load(store.open(path.join(sdir, "pmcl.db"))).systems[0].nodes;
  assert(after.find(n => n.id === "d1").updated, "the changed deliverable has a last updated time");
  assert.equal(after.find(n => n.id === "w1").updated, undefined, "WBS elements are not stamped");
  fs.rmSync(sdir, { recursive: true, force: true });
}

// store: a save replaces everything; nothing from an earlier save is left behind
{
  const f = store.open(path.join(dir, 'replace.db'));
  store.save(f, state());
  const only = { milestones: [], systems: [{ id: 's9', name: 'Only', nodes: [{ id: 'w9', p: '', t: 'w', name: 'Lone' }], baselines: [] }], panes: [], tab: 'wbs', fp: 0 };
  store.save(f, only);
  const expectWithChanges = { ...only, systems: only.systems.map(s => ({ ...s, changes: [] })) }; // the store always gives each system its pending change list
  assert.deepEqual(store.load(f), expectWithChanges, 'second save leaves only the second state');
  f.close();
}
// store: every schema-5 deliverable field round-trips; a cleared field is removed, not kept as an empty value
{
  const f = store.open(path.join(dir, 'fields.db'));
  const full = { id: 'd1', p: '', t: 'd', name: 'Full', note: 'n', ms: 'm1', manager: 'M', preparer: 'P', reviewer: 'R', approver: 'A', evmStart: '2027-01-02', evmFinish: '2027-02-02', plannedStart: '2027-01-05', plannedFinish: '2027-03-01', status: 'On hold' };
  const st = { milestones: MS, systems: [{ id: 's1', name: 'Sys', nodes: [full], baselines: [{ rev: 1, date: 'x', note: '', nodes: [full] }] }], panes: [], tab: 'del', fp: 0 };
  store.save(f, st);
  assert.deepEqual(store.load(f), withChanges(st), 'all deliverable fields and a baseline copy come back');
  assert.equal(JSON.parse(f.prepare("select props from nodes where id='d1'").get().props).status, 'On hold', 'extra fields go to props');
  const { status, ...noStatus } = full;
  store.save(f, { ...st, systems: [{ ...st.systems[0], nodes: [noStatus] }] });
  assert.equal(store.load(f).systems[0].nodes[0].status, undefined, 'a removed field is gone');
  f.close();
}
// store: opening a current-schema db takes no backup; an unknown schema is refused and left alone
{
  const f = path.join(dir, 'current.db');
  const c = store.open(f); store.save(c, state()); c.close();
  const bdir = path.join(dir, 'backups'), count = () => (fs.existsSync(bdir) ? fs.readdirSync(bdir).length : 0);
  const before = count();
  store.open(f).close();
  assert.equal(count(), before, 'no backup on a plain open');
  const future = path.join(dir, 'future.db'), o = new DatabaseSync(future);
  o.exec("create table meta(key text primary key, value text not null); insert into meta values('schema','10')"); o.close();
  assert.throws(() => store.open(future), /Unknown database schema 10/);
  const o2 = new DatabaseSync(future);
  assert.equal(o2.prepare("select value from meta where key='schema'").get().value, '10', 'unknown schema is not changed');
  o2.close();
}
fs.rmSync(dir, { recursive: true, force: true });
// CSV export
assert.equal(toCsv([['a', 'b,c', 'say "hi"'], ['line\nbreak', null, 3]]), '\uFEFFa,"b,c","say ""hi"""\r\n"line\nbreak",,3\r\n', 'CSV quoting, nulls and BOM');
// formula-looking cells are neutralised (#51); quoting still applies; an ordinary negative number is neutralised too (accepted)
assert.equal(toCsv([['=HYPERLINK("x")', '+1', '-5', '@a', '\tb', 'ok']]), '\uFEFF"\'=HYPERLINK(""x"")",\'+1,\'-5,\'@a,\'\tb,ok\r\n', 'formula cells get a leading apostrophe');
assert.equal(toCsv([['plain', 'a=b', 5]]), '\uFEFFplain,a=b,5\r\n', 'a cell that only contains = is left alone');
// an older database is not migrated when migration is not allowed (#20); nothing is written
{
  const ndir = fs.mkdtempSync(path.join(os.tmpdir(), "pmcl-noMig-"));
  const nfile = path.join(ndir, "pmcl.db");
  const ndb = new DatabaseSync(nfile);
  ndb.exec("create table meta(key text primary key, value text not null); create table systems(id text primary key, pos integer not null, name text not null); create table nodes(system_id text not null, id text not null, pos integer not null, parent_id text not null, type text not null, name text not null, note text, ms text, primary key(system_id, id)); create table baselines(system_id text not null, rev integer not null, pos integer not null, date text not null, note text, primary key(system_id, rev)); create table baseline_nodes(system_id text not null, rev integer not null, pos integer not null, id text not null, parent_id text not null, type text not null, name text not null, note text, ms text, primary key(system_id, rev, pos)); insert into meta values('schema','4');");
  ndb.close(); const before = fs.readFileSync(nfile);
  assert.throws(() => store.open(nfile, { allowMigrate: false }), /Migrations run from the live folder/);
  assert.deepEqual(fs.readFileSync(nfile), before, "refused open leaves the file unchanged");
  fs.rmSync(ndir, { recursive: true, force: true });
}
fs.rmSync(dir, { recursive: true, force: true });
// cli.js get/set: a fresh file is accepted; a stale file (data changed after its get) or one without a base is refused (#23)
{
  const cdir = fs.mkdtempSync(path.join(os.tmpdir(), "pmcl-cli-"));
  const cdb = store.open(path.join(cdir, "pmcl.db")); store.save(cdb, state()); cdb.close();
  const cli = (args, input) => require("child_process").spawnSync("node", [path.join(__dirname, "cli.js"), ...args], { env: { ...process.env, PMCL_DATA: cdir }, input, encoding: "utf8" });
  const fresh = cli(["get"]); assert.equal(fresh.status, 0, fresh.stderr);
  const file1 = JSON.parse(fresh.stdout); assert(file1._base, "get records a base");
  const ok1 = cli(["set"], JSON.stringify(file1)); assert.equal(ok1.status, 0, "fresh file accepted: " + ok1.stderr);
  const old = JSON.parse(cli(["get"]).stdout);
  const adb = store.open(path.join(cdir, "pmcl.db")); const cur = store.load(adb); cur.systems[0].nodes.push({ id: "zz9", p: "", t: "w", name: "Changed in the app" }); store.save(adb, cur); adb.close();
  const stale = cli(["set"], JSON.stringify(old)); assert.equal(stale.status, 1, "stale file refused"); assert(/changed after your get/.test(stale.stderr), stale.stderr);
  assert.equal(cli(["set"], JSON.stringify({ ...old, _base: undefined })).status, 1, "file without a base refused");
  fs.rmSync(cdir, { recursive: true, force: true });
}
// validate(): baselines, milestone references, schema-5 deliverable fields, zero systems, missing lists (#30, #41, #48, #57)
{
  const one = (nodes, extra = {}) => ({ milestones: MSS, systems: [{ name: 'S', nodes, baselines: [], ...extra }] });
  const has = (S, re) => validate(S).some(m => re.test(m));
  assert.deepEqual(validate({ milestones: MSS, systems: [] }), ['state needs at least one system'], 'zero systems is refused (#48)');
  assert(has({ systems: [{ name: 'S', baselines: [] }] }, /no nodes list/), 'a system with no nodes list is reported, not thrown (#57)');
  assert(has({ systems: [{ name: 'S', nodes: [], baselines: 'x' }] }, /baselines is not a list/), 'baselines that are not a list are reported');
  const bl = nodes => one([N('w', '', 'w')], { baselines: [{ rev: 1, date: 'x', nodes }] });
  assert(has(bl([{ id: 'x', p: '', t: 'q', name: 'X' }]), /baseline 1: "X" has a bad type/), 'baseline: bad node type (#30)');
  assert(has(bl([N('a', 'missing', 'w')]), /baseline 1: "a" has a missing parent/), 'baseline: orphan');
  assert(has(bl([N('a', 'b', 'w'), N('b', 'a', 'w')]), /cycle/), 'baseline: cycle');
  assert(has(bl([N('d', '', 'd'), N('w', 'd', 'w')]), /under a deliverable/), 'baseline: WBS under a deliverable');
  assert(has(bl([N('a', '', 'w'), N('a', '', 'w')]), /duplicate id/), 'baseline: duplicate id');
  assert(has(one([N('w', '', 'w')], { baselines: [{ rev: 1, date: 'x' }] }), /a baseline has no nodes list/), 'baseline without nodes');
  assert.deepEqual(validate(bl([{ ...N('d', '', 'd'), ms: 'gone' }])), [], 'baseline milestone tags are history and are not checked');
  const dl = props => validate(one([{ ...N('d', '', 'd'), ...props }]));
  assert(dl({ status: 'Bogus' }).some(m => /bad status/.test(m)), 'an unlisted status is refused (#41)');
  assert.deepEqual(dl({ status: 'On hold', plannedStart: '2028-02-29', evmFinish: '2027-12-31' }), [], 'listed status and real dates pass (2028 is a leap year)');
  assert(dl({ plannedStart: '2027-02-30' }).some(m => /bad date/.test(m)), 'an impossible date is refused');
  assert(dl({ plannedStart: '2027-13-45' }).some(m => /bad date/.test(m)), 'an out-of-range month is refused, not thrown');
  assert(dl({ plannedStart: '5 Jan 2027' }).some(m => /bad date/.test(m)), 'a date that is not YYYY-MM-DD is refused');
  assert.deepEqual(dl({ status: '', plannedStart: '', evmStart: undefined }), [], 'blank or absent fields pass');
  assert(validate(one([{ ...N('w', '', 'w'), cam: 5 }])).some(m => /not text/.test(m)), 'a non-text extra field is refused (#41)');
  assert(validate(one([{ ...N('d', '', 'd'), manager: null }])).some(m => /not text/.test(m)), 'a null extra field is refused');
  assert(has(one([{ ...N('d', '', 'd'), ms: 'gone' }]), /milestone that does not exist/), 'a dangling tag in the WBS is refused (#30)');
}
// keepChanges (cli.js set, #42): a file without change lists keeps the stored approved changes; a list in the file wins
{
  const stored = [{ id: 's', changes: [{ item: 'p' }], baselines: [{ rev: 1, changes: [{ item: 'x' }] }, { rev: 2, changes: [{ item: 'y' }] }] }];
  const file = { systems: [{ id: 's', name: 'S', nodes: [N('x', '', 'w')], baselines: [{ rev: 1, nodes: [] }, { rev: 2, nodes: [] }] }] };
  keepChanges(file, stored);
  assert.deepEqual(file.systems[0].baselines.map(b => b.changes), [[{ item: 'x' }], [{ item: 'y' }]], 'approved changes kept by rev');
  assert.deepEqual(file.systems[0].changes, [{ item: 'p' }], 'the stored pending log is kept as the seed');
  assert.deepEqual(pendingOf(file.systems[0], 'T').map(c => [c.kind, c.item]), [['added', 'x']], 'cli set then recomputes the pending log from the data');
  const kept = { systems: [{ id: 's', name: 'S', nodes: [], baselines: [{ rev: 1, nodes: [], changes: [] }], changes: [] }] };
  keepChanges(kept, stored);
  assert.deepEqual(kept.systems[0].baselines[0].changes, [], 'a list in the file (even empty) replaces the stored one');
  const fresh = { systems: [{ id: 'new', name: 'N', nodes: [], baselines: [{ rev: 1, nodes: [] }] }] };
  keepChanges(fresh, stored);
  assert.deepEqual([fresh.systems[0].baselines[0].changes, fresh.systems[0].changes], [[], []], 'a system not stored before starts empty');
}
// store.dataFolder: live and dev folders are siblings under one app-data base (cli.js and mcp-tools.js use it)
assert.equal(path.basename(store.dataFolder('pm-central-lite')), 'pm-central-lite');
assert.equal(path.dirname(store.dataFolder('pm-central-lite')), path.dirname(store.dataFolder('pm-central-lite-dev')), 'live and dev share a base folder');
// store.isInside (#20, #74): any file under the folder, or a link that leads there, is inside; a sibling folder is not
{
  const sd = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-in-')), live = path.join(sd, 'live');
  fs.mkdirSync(path.join(live, 'projects', 'x'), { recursive: true }); fs.mkdirSync(path.join(sd, 'live-dev'));
  const real = path.join(live, 'pmcl.db'); fs.writeFileSync(real, 'x');
  fs.symlinkSync(real, path.join(sd, 'live-dev', 'pmcl.db')); fs.symlinkSync(live, path.join(sd, 'linkdir'));
  assert(store.isInside(real, live), 'the main project');
  assert(store.isInside(path.join(live, 'projects', 'x', 'pmcl.db'), live), 'another project, not yet created');
  assert(store.isInside(path.join(sd, 'live-dev', 'pmcl.db'), live), 'a copy whose db links into the folder');
  assert(store.isInside(path.join(sd, 'linkdir', 'projects', 'x', 'pmcl.db'), live), 'a folder reached through a link');
  assert(!store.isInside(path.join(sd, 'live-dev', 'other.db'), live), 'a sibling folder is not inside');
  fs.rmSync(sd, { recursive: true, force: true });
}
// logic.why(): the reason ok() is built on (the MCP shows it); ok() is exactly why() === null
{
  const base = [N('a', '', 'w'), N('a1', 'a', 'w'), N('d1', 'a', 'd')];
  assert(/cycle/.test(why(base, base[0], 'a1')), 'a node under its own descendant: cycle reason');
  assert(/cycle/.test(why(base, base[0], 'a')), 'a node as its own parent: cycle reason');
  assert(/deliverable cannot have children/.test(why([...base, N('y', '', 'w')], N('y', '', 'w'), 'd1')), 'under a deliverable: reason');
  const chain = [N('c1', '', 'w'), N('c2', 'c1', 'w'), N('c3', 'c2', 'w'), N('c4', 'c3', 'w'), N('c5', 'c4', 'w'), N('c6', 'c5', 'w')], xw = N('x', '', 'w');
  assert(/max 6 levels/.test(why([...chain, xw], xw, 'c6')), 'below level 6: depth reason');
  assert.equal(why([...chain, xw], xw, 'c5'), null, 'exactly level 6 is allowed');
  assert.equal(ok([...chain, xw], xw, 'c5'), true, 'ok() agrees with why()');
}
// store.commitGuarded (cli.js set and the MCP write, #38): a stale base writes nothing; an invalid state writes nothing (GuardError);
// a good write is stamped, backed up and written
{
  const gdir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-guard-'));
  const f = path.join(gdir, 'pmcl.db');
  const g = store.open(f); store.save(g, state());
  const base = store.fingerprint(store.load(g)), before = JSON.stringify(store.load(g));
  assert.equal(store.commitGuarded(g, f, 'stale', () => state(), 'test'), false, 'a stale base is refused');
  assert.equal(JSON.stringify(store.load(g)), before, 'a stale base writes nothing');
  assert.throws(() => store.commitGuarded(g, f, base, S => { S.systems[0].nodes.push({ id: 'zz', p: '', t: 'x', name: 'Bad type' }); return S; }, 'test'),
    e => e instanceof store.GuardError && e.problems.length > 0, 'an invalid state is refused with its problems');
  assert.equal(JSON.stringify(store.load(g)), before, 'an invalid state writes nothing');
  assert.equal(store.commitGuarded(g, f, base, S => { S.systems[0].nodes[0].name = 'Renamed'; return S; }, 'test'), true, 'a good write lands');
  assert.equal(store.load(g).systems[0].nodes[0].name, 'Renamed', 'the renamed node is stored');
  assert(fs.readdirSync(path.join(gdir, 'backups')).length >= 1, 'a backup is taken before the write');
  g.close(); fs.rmSync(gdir, { recursive: true, force: true });
}
// store: refused opens change nothing and take no backup (#32, #36, #56)
{
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-open-'));
  const future = path.join(sdir, 'future.db');
  const o = new DatabaseSync(future); o.exec("create table meta(key text primary key, value text not null); insert into meta values('schema','10')"); o.close();
  const before = fs.readFileSync(future);
  assert.throws(() => store.open(future), /Unknown database schema 10/);
  assert.deepEqual(fs.readFileSync(future), before, 'unknown schema: file unchanged');
  assert(!fs.existsSync(path.join(sdir, 'backups')), 'unknown schema: no backup taken (#32)');
  const v4 = path.join(sdir, 'v4.db'), o4 = new DatabaseSync(v4); o4.exec("create table meta(key text primary key, value text not null); insert into meta values('schema','4')"); o4.close();
  const before4 = fs.readFileSync(v4);
  assert.throws(() => store.open(v4, { allowMigrate: false }), /Migrations run from the live folder/);
  assert.deepEqual(fs.readFileSync(v4), before4, 'refused migration: file unchanged');
  assert(!fs.existsSync(path.join(sdir, 'backups')), 'refused migration: no backup taken');
  fs.rmSync(sdir, { recursive: true, force: true });
}
// store.saveIf (cli.js set and the app save, #38, #55): a stale base is refused; a second writer cannot commit in the middle
{
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-saveif-'));
  const f = path.join(sdir, 'pmcl.db');
  const a = store.open(f); store.save(a, state());
  const other = store.open(f);
  const base = store.fingerprint(store.load(a));
  const changed = state(); changed.systems[0].nodes[0].name = 'Changed elsewhere';
  store.save(other, changed);
  assert.equal(store.saveIf(a, cur => store.fingerprint(cur) === base, () => state()), false, 'stale base refused');
  assert.equal(store.load(a).systems[0].nodes[0].name, 'Changed elsewhere', 'a refused write changes nothing');
  const mine = state(); mine.systems[0].nodes[0].name = 'Mine';
  let blocked = false;
  assert.equal(store.saveIf(a, () => true, () => { try { store.save(other, changed); } catch (e) { blocked = /locked|busy/i.test(e.message); } return mine; }), true);
  assert(blocked, 'a second writer cannot commit while the check and write are in progress');
  assert.equal(store.load(a).systems[0].nodes[0].name, 'Mine', 'the write landed');
  // a reader is refused while another connection holds an exclusive lock (the case main.js must survive, #50)
  const holder = new DatabaseSync(f); holder.exec('begin exclusive');
  assert.throws(() => store.load(a), /locked|busy/i, 'a read during an exclusive lock throws (main.js catches it)');
  holder.exec('rollback'); holder.close();
  assert.equal(store.load(a).systems[0].nodes[0].name, 'Mine', 'the read works again after the lock is released');
  a.close(); other.close();
  fs.rmSync(sdir, { recursive: true, force: true });
}
// WBS view controls: collapse to level N (collapseIds) collapses the WBS elements at level N that have children
{
  const { collapseIds } = require('./logic.js');
  const T = [N('a', '', 'w'), N('a1', 'a', 'w'), N('a1x', 'a1', 'w'), N('a1y', 'a1x', 'd'), N('a2', 'a', 'w'), N('b', '', 'w'), N('bd', 'b', 'd')];
  assert.deepEqual(collapseIds(T, 1).sort(), ['a', 'b'].sort(), 'level 1: top-level elements with children');
  assert.deepEqual(collapseIds(T, 2), ['a1'], 'level 2: a2 has no children so it is not listed');
  assert.deepEqual(collapseIds(T, 3), ['a1x'], 'level 3');
  assert.deepEqual(collapseIds(T, 4), [], 'a level with no elements gives nothing');
  assert.deepEqual(collapseIds(T, 7), [], 'deliverables are never collapsed');
  assert.deepEqual(collapseIds([], 1), [], 'empty system');
}
// store.saveIf writes only the rows that changed (save only changed rows). total_changes() counts rows written by this connection.
{
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-rows-'));
  const f = path.join(sdir, 'pmcl.db');
  const conn = store.open(f);
  const written = () => conn.prepare('select total_changes() n').get().n;
  const save = mut => { const cur = store.load(conn); mut(cur); const before = written(); const r = store.saveIf(conn, () => true, () => cur); return [r, written() - before]; };
  const three = () => ({ milestones: [], systems: [{ id: 's1', name: 'Sys', nodes: [
    { id: 'a', p: '', t: 'w', name: 'A' }, { id: 'b', p: '', t: 'w', name: 'B' }, { id: 'c', p: '', t: 'w', name: 'C' }], changes: [], baselines: [] }] });
  store.save(conn, three());
  // an unchanged state writes nothing
  assert.deepEqual(save(() => {}), [true, 0], 'an unchanged state writes nothing');
  // a rename writes one row
  assert.deepEqual(save(cur => { cur.systems[0].nodes[1].name = 'B2'; }), [true, 1], 'a rename writes one row');
  // an add writes one row
  assert.deepEqual(save(cur => { cur.systems[0].nodes.push({ id: 'd', p: '', t: 'd', name: 'New', ms: undefined }); }), [true, 1], 'an add writes one row');
  // a delete writes one row
  assert.deepEqual(save(cur => { cur.systems[0].nodes = cur.systems[0].nodes.filter(n => n.id !== 'd'); }), [true, 1], 'a delete removes one row');
  // a move: [a,b,c] -> [b,c,a] renumbers the three positions
  assert.deepEqual(save(cur => { const n = cur.systems[0].nodes; cur.systems[0].nodes = [n[1], n[2], n[0]]; }), [true, 3], 'a reorder writes only the rows whose position moved');
  assert.deepEqual(store.load(conn).systems[0].nodes.map(n => n.id), ['b', 'c', 'a'], 'the reorder is stored');
  // a stale base is still refused, and nothing is written
  const base = store.fingerprint(store.load(conn));
  const outside = store.open(f); const o = store.load(outside); o.systems[0].nodes[0].name = 'Outside'; store.save(outside, o); outside.close();
  const beforeStale = written();
  assert.equal(store.saveIf(conn, cur => store.fingerprint(cur) === base, () => three()), false, 'a stale base is refused');
  assert.equal(written(), beforeStale, 'a refused write touches no rows');
  assert.equal(store.load(conn).systems[0].nodes[0].name, 'Outside', 'the outside edit is kept');
  // the row-level save gives the same tables as a full save of the same state
  const target = state(); target.systems[0].nodes[2].name = 'Target';
  target.systems[0].changes.push({ at: '2026-04-01T00:00:00.000Z', item: 'd2', code: '2', name: 'Untagged', kind: 'renamed', field: 'name', old: 'X', new: 'Untagged' });
  const full = store.open(path.join(sdir, 'full.db')); store.save(full, target);
  store.save(conn, three()); // start both from the same plain state
  store.save(full, three());
  store.saveIf(conn, () => true, () => target);
  store.save(full, target);
  const dump = d => Object.fromEntries(['meta', 'systems', 'nodes', 'baselines', 'baseline_nodes', 'changes'].map(t =>
    [t, d.prepare(`select * from ${t}`).all().map(r => JSON.stringify(r)).sort()]));
  assert.deepEqual(dump(conn), dump(full), 'a row-level save leaves the same rows as a full save');
  assert.deepEqual(store.load(conn), store.load(full), 'and loads the same state');
  assert.deepEqual(store.load(conn), withChanges(target), 'which is the state that was saved');
  full.close(); conn.close();
  fs.rmSync(sdir, { recursive: true, force: true });
}
// MCP tool layer (mcp-tools.js): every tool, the refusals, and the guarded write path. Temp copies only, never live data.
{
  const fs = require('fs'), os = require('os'), path = require('path'), store = require('./store.js'), mcp = require('./mcp-tools.js');
  const call = (name, args, ctx) => mcp.callTool(name, args, ctx);
  const okR = r => { assert(r.ok, r.error); return r.result; };
  const dirs = [];
  const fixture = () => ({ milestones: [{ id: 'm1', name: 'Design freeze' }], panes: [], tab: 'wbs', systems: [{ id: 's1', name: 'Sys', baselines: [], nodes: [
    { id: 'w1', p: '', t: 'w', name: 'Root' }, { id: 'w2', p: 'w1', t: 'w', name: 'Two' }, { id: 'w3', p: 'w2', t: 'w', name: 'Three' },
    { id: 'w4', p: 'w3', t: 'w', name: 'Four' }, { id: 'w5', p: 'w4', t: 'w', name: 'Five' }, { id: 'w6', p: 'w5', t: 'w', name: 'Six' },
    { id: 'd1', p: 'w2', t: 'd', name: 'Deliv', ms: 'm1', status: 'Complete', manager: 'Ann' }] }] });
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-mcp-')); dirs.push(dir);
    const file = path.join(dir, 'pmcl.db'), db = store.open(file); store.save(db, fixture()); db.close();
    return { file };
  };
  const readS = ctx => { const db = store.open(ctx.file); try { return store.load(db); } finally { db.close(); } };
  const nodesOf = ctx => readS(ctx).systems[0].nodes;

  // tool list: no delete tool, and each tool has a schema and run()
  assert(!mcp.tools.some(t => /delete|remove/i.test(t.name)), 'no delete tool');
  assert(mcp.tools.every(t => t.name && t.description && t.inputSchema && typeof t.run === 'function'), 'every tool has name, description, schema, run');
  assert(!mcp.DEV_FILE.startsWith(path.join(os.homedir(), 'Library/Application Support/pm-central-lite') + path.sep), 'default data is the dev copy');

  {
    const ctx = setup();
    assert.deepEqual(okR(call('list_systems', {}, ctx)), [{ id: 's1', name: 'Sys', wbsElements: 6, deliverables: 1, baselines: 0, pendingChanges: 0 }], 'list_systems');
    const gs = okR(call('get_system', { system: 'Sys' }, ctx));
    const d1 = gs.tree[0].children[0].children.find(n => n.id === 'd1');
    assert.equal(gs.tree[0].code, '1', 'root code');
    assert.equal(d1.code, '1.1.2', 'deliverable code');
    assert.equal(d1.level, 7, 'deliverable is level 7');
    assert.deepEqual([d1.ms, d1.status, d1.manager, d1.children], ['m1', 'Complete', 'Ann', []], 'deliverable fields');
    assert.equal(okR(call('get_system', { system: 's1' }, ctx)).name, 'Sys', 'get_system by id');
    assert(!call('get_system', { system: 'nope' }, ctx).ok, 'unknown system refused');
    assert(/Missing argument/.test(call('rename', { system: 'Sys' }, ctx).error), 'missing argument refused');
  }
  {
    const ctx = setup();
    const a = okR(call('add_element', { system: 'Sys', parent: 'w1', type: 'WBS', name: 'New' }, ctx));
    assert(/^[a-z0-9]{7}$/.test(a.id), '7-char alphanumeric id');
    assert.equal(a.code, '1.2', 'WBS added under root');
    okR(call('add_element', { system: 'Sys', parent: 'w6', type: 'deliverable', name: 'Leaf' }, ctx));
    assert.equal(nodesOf(ctx).at(-1).t, 'd', 'deliverable under level 6 is allowed');
    assert(/cannot have children/.test(call('add_element', { system: 'Sys', parent: 'd1', type: 'WBS', name: 'x' }, ctx).error), 'add under a deliverable refused');
    assert(/level 6/.test(call('add_element', { system: 'Sys', parent: 'w6', type: 'WBS', name: 'x' }, ctx).error), 'a 7th WBS level refused');
    assert(/milestone that does not exist/.test(call('add_element', { system: 'Sys', parent: '', type: 'deliverable', name: 'x', ms: 'gone' }, ctx).error), 'bad milestone refused');
    assert.equal(nodesOf(ctx).length, 9, 'refused adds wrote nothing');
  }
  {
    const ctx = setup();
    assert(/cycle/.test(call('move', { system: 'Sys', id: 'w1', parent: 'w2' }, ctx).error), 'move into own subtree refused');
    assert(/deliverable/.test(call('move', { system: 'Sys', id: 'w3', parent: 'd1' }, ctx).error), 'move under a deliverable refused');
    const m = okR(call('move', { system: 'Sys', id: 'd1', parent: '', before: 'w1' }, ctx));
    assert.equal(m.code, '1', 'move to root before w1');
    assert.equal(nodesOf(ctx).find(n => n.id === 'w1').p, '', 'w1 is still at the root');
  }
  {
    const ctx = setup();
    assert(/No node nope/.test(call('rename', { system: 'Sys', id: 'nope', name: 'x' }, ctx).error), 'rename of a missing id refused');
    okR(call('rename', { system: 'Sys', id: 'd1', name: 'Renamed' }, ctx));
    const n = nodesOf(ctx);
    assert.equal(n.find(x => x.id === 'd1').name, 'Renamed', 'renamed');
    assert(n.find(x => x.id === 'd1').updated, 'renamed deliverable gets Last updated');
    assert(!n.find(x => x.id === 'w1').updated, 'WBS elements are not stamped');
  }
  {
    const ctx = setup();
    const s1 = okR(call('snap_baseline', { system: 'Sys', note: 'First' }, ctx));
    assert.deepEqual([s1.rev, s1.changes], [1, 0], 'first baseline');
    okR(call('rename', { system: 'Sys', id: 'w1', name: 'Root 2' }, ctx));
    assert.equal(okR(call('list_systems', {}, ctx))[0].pendingChanges, 1, 'the rename is pending');
    const s2 = okR(call('snap_baseline', { system: 'Sys' }, ctx));
    assert.equal(s2.rev, 2, 'second baseline');
    const sys = readS(ctx).systems[0];
    const ch = sys.baselines[1].changes;
    assert(ch.some(c => c.item === 'w1' && c.kind === 'changed' && c.field === 'name' && c.old === 'Root' && c.new === 'Root 2'), 'snap records the rename');
    assert.equal(sys.changes.length, 0, 'the pending list is cleared by approval');
    assert.equal(sys.baselines[1].nodes.find(n => n.id === 'w1').name, 'Root 2', 'baseline holds the approved data');
  }
  {
    // stale fingerprint: the data changes after the read; the write retries once with fresh state and lands
    const ctx = setup();
    const c = { file: ctx.file, beforeCommit: (attempt, db) => { if (attempt === 1) { const st = store.load(db); st.systems[0].name = 'Renamed elsewhere'; store.save(db, st); } } };
    okR(call('add_element', { system: 'Renamed elsewhere', parent: '', type: 'WBS', name: 'After retry' }, c));
    assert(nodesOf(ctx).some(n => n.name === 'After retry'), 'retry wrote with fresh state');
    assert.equal(readS(ctx).systems[0].name, 'Renamed elsewhere', 'the other change is kept');
    // stale both times: a clear error and nothing written
    const ctx2 = setup();
    const c2 = { file: ctx2.file, beforeCommit: (attempt, db) => { const st = store.load(db); st.systems[0].name = 'Sys ' + attempt; store.save(db, st); } };
    const r = call('rename', { system: 's1', id: 'w1', name: 'Should not land' }, c2);
    assert(!r.ok && /changed while this write was running, so nothing was written/.test(r.error), 'clear error after a second stale write');
    assert.equal(nodesOf(ctx2).find(n => n.id === 'w1').name, 'Root', 'nothing written');
  }
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
}
{ // data files: schemaVersion, migration runner, newer files refused
  const { FILE_SCHEMA, readFile, writeFile } = require('./logic.js');
  const st = { systems: [{ id: 's', name: 'S', nodes: [] }], milestones: [] };
  assert.deepEqual(readFile(writeFile(st)), st, 'round trip drops schemaVersion');
  assert.equal(JSON.parse(writeFile(st)).schemaVersion, FILE_SCHEMA);
  assert.deepEqual(readFile(JSON.stringify(st)), st, 'a file with no schemaVersion is current');
  assert.throws(() => readFile(writeFile(st, FILE_SCHEMA + 1)), /schema 10.*up to schema 9/, 'newer file refused, both versions named');
  assert.throws(() => readFile('nope'), /not a JSON/);
  assert.throws(() => readFile('[]'), /not PM-Central/);
  assert.throws(() => readFile(writeFile(st, 0)), /bad schemaVersion/);
  const mig = { 6: S => ({ ...S, milestones: S.milestones.map(m => ({ ...m, name: m.title })) }), 7: S => ({ ...S, v8: true }) };
  const old = { ...st, milestones: [{ id: 'm', title: 'T' }] };
  assert.deepEqual(readFile(writeFile(old, 6), 8, mig), { ...st, milestones: [{ id: 'm', title: 'T', name: 'T' }], v8: true }, 'runner applies each step in order');
  assert.throws(() => readFile(writeFile(old, 5), 8, mig), /No migration from schema 5/, 'a gap in the chain is an error');
  { // export and import helpers
    const { exportText, countsOf, lastChangeAt } = require('./logic.js');
    const sy = { id: 's', name: 'S', nodes: [N('w', '', 'w'), N('d', 'w', 'd'), N('d2', 'w', 'd')], baselines: [{ rev: 1, date: '2026-01-02T00:00:00Z', nodes: [], changes: [{ at: '2026-01-03T00:00:00Z' }] }], changes: [{ at: '2026-01-05T00:00:00Z' }] };
    const P = { systems: [sy], milestones: [{ id: 'm', name: 'M' }], panes: [{}], tab: 'wbs' };
    assert.deepEqual(countsOf(P), { systems: 1, elements: 1, deliverables: 2, baselines: 1 });
    const ex = JSON.parse(exportText(P, '2026-02-01T00:00:00Z'));
    assert(!('panes' in ex) && !('tab' in ex), 'screen layout is not exported');
    assert.deepEqual(readFile(exportText(P, 'x')), { milestones: P.milestones, systems: P.systems }, 'export reads back, exportedAt stripped');
    assert.equal(lastChangeAt(P), '2026-01-05T00:00:00Z');
    const Q = { ...P, orgs: [{ id: 'o1', name: 'Engineering' }], systems: [{ ...sy, people: [{ id: 'p1', name: 'Ann', org: 'o1' }] }] }; // #62: organizations travel with the export
    const back = readFile(exportText(Q, 'x'));
    assert.deepEqual(back.orgs, Q.orgs); assert.deepEqual(validate(back), [], 'an exported project with people in organizations imports cleanly');
    assert.equal(lastChangeAt({ systems: [{ nodes: [] }] }), '', 'no history means no changes seen');
  }
}
{ // Overview tab: filters, status counts, not updated recently, upcoming, overdue
  const { ovItems, ovCounts, ovStale, ovUpcoming, isOverdue, addDays } = require('./logic.js');
  const D = (id, p, extra) => ({ id, p, t: 'd', name: id, ...extra });
  const s1 = { id: 's1', name: 'Alpha', baselines: [], nodes: [N('a', '', 'w'), N('a1', 'a', 'w'), N('a2', 'a', 'w'),
    D('d1', 'a1', { ms: 'm1', status: 'Complete', plannedFinish: '2026-01-01' }), D('d2', 'a1', { ms: 'm1', status: 'In progress', updated: '2026-03-01T00:00:00Z', plannedFinish: '2026-01-10' }),
    D('d3', 'a2', { updated: '2026-01-01T00:00:00Z', plannedFinish: '2026-02-05' }), D('d4', 'a', { status: 'On hold', plannedFinish: '2026-04-01' })] };
  const s2 = { id: 's2', name: 'Beta', baselines: [], nodes: [N('b', '', 'w'), D('e1', 'b', { ms: 'm1', status: 'Not started' })] };
  const S = { systems: [s1, s2], milestones: [{ id: 'm1', name: 'M1' }] };
  assert.equal(ovItems(S).length, 5, 'all deliverables of all systems');
  assert.deepEqual(ovItems(S, { ms: 'm1' }).map(x => x.n.id), ['d1', 'd2', 'e1'], 'one milestone');
  assert.deepEqual(ovItems(S, { ms: 'none' }).map(x => x.n.id), ['d3', 'd4'], 'no milestone');
  assert.deepEqual(ovItems(S, { sys: 's1', l1: 'a' }).map(x => x.n.id), ['d1', 'd2', 'd3', 'd4'], 'system and level 1');
  assert.equal(ovItems(S).find(x => x.n.id === 'e1').l1Name, '1 b', 'the level-1 element it sits under');
  const [all] = ovCounts(ovItems(S));
  assert.deepEqual([all.counts.Complete, all.counts['In progress'], all.counts['Not started'], all.counts['On hold'], all.total], [1, 1, 2, 1, 5], 'no status counts as Not started');
  assert(!('Not set' in all.counts), 'there is no Not set bucket');
  assert.deepEqual(ovCounts(ovItems(S), 'sys').map(r => [r.label, r.total]), [['Alpha', 4], ['Beta', 1]]);
  assert.deepEqual(ovCounts(ovItems(S, { sys: 's1' }), 'l1').map(r => r.label), ['Alpha · 1 a']);
  assert.deepEqual(ovCounts([]).map(r => r.total), [0], 'the counts view always has its row');
  const thu = new Date(2026, 2, 5, 12).getTime(), mon = new Date(2026, 2, 2, 0, 0, 1).toISOString(); // Thursday 5 March; that week starts Monday 2 March
  assert.deepEqual(ovStale(ovItems(S), thu).map(x => x.n.id), ['d4', 'e1', 'd3', 'd2'], 'open, not updated this calendar week (d2 on Sunday 1 March is last week); never updated first, then oldest');
  { const T = structuredClone(S); T.systems[0].nodes.find(n => n.id === 'd2').updated = mon;
    assert(!ovStale(ovItems(T), thu).some(x => x.n.id === 'd2'), 'updated on Monday of this week: not listed'); }
  assert.equal(ovStale(Array.from({ length: 20 }, (_, i) => ({ n: { id: 'x' + i } }))).length, 16, 'the 16 oldest');
  { // Overview alerts: red and yellow counts per box
    const { ovAlerts, dueLv, daysSince, ageLv } = require('./logic.js');
    assert.deepEqual(['2026-01-19', '2026-01-20', '2026-01-27', '2026-01-28', ''].map(d => dueLv(d, '2026-01-20')), ['r', 'y', 'y', '', ''], 'past red, within 7 days yellow');
    const now = Date.parse('2026-03-31T00:00:00Z');
    assert.deepEqual([daysSince('2026-01-30T00:00:00Z', now), daysSince(undefined, now)], [60, null]);
    assert.deepEqual([29, 28, 14, 13, 0, null].map(ageLv), ['r', 'y', 'y', '', '', 'r'], 'over 4 weeks (or never) red, 2-4 weeks yellow, below 2 weeks no colour');
    const con = [{ date: '2026-01-10' }, { date: '2026-01-22' }, { date: '2026-02-15', flag: true }, { date: '2026-02-15' }];
    assert.deepEqual(ovAlerts(ovItems(S), con, '2026-01-20', now), { wbs: [1, 1], D: { overdue: 1, clash: 0, soon: 0, hold: 1 }, con: [1, 2], stale: [4, 0] },
      'wbs: d2 overdue (red), d4 on hold (yellow); con: one late, one due soon, one after WBS finish; stale: d3 89 d, d2 30 d, d4 and e1 never updated: all red');
  }
  assert.equal(ovStale(ovItems(S), 2).length, 2);
  assert.equal(addDays('2026-01-25', 10), '2026-02-04');
  const up = ovUpcoming(ovItems(S), '2026-01-20');
  assert.deepEqual(up.map(e => [e.item.n.id, e.overdue]), [['d2', true], ['d3', false]], 'overdue first; Complete and outside 30 days left out');
  assert(isOverdue(s1.nodes[4], '2026-01-20') && !isOverdue(s1.nodes[3], '2026-01-20') && !isOverdue(s1.nodes[5], '2026-01-20'), 'overdue: past planned finish and not Complete');
}
{ // contracts: next report due, the after-WBS flag, Overview upcoming contract items
  const { nextReport, contractAfterWbs, ovContractUpcoming } = require('./logic.js');
  assert.equal(nextReport({ freq: 'Monthly', lastReport: '2026-01-31' }), '2026-02-28', 'month end is clamped');
  assert.equal(nextReport({ freq: 'Quarterly', start: '2026-01-15' }), '2026-04-15', 'no report yet: from the start date');
  assert.equal(nextReport({ freq: 'Biweekly', lastReport: '2026-12-25' }), '2027-01-08');
  assert.equal(nextReport({ freq: 'Annually', lastReport: '2024-02-29' }), '2025-02-28');
  assert.equal(nextReport({ freq: 'As required', lastReport: '2026-01-01' }), '', 'As required has no due date');
  assert.equal(nextReport({ freq: 'Monthly' }), '', 'no date known');
  const byId = { a: { id: 'a', plannedFinish: '2026-03-01' }, b: { id: 'b', plannedFinish: '2026-03-20' }, c: { id: 'c' } };
  assert.deepEqual(contractAfterWbs({ due: '2026-03-15', links: ['a', 'b', 'c', 'gone'] }, byId).map(n => n.id), ['a'], 'flag only when the contracted date is after the WBS finish');
  assert.deepEqual(contractAfterWbs({ links: ['a'] }, byId), [], 'no contracted date, no flag');
  const sys = { id: 's', name: 'S', baselines: [], nodes: [N('w', '', 'w'), { id: 'd', p: 'w', t: 'd', name: 'D', plannedFinish: '2026-01-05' }], contracts: [
    { id: 'c1', number: 'C-1', name: 'Alpha', pm: 'Pat', freq: 'Monthly', lastReport: '2025-12-25', items: [
      { id: 'i1', name: 'Due soon', due: '2026-01-10', links: ['d'] }, { id: 'i2', name: 'Late', due: '2026-01-01' }, { id: 'i3', name: 'Done', due: '2026-01-02', done: '2026-01-02' }, { id: 'i4', name: 'Far', due: '2026-06-01' }] },
    { id: 'c2', name: 'Closed one', status: 'Closed', freq: 'Weekly', lastReport: '2026-01-01', items: [{ id: 'j', due: '2026-01-03' }] }] };
  const up = ovContractUpcoming({ systems: [sys] }, {}, '2026-01-05');
  assert.deepEqual(up.map(e => [e.type, e.label, e.overdue, !!e.flag]), [
    ['contract', 'C-1 Alpha: Due soon', false, true], ['contract', 'C-1 Alpha: Late', true, false], ['report', 'C-1 Alpha: Monthly report', false, false]],
    'delivered, far-off and closed-contract items are left out; the flag rides along');
  assert.equal(ovContractUpcoming({ systems: [sys] }, { sys: 'other' }, '2026-01-05').length, 0, 'system filter');
  assert.deepEqual(validate({ milestones: [], systems: [{ ...sys, contracts: [{ id: 'c', items: [{ id: 'i', done: 'soon' }] }] }] }).filter(m => /delivered date/.test(m)).length, 1);
}
{ // critical path: working days, schedule (finish-to-start), float, fixed items, apply, actual-date stamps, milestone forecast
  const { addWork, workBetween, schedule, applySchedule, stampActuals, msForecast } = require('./logic.js');
  assert.equal(addWork('2027-01-08', 1), '2027-01-11', 'Friday + 1 working day = Monday');
  assert.equal(addWork('2027-01-09', 0), '2027-01-11', 'a Saturday start rolls to Monday');
  assert.equal(addWork('2027-01-11', -1), '2027-01-08');
  assert.equal(workBetween('2027-01-08', '2027-01-12'), 2, 'Mon and Tue');
  const d = (id, x = {}) => ({ id, p: '', t: 'd', name: id, ...x });
  const mk = () => ({ id: 's', name: 'S', baselines: [], cp: { start: '2027-01-04', links: [['a', 'c'], ['b', 'c'], ['b', 'e']] },
    nodes: [d('a', { dur: '5' }), d('b', { dur: '3' }), d('c', { dur: '2', ms: 'm' }), d('e', { dur: '2' }), d('x')] });
  let s = mk(), sc = schedule(s);
  assert.deepEqual([sc.es.a, sc.ef.a, sc.es.b, sc.ef.b, sc.es.c, sc.ef.c, sc.es.e, sc.ef.e], ['2027-01-04', '2027-01-08', '2027-01-04', '2027-01-06', '2027-01-11', '2027-01-12', '2027-01-07', '2027-01-08']);
  assert.equal(sc.end, '2027-01-12');
  assert.deepEqual([sc.fl.a, sc.fl.b, sc.fl.c, sc.fl.e], [0, 2, 0, 2]);
  assert.deepEqual([...sc.crit].sort(), ['a', 'c']);
  assert.equal(sc.ef.x, null, 'no duration and no dates: not scheduled');
  assert.equal(applySchedule(s), 4); assert.equal(s.nodes[2].plannedFinish, '2027-01-12'); assert.equal(applySchedule(s), 0, 'stable');
  s = mk(); Object.assign(s.nodes[0], { status: 'In progress', actualStart: '2027-01-06' }); sc = schedule(s);
  assert.deepEqual([sc.ef.a, sc.es.c], ['2027-01-12', '2027-01-13'], 'in progress: holds its actual start');
  s = mk(); Object.assign(s.nodes[1], { status: 'Complete', plannedStart: '2026-12-01', plannedFinish: '2026-12-02', actualFinish: '2027-01-11' }); applySchedule(s);
  assert.equal(s.nodes[1].plannedFinish, '2026-12-02', 'Complete: planned dates locked');
  assert.equal(schedule(s).es.c, '2027-01-12', 'successors chain off the actual finish');
  s = mk(); s.cp.links.push(['c', 'a']); schedule(s); // a loop does not hang
  s = mk(); delete s.cp.start; assert.equal(schedule(s).ef.a, null, 'no project start and no typed start: not scheduled');
  { // #68: a deliverable with no duration and no links (level of effort) neither sets the finish nor is critical
    s = mk(); Object.assign(s.nodes[4], { plannedStart: '2027-01-04', plannedFinish: '2027-06-30' }); sc = schedule(s);
    assert.equal(sc.end, '2027-01-12', 'the finish ignores the level-of-effort item');
    assert.deepEqual([...sc.crit].sort(), ['a', 'c'], 'it is not critical, and the real chain still is');
    assert.deepEqual([sc.es.x, sc.ef.x, sc.fl.x], ['2027-01-04', '2027-06-30', undefined], 'still drawn from its typed dates, no float');
    assert.equal(sc.fl.b, 2, 'others keep their float');
  }
  { // #65: a chain of more than MAX_CHAIN linked deliverables is refused (validate, linkProblem); chainLen never recurses
    const { MAX_CHAIN, chainLen, chainProblem, linkProblem } = require('./logic.js');
    const chain = n => Array.from({ length: n - 1 }, (_, i) => ['n' + i, 'n' + (i + 1)]);
    assert.equal(MAX_CHAIN, 250);
    assert.equal(chainLen(chain(250)), 250); assert.equal(chainLen(chain(251)), 251); assert.equal(chainLen(chain(100000)), 100000, 'no stack overflow');
    assert.equal(chainLen([]), 0); assert.equal(chainLen([['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd']]), 3, 'branches count the longest way');
    assert.equal(chainLen([['a', 'b'], ['b', 'a']]), 0, 'a loop is not a chain');
    assert.equal(chainProblem(chain(250)), ''); assert(chainProblem(chain(251)));
    const sys = n => ({ id: 's', name: 'S', baselines: [], cp: { start: '2027-01-04', links: chain(n) }, nodes: Array.from({ length: n }, (_, i) => d('n' + i, { dur: '1' })) });
    assert.deepEqual(validate({ systems: [sys(250)] }), [], '250 linked is allowed');
    assert(validate({ systems: [sys(251)] }).some(m => /chain of more than 250/.test(m)), '251 is refused');
    assert.equal(schedule(sys(250)).ef.n249, addWork('2027-01-04', 249), 'a 250 chain schedules');
    const L = chain(250);
    assert(/own predecessor/.test(linkProblem(L, 'n3', 'n3')) && /already/.test(linkProblem(L, 'n0', 'n1')) && /loop/.test(linkProblem(L, 'n249', 'n0')));
    assert(/more than 250/.test(linkProblem(L, 'new', 'n0')), 'adding one in front makes 251');
    assert.equal(linkProblem(L, 'n0', 'n2'), '', 'a shortcut inside the chain is fine');
  }
  const prev = [mk()], next = [mk()];
  next[0].nodes[0].status = 'In progress'; Object.assign(next[0].nodes[1], { status: 'Complete', plannedStart: '2026-12-01' }); next[0].nodes[3].status = 'Complete';
  stampActuals(prev, next, '2027-01-05');
  assert.deepEqual([next[0].nodes[0].actualStart, next[0].nodes[0].actualFinish], ['2027-01-05', undefined]);
  assert.deepEqual([next[0].nodes[1].actualStart, next[0].nodes[1].actualFinish], ['2026-12-01', '2027-01-05'], 'straight to Complete: a past planned start');
  const back = JSON.parse(JSON.stringify(next)); back[0].nodes[1].status = 'In progress'; stampActuals(next, back, '2027-01-06');
  assert.equal(back[0].nodes[1].actualFinish, undefined, 'reopened: actual finish cleared'); assert.equal(back[0].nodes[1].actualStart, '2026-12-01');
  s = mk(); applySchedule(s);
  assert.deepEqual(msForecast({ systems: [s] }, { id: 'm', target: '2027-01-08' }), { forecast: '2027-01-12', late: true, days: 4 });
  assert.equal(msForecast({ systems: [s] }, { id: 'm' }).late, false, 'no target, never late');
  const v = validate({ milestones: [{ id: 'm', name: 'M', target: 'soon' }], systems: [{ ...mk(), cp: { start: 'x' }, nodes: [d('a', { dur: '2.5' })] }] }).join('\n');
  assert(/bad duration/.test(v) && /bad project start/.test(v) && /bad target date/.test(v), v);
}
// Electron's preload defines window.api; a top-level `const/let/var api` in the page is a SyntaxError next to it and leaves the window blank.
assert(!/^\s*(const|let|var|function)\s+api\b/m.test(require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8')), 'index.html must not declare a top-level `api`');
{ // the demo project (samples/demo-project.json) imports cleanly and its planned dates already match the logic
  const { readFile, validate, applySchedule } = require('./logic.js'), J = readFile(require('fs').readFileSync(require('path').join(__dirname, 'samples', 'demo-project.json'), 'utf8'));
  assert.deepEqual(validate(J), []); assert.equal(J.systems.length, 1); assert.equal(applySchedule(J.systems[0]), 0, 'demo schedule is current');
  const { planSchedule, planPending, oppSet } = require('./logic.js'), P = J.plan, sc = planSchedule(P);
  assert.deepEqual(sc.issues, {}, 'every row of the demo Level 1 and 2 schedule has dates');
  assert.equal(P.baselines.length, 1); assert(planPending(P).length, 'changes are pending against the schedule baseline');
  assert.deepEqual([...new Set(P.opps.map(o => o.status))].sort(), ['Approved', 'Idea', 'Mitigated', 'Mitigating', 'Open', 'Rejected', 'Under review']);
  assert.deepEqual([...new Set(P.opps.map(o => o.decideSource))].sort(), ['act', 'date', 'file']);
  for (const k of ['a', 'b']) { const r = oppSet(P, P.sets[k], sc); assert.deepEqual(r.problems, []); }
  assert(oppSet(P, P.sets.a, sc).gain.finish > 0, 'set A finishes sooner');
}
{ // Level 1 and 2 schedule engine. 2027-01-04 is a Monday.
  const { planCalendar, planSchedule, planDays, tieProblem, overConstraint } = require('./logic.js');
  const cal = planCalendar([{ date: '2027-01-18', name: 'Holiday' }, '2027-01-02']); // a weekend holiday changes nothing
  assert.equal(cal.date(cal.at('2027-01-09')), '2027-01-11', 'on or after a Saturday');
  assert.equal(cal.date(cal.upTo('2027-01-09')), '2027-01-08', 'on or before a Saturday');
  assert.equal(cal.date(cal.at('2027-01-15') + 1), '2027-01-19', 'the holiday is skipped');
  assert.equal(planDays(cal, '2027-01-15', '2027-01-22'), 4); assert.equal(planDays(cal, '2027-01-22', '2027-01-15'), -4);
  for (let i = cal.at('2026-12-01'), d = '2026-12-01', n = 0; n < 400; n++, d = require('./logic.js').addDays(d, 1)) { // numbering agrees with a day-by-day walk
    if (require('./logic.js').isWork(d) && d !== '2027-01-18') { assert.equal(cal.date(i), d); assert.equal(cal.at(d), i); assert.equal(cal.upTo(d), i); i++; }
  }
  const A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o }), T = (from, to, type = 'FS', lag = 0) => ({ id: from + to, from, to, type, lag });
  const run = (acts, ties = [], holidays = []) => planSchedule({ acts, ties, holidays });
  const at = (r, id) => r.dates[id] && `${r.dates[id].start} ${r.dates[id].finish} ${r.dates[id].dur}`;
  // any two of start, finish, duration
  let r = run([A('a', { start: '2027-01-04', dur: '10' }), A('b', { finish: '2027-01-15', dur: '10' }), A('c', { start: '2027-01-04', finish: '2027-01-15' })]);
  for (const id of 'abc') assert.equal(at(r, id), '2027-01-04 2027-01-15 10', id);
  // FS, SS, FF with lag, both signs
  const a = A('a', { start: '2027-01-04', dur: '5' }), b = A('b', { dur: '3' });
  const tie = (type, lag, hol) => at(run([a, b], [T('a', 'b', type, lag)], hol), 'b');
  assert.equal(tie('FS', 0), '2027-01-11 2027-01-13 3', 'FS: next working day');
  assert.equal(tie('FS', 2), '2027-01-13 2027-01-15 3');
  assert.equal(tie('FS', -1), '2027-01-08 2027-01-12 3', 'negative lag overlaps');
  assert.equal(tie('SS', 0), '2027-01-04 2027-01-06 3');
  assert.equal(tie('SS', 2), '2027-01-06 2027-01-08 3');
  assert.equal(tie('FF', 0), '2027-01-06 2027-01-08 3', 'FF: finishes together');
  assert.equal(tie('FF', 1), '2027-01-07 2027-01-11 3');
  assert.equal(tie('FS', 0, ['2027-01-11']), '2027-01-12 2027-01-14 3', 'holiday');
  // the latest of several predecessors wins
  r = run([a, A('x', { start: '2027-01-04', dur: '10' }), b], [T('a', 'b'), T('x', 'b')]);
  assert.equal(at(r, 'b'), '2027-01-18 2027-01-20 3');
  // milestones: typed, or driven; a driven one adds no day to a chain
  r = run([a, A('m', { kind: 'ms' }), b, A('n', { kind: 'ms', start: '2027-02-01' }), A('c', { dur: '1' })], [T('a', 'm'), T('m', 'b'), T('n', 'c')]);
  assert.equal(at(r, 'm'), '2027-01-08 2027-01-08 0'); assert.equal(at(r, 'b'), '2027-01-11 2027-01-13 3'); assert.equal(at(r, 'c'), '2027-02-02 2027-02-02 1');
  // summary rows come from what is under them
  r = run([A('s'), A('s2', { p: 's' }), { ...a, p: 's2' }, { ...A('x', { start: '2027-01-11', dur: '5' }), p: 's' }, A('empty', { p: 's' })]);
  assert.equal(at(r, 's'), '2027-01-04 2027-01-15 10'); assert.equal(r.dates.s.summary, true); assert.equal(at(r, 's2'), '2027-01-04 2027-01-08 5');
  assert.equal(r.issues.empty.kind, 'missing'); assert.deepEqual([r.start, r.finish], ['2027-01-04', '2027-01-15']);
  // missing information: flagged, no bar, and so is what waits on it
  r = run([A('a', { start: '2027-01-04' }), b, A('c'), A('m', { kind: 'ms' })], [T('a', 'b'), T('b', 'c')]);
  assert.deepEqual(r.dates, {}); assert.match(r.issues.a.msg, /two of/); assert.match(r.issues.b.msg, /Waiting on/); assert(r.issues.c && r.issues.m);
  // blocked entries
  assert.match(overConstraint({ start: '2027-01-04', finish: '2027-01-08', dur: '5' }, false, false), /not all three/);
  assert.match(overConstraint({ start: '2027-01-04', dur: '5' }, false, true), /duration only/);
  assert.match(overConstraint({ dur: '5' }, true, false), /rows under/);
  assert.match(overConstraint({ kind: 'ms', dur: '5' }, false, false), /one date/);
  assert.match(overConstraint({ kind: 'ms', start: '2027-01-04' }, false, true), /driven/);
  assert.equal(overConstraint({ dur: '5' }, false, true), null);
  r = run([a, A('b', { start: '2027-01-04', dur: '3' })], [T('a', 'b')]);
  assert.equal(r.issues.b.kind, 'blocked'); assert.equal(r.dates.b, undefined);
  r = run([A('z', { start: '2027-01-08', finish: '2027-01-04' })]); assert.equal(r.issues.z.kind, 'blocked');
  // ties: loops, parents, doubles and self are refused
  const plan = { acts: [A('a'), A('b'), A('c'), A('s'), A('k', { p: 's' })], ties: [T('a', 'b'), T('b', 'c')] };
  assert.match(tieProblem(plan, 'c', 'a'), /loop/); assert.match(tieProblem(plan, 'a', 'a'), /itself/); assert.match(tieProblem(plan, 's', 'a'), /no rows under/);
  assert.match(tieProblem(plan, 'a', 'b'), /already/); assert.match(tieProblem(plan, 'a', 'zz'), /does not exist/); assert.match(tieProblem(plan, 'a', 'c', 'SF'), /FS, SS or FF/);
  assert.equal(tieProblem(plan, 'a', 'c'), null); assert.equal(tieProblem(plan, 'a', 'b', 'SS', 'ab'), null, 'editing a tie ignores itself');
  r = run(plan.acts, [...plan.ties, T('c', 'a')]); assert.match(r.issues.a.msg, /loop/); assert.equal(r.dates.c, undefined);
  // a long chain does not overflow the stack, and is quick
  const many = [A('n0', { start: '2027-01-04', dur: '1' })], link = [];
  for (let i = 1; i < 20000; i++) { many.push(A('n' + i, { dur: '1' })); link.push(T('n' + (i - 1), 'n' + i)); }
  const t0 = Date.now(); r = run(many, link); assert(r.dates.n19999, 'last of the chain is dated'); assert(Date.now() - t0 < 3000, 'chain of 20,000 in under 3 s');
}
{ // schedule data (schema 8): migration from 7, round trip, validation, export
  const fs = require('fs'), os = require('os'), path = require('path'), { DatabaseSync } = require('node:sqlite'), store = require('./store.js');
  const L = require('./logic.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-plan-')), file = path.join(dir, 'pmcl.db');
  const S = { milestones: [], systems: [{ id: 's1', name: 'S', nodes: [], baselines: [], changes: [] }] };
  let db = store.open(file); store.save(db, S); db.exec("update meta set value='7' where key='schema'"); db.close();
  assert.throws(() => store.open(file, { allowMigrate: false }), /schema 7; the code expects 9/);
  assert(!fs.existsSync(path.join(dir, 'backups')), 'refused: no backup');
  db = store.open(file);
  assert.equal(db.prepare("select value from meta where key='schema'").get().value, '9');
  assert.equal(fs.readdirSync(path.join(dir, 'backups')).length, 1, 'backed up before the migration');
  assert.deepEqual(store.load(db), S, 'schema 7 data reads back the same, with no schedule yet');
  const plan = { ...L.emptyPlan(), holidays: [{ date: '2027-01-18', name: 'Holiday' }],
    acts: [{ id: 'act0001', p: '', name: 'Unit 1', kind: 'bar', level: 1 }, { id: 'act0002', p: 'act0001', name: 'Found', kind: 'bar', level: 2, start: '2027-01-04', dur: '10' }, { id: 'act0003', p: '', name: 'Done', kind: 'ms', level: 1 }],
    ties: [{ id: 'tie0001', from: 'act0002', to: 'act0003', type: 'FS', lag: 0 }],
    opps: [{ id: 'opp0001', name: 'Night shift', status: 'Idea', cost: 50000, risks: [{ id: 'rsk0001', desc: 'Fatigue', likelihoodPct: 40, impact: 'Medium', costLow: 10000, costHigh: 50000 }], changes: [{ op: 'dur', act: 'act0002', dur: '8' }] }] };
  store.save(db, { ...S, plan }); db.close();
  db = store.open(file); assert.deepEqual(store.load(db).plan, plan, 'the schedule survives a restart'); db.close();
  assert.deepEqual(L.validate({ ...S, plan }), []);
  const out = L.readFile(L.exportText({ ...S, plan }, '2027-01-01T00:00:00Z'));
  assert.deepEqual(out.plan, plan, 'export and import keep the schedule');
  assert.equal(L.countsOf(out).activities, 3);
  const bad = change => { const p = JSON.parse(JSON.stringify(plan)); change(p); return L.validate({ ...S, plan: p }).join('\n'); };
  assert.match(bad(p => { p.acts[1].finish = '2027-01-15'; }), /not all three/);
  assert.match(bad(p => { p.acts[0].start = '2027-01-04'; }), /rows under/);
  assert.match(bad(p => { p.acts[2].start = '2027-01-04'; }), /driven/);
  assert.match(bad(p => { p.acts[1].start = '2027-13-01'; }), /bad start date/);
  assert.match(bad(p => { p.acts[1].dur = '2.5'; }), /bad duration/);
  assert.match(bad(p => { p.acts[1].p = 'nope'; }), /missing parent/);
  assert.match(bad(p => { p.acts[0].p = 'act0002'; }), /cycle/);
  assert.match(bad(p => { p.ties[0].to = 'gone'; }), /does not exist/);
  assert.match(bad(p => { p.acts[2].kind = 'bar'; p.acts[2].dur = '1'; p.ties.push({ id: 't2', from: 'act0003', to: 'act0002', type: 'FS', lag: 0 }); delete p.acts[1].start; }), /loop/);
  assert.match(bad(p => { p.opps[0].risks[0].likelihoodPct = 140; }), /0 to 100/);
  assert.match(bad(p => { p.opps[0].risks[0].costLow = 90000; }), /low above high/);
  assert.match(bad(p => { p.opps[0].status = 'Maybe'; }), /bad status/);
  assert.match(bad(p => { p.holidays[0].date = 'x'; }), /holiday/);
  assert.match(bad(p => { p.acts = 5; }), /malformed/);
  fs.rmSync(dir, { recursive: true, force: true });
}
{ // opportunities: preview, combine, conflict, approve and take back, decide-by, risk totals, schedule files
  const L = require('./logic.js');
  const A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o }), T = (from, to, type = 'FS', lag = 0) => ({ id: from + to, from, to, type, lag });
  // two parallel chains of 10 days into c: saving on one alone gains nothing
  const plan = { ...L.emptyPlan(), acts: [A('s', { kind: 'ms', start: '2027-01-04' }), A('a', { dur: '10' }), A('b', { dur: '10' }), A('c', { dur: '5' }), A('end', { kind: 'ms' })],
    ties: [T('s', 'a'), T('s', 'b'), T('a', 'c'), T('b', 'c'), T('c', 'end')] };
  const O = (id, changes, o = {}) => ({ id, name: id, status: 'Idea', changes, ...o });
  plan.opps = [O('oa', [{ op: 'dur', act: 'a', dur: '5' }], { cost: 100 }), O('ob', [{ op: 'dur', act: 'b', dur: '5' }], { cost: 200 }), O('oc', [{ op: 'dur', act: 'c', dur: '2' }]),
    O('oa2', [{ op: 'dur', act: 'a', dur: '8' }]), O('del', [{ op: 'actDel', act: 'a' }]), O('add', [{ op: 'actAdd', act: A('x', { dur: '20' }), ties: [T('c', 'x'), T('x', 'end')] }])];
  const before = JSON.stringify(plan), base = L.planSchedule(plan), gain = ids => L.oppSet(plan, ids).gain.finish;
  assert.equal(gain(['oa']), 0); assert.equal(gain(['ob']), 0); assert.equal(gain(['oa', 'ob']), 5, 'the pair gains, though neither does alone');
  assert.equal(gain(['oc']), 3); assert.equal(gain(['oa', 'ob', 'oc']), 8, 'worked out together'); assert.equal(gain(['add']), -20, 'added work loses days');
  assert.equal(JSON.stringify(plan), before, 'preview leaves the schedule alone');
  assert.equal(L.oppSet(plan, ['oa', 'ob']).cost, 300);
  assert(L.oppConflict(plan, plan.opps[0], plan.opps[3]), 'same duration'); assert(L.oppConflict(plan, plan.opps[0], plan.opps[4]), 'removes what the other changes');
  assert(!L.oppConflict(plan, plan.opps[0], plan.opps[1]));
  assert.equal(L.applyOpps(plan, [plan.opps[4]]).problems.length, 0, 'c still has b');
  assert.match(L.applyOpps({ ...plan, ties: [T('a', 'c')] }, [plan.opps[4]]).problems[0], /without logic or dates/);
  // typed start and finish: a new duration keeps the start
  const typed = { ...L.emptyPlan(), acts: [A('t', { start: '2027-01-04', finish: '2027-01-15' })] };
  assert.equal(L.planSchedule(L.applyOpps(typed, [O('o', [{ op: 'dur', act: 't', dur: '5' }])]).plan).dates.t.finish, '2027-01-08');
  // approve, then take it back
  let r = L.approveOpp(plan, 'oc');
  assert.equal(r.plan.acts.find(a => a.id === 'c').dur, '2'); assert.equal(r.plan.opps[2].status, 'Approved'); assert.equal(r.plan.opps[2].applied.gain.finish, 3);
  assert.equal(L.oppSet(r.plan, ['oc']).on.length, 0, 'an approved card is not applied twice');
  let back = L.revertOpp(r.plan, 'oc', 'Under review');
  assert.equal(back.plan.acts.find(a => a.id === 'c').dur, '5'); assert.deepEqual(back.edited, []); assert.equal(back.plan.opps[2].applied, undefined);
  r.plan.acts.find(a => a.id === 'c').dur = '4';
  assert.deepEqual(L.revertOpp(r.plan, 'oc', 'Idea').edited, ['c'], 'warns about a later edit');
  r = L.approveOpp(plan, 'del'); back = L.revertOpp(r.plan, 'del', 'Idea');
  assert.deepEqual(back.plan.acts.map(a => a.id), plan.acts.map(a => a.id), 'a removed row goes back where it was'); assert.equal(back.plan.ties.length, plan.ties.length);
  r = L.approveOpp(plan, 'add'); assert.equal(L.revertOpp(r.plan, 'add', 'Idea').plan.acts.length, 5);
  // decide-by: from the schedule, a fixed date, and flags
  const o = { ...plan.opps[2], decideSource: 'act', leadDays: 5 };
  let d = L.decideInfo(plan, o, base, '2026-12-22');
  assert.equal(d.date, '2027-01-12', 'five working days before c starts on the 19th'); assert.equal(d.flag, 'soon');
  assert.equal(L.decideInfo(plan, o, base, '2027-03-01').flag, 'past');
  assert.equal(L.decideInfo(plan, { ...o, status: 'Rejected' }, base, '2027-03-01').flag, '');
  d = L.decideInfo(plan, { ...o, decideSource: 'date', decideBy: '2027-06-01' }, base, '2026-12-22'); assert.match(d.warn, /later than the affected work/); assert.equal(d.flag, '');
  // risks
  assert.deepEqual(['', 'Low', 'Medium', 'Medium', 'High'], [undefined, 19, 20, 69, 70].map(L.riskRating));
  assert.deepEqual(L.riskTotals([{ likelihoodPct: 40, costLow: 10000, costHigh: 50000 }, { likelihoodPct: 10, costLow: 1000, costHigh: 2000 }]), { count: 2, rating: 'Medium', low: 11000, high: 52000, wLow: 4100, wHigh: 20200 });
  // schedule files
  const xer = 'ERMHDR\t19.12\n%T\tTASK\n%F\ttask_id\ttask_code\ttask_name\ttask_type\tact_start_date\tearly_start_date\tearly_end_date\n%R\t1\tA100\tPour mats\tTT_Task\t\t2027-02-01 08:00\t2027-02-05 17:00\n%R\t2\tM1\tPower on\tTT_FinMile\t\t\t2027-03-01 17:00\n%E\n';
  assert.deepEqual(L.parseScheduleFile(xer).activities, [{ uid: 'A100', name: 'Pour mats', date: '2027-02-01' }, { uid: 'M1', name: 'Power on', date: '2027-03-01' }]);
  const msp = '<?xml version="1.0"?><Project xmlns="x"><Tasks><Task><UID>7</UID><Name>Set &amp; align</Name><Baseline><Start>2020-01-01T00:00:00</Start></Baseline><Start>2027-04-05T08:00:00</Start></Task></Tasks></Project>';
  assert.deepEqual(L.parseScheduleFile(msp).activities, [{ uid: '7', name: 'Set & align', date: '2027-04-05' }]);
  const p6 = '<APIBusinessObjects><Project><Activity><Id>A1</Id><Name>Dig</Name><PlannedStartDate>2027-05-03T08:00:00</PlannedStartDate><StartDate>2027-05-04T08:00:00</StartDate><Type>Task Dependent</Type></Activity></Project></APIBusinessObjects>';
  assert.deepEqual(L.parseScheduleFile(p6).activities, [{ uid: 'A1', name: 'Dig', date: '2027-05-04' }]);
  assert.match(L.parseScheduleFile('\xd0\xcf\x11\xe0junk').error, /\.mpp/);
  const cards = { opps: [{ name: 'x', decideSource: 'file', decideBy: '2027-01-01', decideRef: { uid: 'A100' } }, { name: 'y', decideSource: 'file', decideRef: { uid: 'gone' } }] };
  assert.deepEqual(L.reloadDecideDates(cards, 'new.xer', L.parseScheduleFile(xer).activities), { moved: ['x: 2027-01-01 → 2027-02-01'], missing: ['y'] });
}
{ // schedule baseline: pending changes, approve (decisions, milestones, cards to History), then change and reject
  const L = require('./logic.js');
  const A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o }), T = (from, to) => ({ id: from + to, from, to, type: 'FS', lag: 0 });
  let P = { ...L.emptyPlan(), acts: [A('start', { kind: 'ms', start: '2027-01-04' }), A('a', { dur: '10' }), A('done', { kind: 'ms' })], ties: [T('start', 'a'), T('a', 'done')] };
  P.opps = ['yes', 'no', 'open'].map(id => ({ id, name: id, status: 'Idea', risks: [], changes: [{ op: 'dur', act: 'a', dur: '5' }], ...(id === 'open' ? { decideSource: 'date', decideBy: '2026-12-01' } : {}) }));
  P.sets = { a: ['yes', 'open'], b: ['no'] };
  assert.deepEqual(L.planPending(P), [], 'nothing is pending before the first baseline');
  P = L.approveBaseline(P, 'first', '2026-12-22T00:00:00Z', '2026-12-22');
  assert.equal(P.baselines.length, 1); assert.deepEqual(L.planPending(P), []);
  assert.deepEqual(P.baselines[0].milestones.map(m => [m.id, m.date, m.dur, m.dateChange]), [['start', '2027-01-04', 0, undefined], ['done', '2027-01-18', 10, undefined]]);
  assert.deepEqual(P.baselines[0].decisions.map(d => [d.oppId, d.status, d.passed]), [['yes', 'Idea', undefined], ['no', 'Idea', undefined], ['open', 'Idea', true]]);
  P = L.approveOpp(P, 'yes').plan; Object.assign(P.opps[0], { decidedOn: '2026-12-23', decidedBy: 'Zach' });
  Object.assign(P.opps[1], { status: 'Rejected', decidedOn: '2026-12-23' });
  const pend = L.planPending(P, 'now');
  assert(pend.some(c => c.item === 'a' && c.field === 'dur' && c.old === '10' && c.new === '5'), 'the approved change is pending');
  assert(pend.some(c => c.name === 'Opportunity yes' && c.field === 'status')); assert(!pend.some(c => c.field === 'applied'));
  const two = L.approveBaseline(P, '', '2026-12-23T00:00:00Z', '2026-12-23'), b = two.baselines[1];
  assert.deepEqual(two.opps.map(o => o.archivedRev), [2, 2, undefined], 'decided cards go to History, open ones stay');
  assert.deepEqual(two.sets, { a: ['open'], b: [] }); assert.deepEqual(L.planPending(two), []);
  assert.deepEqual(b.milestones.map(m => [m.id, m.dur, m.dateChange, m.durChange]), [['start', 0, 0, 0], ['done', 5, -5, -5]], 'moved five working days earlier');
  assert.deepEqual(b.decisions.map(d => [d.oppId, d.status]), [['yes', 'Approved'], ['no', 'Rejected'], ['open', 'Idea']]);
  assert.equal(L.approveBaseline(two, '', 'x', '2026-12-24').baselines[2].decisions.length, 1, 'History cards are not recorded again');
  // change after the baseline, then reject: everything goes back, cards included
  const edit = JSON.parse(JSON.stringify(two));
  edit.acts[1].dur = '30'; edit.ties.pop(); edit.holidays.push({ date: '2027-01-18' }); edit.opps[2].status = 'Under review'; edit.opps.push({ id: 'new', name: 'new', status: 'Idea', changes: [] });
  assert.equal(L.planPending(edit).length, 5);
  const back = L.rejectPlan(edit);
  assert.deepEqual([back.acts, back.ties, back.holidays, back.opps], [two.acts, two.ties, two.holidays, two.opps]); assert.deepEqual(L.planPending(back), []);
  assert.deepEqual(L.validate({ systems: [{ id: 's', name: 'S', nodes: [] }], plan: two }), []);
}
{ // Guide side bar: steps tick from the data; a system-organized schedule gives system and WBS rows
  const { guideSteps, exportText, readFile, validate } = require('./logic.js');
  const S = { milestones: [{ id: 'm1', name: 'First fire' }], systems: [{ id: 's1', name: 'Fuel gas', nodes: [], baselines: [], changes: [] }] };
  const by = () => Object.fromEntries(guideSteps(S).map(x => [x.id, x]));
  assert.strictEqual(guideSteps(S).length, 12);
  assert(guideSteps(S).every(x => !x.done), 'an empty project has nothing ticked');
  S.plan = { holidays: [{ date: '2027-01-01' }], ties: [], opps: [], acts: [
    { id: 'p', p: '', name: 'Plant', kind: 'bar' },
    { id: 'a', p: 'p', name: 'Fuel gas', kind: 'bar' },
    { id: 'b', p: 'a', name: 'Compression', kind: 'bar', start: '2027-01-04', dur: '5' },
    { id: 'c', p: 'p', name: 'first fire ', kind: 'ms', level: 1, start: '2027-02-01' }] };
  let g = by();
  assert(g.calendar.done && g.schedule.done && g.logic.done && g.milestones.done, 'schedule steps tick; a milestone matches by name');
  assert.strictEqual(g.systems.note, '2 schedule rows not linked');
  S.systems[0].nodes.push({ id: 'w1', p: '', t: 'w', name: 'Compression' }, { id: 'd1', p: 'w1', t: 'd', name: 'Datasheet', dur: '3' });
  S.plan.acts[1].systemId = 's1'; S.plan.acts[2].nodeId = 'w1';
  g = by();
  assert(g.systems.done && g.deliverables.done, 'linked rows and a deliverable');
  assert.strictEqual(g.owners.note, '1 with no manager');
  assert.strictEqual(g.contracts.note, '1 system with none');
  S.guide = { skip: { contracts: '1' } };
  assert.deepStrictEqual(readFile(exportText(S, '2027-01-01T00:00:00.000Z')).guide, S.guide, 'export keeps skipped steps');
  S.guide = { skip: { contracts: true } };
  assert(validate(S).includes('guide data is malformed'));
}
{ // Guide daily list: due today or earlier and unfinished only
  const { dailyItems, validate } = require('./logic.js');
  const S = { milestones: [], systems: [{ id: 's1', name: 'Fuel gas', baselines: [], changes: [],
    nodes: [{ id: 'd1', p: '', t: 'd', name: 'Late', plannedFinish: '2027-01-09' }, { id: 'd2', p: '', t: 'd', name: 'Today', plannedFinish: '2027-01-10' },
      { id: 'd3', p: '', t: 'd', name: 'Later', plannedFinish: '2027-01-11' }, { id: 'd4', p: '', t: 'd', name: 'Done', plannedFinish: '2027-01-01', status: 'Complete' }],
    contracts: [{ id: 'c1', name: 'Vendor', freq: 'Weekly', lastReport: '2027-01-01', items: [{ id: 'i1', due: '2027-01-05' }, { id: 'i2', due: '2027-01-05', done: '2027-01-05' }] },
      { id: 'c2', status: 'Closed', items: [{ id: 'i3', due: '2027-01-05' }] }],
    handoffs: [{ id: 'h1', need: '2027-01-02' }, { id: 'h2', need: '2027-01-02', status: 'Complete' }] }],
    plan: { holidays: [], acts: [], ties: [], opps: [{ id: 'r1', kind: 'risk', name: 'Water', status: 'Open', decideSource: 'date', decideBy: '2027-01-08', changes: [],
      actions: [{ id: 'm1', due: '2027-01-03' }, { id: 'm2', due: '2027-01-03', done: true }] }] } };
  const g = Object.fromEntries(dailyItems(S, '2027-01-10').map(x => [x.id, x.items.map(i => i.id)]));
  assert.deepStrictEqual(g, { deliv: ['d1', 'd2'], actions: ['m1'], cards: ['r1'], citems: ['i1'], reports: ['c1'], handoffs: ['h1'] });
  S.guide = { log: { '2027-01-10': { seen: { deliv: '1' }, done: '1', open: '7' } } };
  assert(!validate(S).includes('guide data is malformed'));
  S.guide = { log: { yesterday: {} } };
  assert(validate(S).includes('guide data is malformed'));
}
{ // Guide weekly and monthly lists
  const { periodKey, weeklyItems, monthlyItems, validate } = require('./logic.js');
  assert.strictEqual(periodKey('weekly', '2027-01-10'), '2027-01-04'); // a Sunday belongs to the week of the Monday before
  assert.strictEqual(periodKey('weekly', '2027-01-04'), '2027-01-04');
  assert.strictEqual(periodKey('monthly', '2027-01-10'), '2027-01-01');
  const S = { milestones: [{ id: 'm1', name: 'M', target: '2027-01-20' }, { id: 'm2', name: 'Far', target: '2027-06-01' }], systems: [{ id: 's1', name: 'Fuel gas', baselines: [], changes: [],
    nodes: [{ id: 'd1', p: '', t: 'd', name: 'Soon', plannedFinish: '2027-01-20' }, { id: 'd2', p: '', t: 'd', name: 'Far', plannedFinish: '2027-03-01', ms: 'm1' },
      { id: 'd3', p: '', t: 'd', name: 'Running', status: 'In progress' }, { id: 'd4', p: '', t: 'd', name: 'Fresh', status: 'In progress', updated: '2027-01-10T10:00:00' }],
    contracts: [{ id: 'c1', freq: 'Monthly', lastReport: '2026-12-30' }, { id: 'c2', freq: 'Quarterly', lastReport: '2026-12-30' }],
    handoffs: [{ id: 'h1', need: '2027-01-20' }, { id: 'h2', need: '2027-02-20', links: ['d2'] }, { id: 'h3', need: '2027-04-20' }] }] };
  const ids = list => Object.fromEntries(list.map(x => [x.id, x.items.map(i => i.id)]));
  assert.deepStrictEqual(ids(weeklyItems(S, '2027-01-10')), { behind: [], status: ['d3', 'd1'], handoffs: ['h1', 'h2'], actions: [], cards: [] });
  assert.deepStrictEqual(ids(monthlyItems(S, '2027-01-10')), { reports: ['c1'], miles: ['m1'], bases: ['s1'] });
  S.guide = { week: { '2027-01-04': { seen: { status: '1' } } }, month: { '2027-01-01': {} } };
  assert(!validate(S).includes('guide data is malformed'));
  S.guide = { month: { jan: {} } };
  assert(validate(S).includes('guide data is malformed'));
}
{ // status date, behind-schedule flags, changes needing a reason, critical path summary
  const { statusDateOf, behindItems, keyChanges, criticalSummary, validate } = require('./logic.js');
  assert.strictEqual(statusDateOf({}, '2027-01-10'), '2027-01-10');
  assert.strictEqual(statusDateOf({ guide: { statusDate: '2027-01-04' } }, '2027-01-10'), '2027-01-04');
  assert.strictEqual(statusDateOf({ guide: { statusDate: '2027-02-01' } }, '2027-01-10'), '2027-01-10');
  const d = (id, o) => ({ id, p: '', t: 'd', name: id, ...o });
  const nodes = [d('late', { plannedStart: '2027-01-01', plannedFinish: '2027-01-08', status: 'In progress' }), d('nostart', { plannedStart: '2027-01-05', plannedFinish: '2027-02-01' }),
    d('today', { plannedStart: '2027-01-10' }), d('done', { plannedFinish: '2027-01-01', status: 'Complete' }), d('running', { plannedStart: '2027-01-01', status: 'In progress', actualStart: '2027-01-02' })];
  const s = { id: 's1', name: 'S', nodes, baselines: [{ nodes: [d('late', { plannedFinish: '2027-01-02' }), d('gone', {}), ...nodes.slice(1).map(n => ({ ...n }))] }] };
  assert.deepStrictEqual(behindItems({ systems: [s] }, '2027-01-10').map(i => [i.id, i.note]), [['nostart', 'Should have started'], ['late', 'Should have finished']]);
  assert.deepStrictEqual(keyChanges({ systems: [s], milestones: [] }).map(c => [c.key, c.what]), [['d:late', 'Planned finish 2027-01-02 → 2027-01-08'], ['d:gone', 'Removed from scope']]);
  assert.strictEqual(criticalSummary(s), null);
  const cs = criticalSummary({ baselines: [], nodes: [d('a', { dur: '10' }), d('b', { dur: '5' }), d('c', { dur: '1' })], cp: { start: '2027-01-04', links: [['a', 'c'], ['b', 'c']] } });
  assert.deepStrictEqual([cs.crit.map(x => x.n.id), cs.near.map(x => [x.n.id, x.float])], [['a', 'c'], [['b', 5]]]);
  const S = { milestones: [], systems: [{ id: 's000001', name: 'S', nodes: [], baselines: [] }], guide: { statusDate: '2027-01-04', summary: 'ok', reasons: { 'd:x': { text: 'why', was: 'Added to scope' } } } };
  assert(!validate(S).includes('guide data is malformed'));
  S.guide.reasons['d:x'] = 'why';
  assert(validate(S).includes('guide data is malformed'));
}
{ // flow view: predecessors of a target, columns by depth
  const { flowOf } = require('./logic.js'), d = id => ({ id, p: '', t: 'd', name: id });
  const s = { nodes: ['a', 'b', 'c', 'x', 'z'].map(d), cp: { links: [['a', 'b'], ['b', 'c'], ['a', 'c'], ['x', 'z']] } }, f = flowOf(s, ['c']);
  assert.deepEqual(f.ids.sort(), ['a', 'b', 'c']); assert.deepEqual([f.col.a, f.col.b, f.col.c], [0, 1, 2]); assert.equal(f.links.length, 3);
}
{ // baseline compare, item history, restore
  const { compareRevs, itemHistory, restoreFrom, pendingOf } = require('./logic.js');
  const n = (id, p, name, x = {}) => ({ id, p, t: 'w', name, ...x });
  const b1 = { rev: 1, nodes: [n('a', '', 'Alpha')], changes: [], contracts: [{ id: 'c1', name: 'K1' }] };
  const b2 = { rev: 2, nodes: [n('a', '', 'Alpha2'), n('b', '', 'Beta')], changes: [], handoffs: [{ id: 'h1', name: 'H' }] };
  const sys = { nodes: [n('a', '', 'Alpha3'), n('b', '', 'Beta')], baselines: [b1, b2], changes: [] };
  b2.changes = compareRevs(sys, 1, 2); sys.changes = pendingOf(sys, 'T');
  assert.ok(compareRevs(sys, 1, 2).some(e => e.item === 'b' && e.kind === 'added'), 'compare 1 -> 2');
  assert.ok(compareRevs(sys, 1, 0).some(e => e.item === 'a' && e.field === 'name' && e.new === 'Alpha3'), 'compare baseline -> current');
  assert.deepEqual(compareRevs(sys, 1, 9), [], 'unknown rev');
  assert.deepEqual(itemHistory(sys, 'x'), []); assert.deepEqual(itemHistory(sys, ''), []);
  assert.deepEqual(itemHistory(sys, 'alpha').map(e => e.rev), [2, 'pending'], 'history spans baselines and pending');
  assert.equal(itemHistory(sys, '2').filter(e => e.item === 'b').length, 1, 'history by exact code');
  assert.deepEqual(itemHistory(sys, 'beta').map(e => e.kind), ['added'], 'history by name');
  const snap = JSON.stringify(sys.baselines);
  assert.equal(restoreFrom(sys, 1), true);
  assert.deepEqual(sys.nodes, b1.nodes); assert.notEqual(sys.nodes, b1.nodes, 'a copy');
  assert.deepEqual(sys.contracts, b1.contracts); assert.equal(sys.handoffs, undefined, 'extras follow the baseline');
  assert.equal(JSON.stringify(sys.baselines), snap, 'baselines untouched');
  assert.equal(restoreFrom(sys, 7), false); assert.equal(restoreFrom(sys, 0), false);
}

{ // risk cards: same store as opportunities, but they cost time; realizing one applies it, mitigating one does not
  const L = require('./logic.js'), A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o });
  const risk = { id: 'r', kind: 'risk', name: 'Flood', status: 'Open', likelihoodPct: 50, costLow: 100, costHigh: 300, decideSource: 'date', decideBy: '2027-02-01', actions: [{ id: 'm', desc: 'Pump' }], changes: [{ op: 'dur', act: 'b', dur: '8' }] };
  const P = { ...L.emptyPlan(), acts: [A('a', { start: '2027-01-04', dur: '5' }), A('b', { dur: '3' })], ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }], opps: [risk] };
  const bad = []; L.checkPlan(P, bad); assert.deepEqual(bad, []);
  const set = L.oppSet(P, ['r']);
  assert.equal(set.gain.finish, -5, 'five working days later'); assert.equal(set.cost, 0);
  assert.deepEqual([set.risk.count, set.risk.wLow, set.risk.wHigh], [1, 50, 150]);
  const realized = L.approveOpp(P, 'r').plan;
  assert.equal(realized.opps[0].status, 'Realized'); assert.equal(realized.acts[1].dur, '8');
  assert.equal(L.revertOpp(realized, 'r', 'Open').plan.acts[1].dur, '3');
  assert.equal(L.oppSet(realized, ['r']).on.length, 0, 'a realized risk is not counted twice');
  const done = L.approveBaseline({ ...P, opps: [{ ...risk, status: 'Mitigated' }] }, '', '2027-01-05T00:00:00.000Z', '2027-01-05');
  assert.equal(done.opps[0].archivedRev, 1); assert.equal(done.baselines[0].decisions[0].kind, 'risk'); assert.equal(done.acts[1].dur, '3');
  const wrong = []; L.checkPlan({ ...P, opps: [{ ...risk, status: 'Approved' }, { ...risk, id: 'r2', costLow: 9, costHigh: 1 }] }, wrong);
  assert.equal(wrong.length, 2, wrong.join());
}

{ // after mitigation: a smaller risk, used for what-if and, if chosen, when the risk comes true
  const L = require('./logic.js'), A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o });
  const risk = { id: 'r', kind: 'risk', name: 'Flood', status: 'Open', likelihoodPct: 50, costLow: 100, costHigh: 300, decideSource: 'date', changes: [{ op: 'dur', act: 'b', dur: '8' }],
    residual: { likelihoodPct: 10, costHigh: 80, schedule: 'changes', changes: [{ op: 'dur', act: 'b', dur: '4' }] } };
  const P = { ...L.emptyPlan(), acts: [A('a', { start: '2027-01-04', dur: '5' }), A('b', { dur: '3' })], ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }], opps: [risk] };
  const bad = []; L.checkPlan(P, bad); assert.deepEqual(bad, []);
  const set = L.oppSet(L.asResidual(P), ['r']);
  assert.equal(set.gain.finish, -1); assert.deepEqual([set.risk.low, set.risk.high, set.risk.rating], [80, 80, 'Low'], 'the dollar range is replaced as a pair');
  assert.equal(L.oppSet(P, ['r']).gain.finish, -5, 'the plan itself is not touched');
  assert.equal(L.residualOf({ ...risk, residual: { schedule: 'none' } }).changes.length, 0);
  assert.equal(L.residualOf({ ...risk, residual: { schedule: 'same', likelihoodPct: 5 } }).changes, risk.changes);
  assert.equal(L.approveOpp(P, 'r').plan.acts[1].dur, '8');
  assert.equal(L.approveOpp({ ...P, opps: [{ ...risk, realizeAs: 'residual' }] }, 'r').plan.acts[1].dur, '4');
  const wrong = []; L.checkPlan({ ...P, opps: [{ ...risk, residual: { schedule: 'maybe' } }] }, wrong); assert.equal(wrong.length, 1, wrong.join());
}

{ // Overview: overdue and soon-due risks, actions and opportunity decisions
  const L = require('./logic.js'), card = (id, o) => ({ id, name: id, status: 'Idea', decideSource: 'date', changes: [], ...o });
  const plan = { ...L.emptyPlan(), opps: [
    card('late', { kind: 'risk', status: 'Open', decideBy: '2027-01-01', actions: [{ id: 'm1', due: '2027-01-02' }, { id: 'm2', due: '2027-01-03', done: true }, { id: 'm3', due: '2027-06-01' }] }),
    card('gone', { kind: 'risk', status: 'Mitigated', decideBy: '2027-01-01', actions: [{ id: 'm4', due: '2027-01-01' }] }),
    card('soon', { decideBy: '2027-02-01' }), card('far', { decideBy: '2027-03-01' }), card('passed', { decideBy: '2027-01-05' }),
    card('done', { status: 'Approved', decideBy: '2027-01-05' }), card('none', {}), card('old', { decideBy: '2027-01-05', archivedRev: 1 })] };
  const k = L.ovCards(plan, '2027-01-10');
  assert.deepEqual(k.risks.map(e => e.o.id), ['late']); assert.deepEqual(k.actions.map(e => e.m.id), ['m1']);
  assert.deepEqual(k.decisions.map(e => e.o.id), ['passed', 'soon']); assert.equal(k.undated, 1);
  assert.deepEqual(L.ovCards(undefined, '2027-01-10').decisions, []);
}

// Schedule rows: copy and paste (clipActs, pasteActs)
{
  const L = require('./logic.js');
  let n = 0; const mk = () => 'n' + ++n;
  const P = { ...L.emptyPlan(), acts: [{ id: 'a', p: '', name: 'A', kind: 'bar', dur: '5', start: '2027-01-04' }, { id: 'b', p: 'a', name: 'B', kind: 'bar', dur: '3' }, { id: 'c', p: 'b', name: 'C', kind: 'bar', dur: '2' }, { id: 'z', p: '', name: 'Z', kind: 'bar', dur: '1' }], ties: [{ id: 't1', from: 'b', to: 'c', type: 'FS', lag: 0 }, { id: 't2', from: 'z', to: 'b', type: 'FS', lag: 0 }] };
  const r = L.pasteActs(P, L.clipActs(P, 'b'), 'b', mk);
  assert.deepEqual(r.plan.acts.map(a => a.name), ['A', 'B', 'C', 'B copy', 'C', 'Z'], 'copy lands after the original and its children');
  const nb = r.plan.acts.find(a => a.id === r.id), nc = r.plan.acts.find(a => a.p === r.id);
  assert.equal(nb.p, 'a'); assert(nc && nc.id !== 'c', 'new ids, children follow the copy');
  assert(r.plan.ties.some(t => t.from === r.id && t.to === nc.id), 'ties inside the copy follow it');
  assert(r.plan.ties.some(t => t.from === 'z' && t.to === r.id), 'ties from outside into the copy are kept');
  assert.equal(P.acts.length, 4, 'the source plan is untouched');
  const gone = L.pasteActs({ ...P, acts: P.acts.filter(a => a.id !== 'z') }, L.clipActs(P, 'b'), '', mk);
  assert(!gone.plan.ties.some(t => t.from === 'z' && t.to === gone.id), 'a tie from a deleted row is dropped');
}

// Level 2: several rows at once (planTops, linkActs, indentActs, removeAct and clipActs with a list)
{
  const L = require('./logic.js');
  let n = 0; const mk = () => 'n' + ++n;
  const A = (id, p = '', o = { dur: '2' }) => ({ id, p, name: id, kind: 'bar', ...o });
  const P = { ...L.emptyPlan(), acts: [A('s', '', {}), A('a', 's', { start: '2027-01-04', dur: '5' }), A('b', 's', { start: '2027-02-01', finish: '2027-02-03' }), A('c', 's'), A('d', '')], ties: [{ id: 't', from: 'a', to: 'c', type: 'SS', lag: 1 }] };
  const names = r => r.plan.acts.map(a => a.id + ':' + a.p).join(' ');
  assert.deepEqual(L.planTops(P, ['d', 'c', 's']), ['s', 'd'], 'tree order, and no row whose parent is picked');
  // link, in the order picked
  const l = L.linkActs(P, ['a', 'c', 'b', 'd'], mk);
  assert.deepEqual(l.plan.ties.map(t => t.from + t.to + t.type), ['acSS', 'cbFS', 'bdFS'], 'the pair already tied is skipped');
  assert.equal(l.clears.length, 1); assert.deepEqual(l.plan.acts.find(a => a.id === 'b'), A('b', 's', { dur: '3' }), 'typed start and finish give way to their length');
  assert.match(L.linkActs(P, ['d', 'c', 'a'], mk).error, /Nothing was linked.*loop/);
  assert.match(L.linkActs(P, ['d', 's'], mk).error, /no rows under them/);
  assert.equal(P.ties.length, 1, 'the source plan is untouched');
  // indent and outdent
  const Q = { ...P, ties: [] }, i = L.indentActs(Q, ['c', 'b'], 1);
  assert.equal(names(i), 's: a:s d: b:a c:a'); assert.equal(i.clears.length, 1, 'the new parent loses its typed dates once');
  assert.match(L.indentActs(P, ['b', 'c'], 1).error, /has ties/);
  assert.equal(L.indentActs(P, ['a', 'b'], 1), null, 'the first of a group has nothing above it to go under');
  assert.match(L.indentActs({ ...P, ties: [{ id: 't', from: 'b', to: 'd', type: 'FS', lag: 0 }] }, ['c'], 1).error, /has ties/);
  const o = L.indentActs(P, ['b', 'c', 'd'], -1);
  assert.equal(o.plan.acts.filter(a => !a.p).map(a => a.id).join(''), 'sbcd', 'outdented rows follow their old parent in order');
  assert.equal(L.indentActs(P, ['d'], -1), null);
  // delete and copy
  assert.deepEqual(L.removeAct(P, ['a', 'd']).plan.acts.map(a => a.id), ['s', 'b', 'c']);
  assert.equal(L.removeAct(P, ['s', 'a']).gone.length, 4);
  const c = L.clipActs(P, ['c', 'a', 's']);
  assert.deepEqual(c.roots, ['s']); assert.equal(c.acts.length, 4);
  const v = L.pasteActs(P, L.clipActs(P, ['c', 'a']), 'd', mk);
  assert.deepEqual(v.plan.acts.slice(-2).map(a => a.name + '/' + a.p), ['a copy/', 'c copy/'], 'tree order, beside the row pasted after');
  assert(v.plan.ties.some(t => t.from === v.ids[0] && t.to === v.ids[1]), 'the tie between the copies follows them');
}

// Dropping a row into one that has ties: refused, unless the ties are removed (moveAct dropTies)
{
  const L = require('./logic.js');
  const P = { ...L.emptyPlan(), acts: [{ id: 'a', p: '', name: 'A', kind: 'bar', dur: '5', start: '2027-01-04' }, { id: 'b', p: '', name: 'B', kind: 'bar', dur: '3' }, { id: 'c', p: '', name: 'C', kind: 'bar', dur: '2' }], ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }] };
  assert(L.moveAct(P, 'c', 'b').error, 'refused while the target has ties');
  const r = L.moveAct(P, 'c', 'b', null, true);
  assert(!r.error && r.plan.ties.length === 0 && r.plan.acts.find(x => x.id === 'c').p === 'b', 'ties removed, row moved under it');
  assert.equal(P.ties.length, 1, 'the source plan is untouched');
}

// dropInto: a row dropped into a leaf, new rows built, the leaf's ties adjudicated
{
  const L = require('./logic.js');
  let n = 0; const mk = () => 'n' + ++n;
  const P = { ...L.emptyPlan(), acts: [{ id: 'pre', p: '', name: 'Pre', kind: 'bar', dur: '2', start: '2027-01-04' }, { id: 'pr', p: '', name: 'Proc', kind: 'bar', dur: '20' }, { id: 's1', p: '', name: 'S1', kind: 'bar', dur: '3' }, { id: 's2', p: '', name: 'S2', kind: 'bar', dur: '3' }, { id: 'd', p: '', name: 'Drawings', kind: 'bar', dur: '5' }],
    ties: [{ id: 't1', from: 'pre', to: 'pr', type: 'FS', lag: 0 }, { id: 't2', from: 'pr', to: 's1', type: 'FS', lag: 2 }, { id: 't3', from: 'pr', to: 's2', type: 'FS', lag: 0 }] };
  const rows = [{ id: 'd' }, { name: 'Order', dur: '10', follow: 'FS' }];
  const r = L.dropInto(P, 'd', 'pr', { rows, tieTo: { t3: -1 } }, mk);
  assert(!r.error, r.error);
  const kids = r.plan.acts.filter(a => a.p === 'pr'), tie = (f, t) => r.plan.ties.find(x => x.from === f && x.to === t);
  assert.deepEqual(kids.map(a => a.name), ['Drawings', 'Order'], 'rows under the target, in order');
  assert(tie('pre', 'd') && tie('d', kids[1].id)?.type === 'FS', 'tie in goes to the first row; the new rows are chained');
  assert(tie(kids[1].id, 's1')?.lag === 2, 'tie out leaves from the last row and keeps its lag');
  assert(!r.plan.ties.some(x => x.to === 's2'), 'a tie marked -1 is deleted');
  assert(!r.plan.ties.some(x => x.from === 'pr' || x.to === 'pr'), 'the summary keeps no ties');
  assert(r.clears.some(c => /Proc/.test(c)), 'the target loses its typed duration (reported)');
  assert(L.dropInto(P, 'd', 'pr', { rows: [{ id: 'd' }, { name: 'x', dur: 'abc' }] }, mk).error, 'a bad duration is refused');
  assert.equal(L.planSchedule(r.plan).issues[kids[1].id], undefined, 'the result schedules');
  assert.equal(P.acts.find(a => a.id === 'd').p, '', 'the source plan is untouched');
}

// criticalTo: only the ties that decide the milestone's date
{
  const L = require('./logic.js');
  const P = { ...L.emptyPlan(), acts: [{ id: 'a', p: '', name: 'A', kind: 'bar', dur: '5', start: '2027-01-04' }, { id: 'b', p: '', name: 'B', kind: 'bar', dur: '10' }, { id: 'c', p: '', name: 'C', kind: 'bar', dur: '3' }, { id: 'x', p: '', name: 'Side', kind: 'bar', dur: '2', start: '2027-01-04' }, { id: 'm', p: '', name: 'Done', kind: 'ms' }],
    ties: [{ id: '1', from: 'a', to: 'b', type: 'FS', lag: 0 }, { id: '2', from: 'a', to: 'c', type: 'FS', lag: 0 }, { id: '3', from: 'b', to: 'm', type: 'FS', lag: 0 }, { id: '4', from: 'c', to: 'm', type: 'FS', lag: 0 }, { id: '5', from: 'x', to: 'm', type: 'FS', lag: 0 }] };
  const sc = L.planSchedule(P), r = L.criticalTo(P, sc, 'm');
  assert.deepEqual([...r.acts].sort(), ['a', 'b', 'm'], 'the 10-day branch decides the milestone; C and Side have float');
  assert.deepEqual([...r.ties].sort(), ['1', '3']);
  assert.equal(r.days, 15, 'A (5) + B (10) working days');
}

// changeType: the Baselines filter
{
  const { changeType } = require('./logic.js');
  const e = (kind, field) => ({ kind, field });
  assert.deepEqual(['added', 'removed', 'moved', 'reordered'].map(k => changeType(e(k))), ['scope', 'scope', 'scope', 'scope']);
  assert.equal(changeType(e('changed', 'name')), 'scope'); assert.equal(changeType(e('changed', 'manager')), 'scope');
  assert.equal(changeType(e('changed', 'dur')), 'schedule'); assert.equal(changeType(e('changed', 'plannedFinish')), 'schedule'); assert.equal(changeType(e('changed', 'status')), 'schedule');
  assert.equal(changeType(e('changed', 'value')), 'budget'); assert.equal(changeType(e('changed', 'riskLevel')), 'risk');
}

// msBySystem: each system's date for a milestone, and the project's (the last system)
{
  const { msBySystem } = require('./logic.js');
  const D = (id, ms, f, status) => ({ id, p: '', t: 'd', name: id, ms, plannedFinish: f, status });
  const S = { milestones: [{ id: 'm1', name: 'M1', target: '2027-03-01' }, { id: 'm2', name: 'M2' }], systems: [
    { id: 'a', name: 'A', nodes: [D('a1', 'm1', '2027-02-20', 'Complete'), D('a2', 'm1', '2027-02-26', 'Complete')] },
    { id: 'b', name: 'B', nodes: [D('b1', 'm1', '2027-03-10', 'In progress'), D('b2', 'm1', '2027-03-05', 'Complete'), D('b3', 'm2', '2027-05-01')] },
    { id: 'c', name: 'C', nodes: [] }] };
  const r = msBySystem(S);
  assert.deepEqual([r.rows[0].cells[0].forecast, r.rows[0].cells[0].done, r.rows[0].cells[0].days], ['2027-02-26', true, -3]);
  assert.deepEqual([r.rows[1].cells[0].forecast, r.rows[1].cells[0].done, r.rows[1].cells[0].days, r.rows[1].cells[0].nDone], ['2027-03-10', false, 9, 1]);
  assert.equal(r.rows[2].cells[0].n, 0, 'a system with nothing tagged has no date');
  assert.deepEqual([r.project[0].forecast, r.project[0].by, r.project[0].days, r.project[0].done], ['2027-03-10', 'B', 9, false], 'the project meets it when the last system does');
  assert.equal(r.project[1].days, null, 'no target: no variance');
}

{ // projects: the list in the data folder, new projects in projects/<name>, the main project is the data already there
  const fs = require('fs'), os = require('os'), path = require('path'), pr = require('./projects.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-proj-'));
  let l = pr.list(root);
  assert.deepEqual(l.map(p => [p.id, p.dir]), [['main', '.']], 'a folder with no list has the main project alone');
  assert.equal(pr.fileOf(root, l[0]), path.join(root, 'pmcl.db'), 'the main project is the file already there');
  assert(!fs.existsSync(path.join(root, 'projects.json')), 'listing writes nothing');
  const a = pr.add(root, 'Reactor / Unit 1');
  assert.equal(a.id, 'reactor-unit-1'); assert(fs.existsSync(path.join(root, 'projects', 'reactor-unit-1')), 'its folder exists'); assert.equal(pr.fileOf(root, a), path.join(root, 'projects', 'reactor-unit-1', 'pmcl.db'));
  assert.equal(pr.add(root, '  Second ').name, 'Second', 'names are trimmed');
  assert.throws(() => pr.add(root, 'reactor / unit 1'), /already a project/, 'no two names alike (case aside)'); assert.throws(() => pr.add(root, '   '), /needs a name/);
  assert.equal(pr.add(root, 'Reactor - Unit 1!').id, 'reactor-unit-1-2', 'two names that make the same folder name still get their own folder');
  assert.equal(pr.slug('???'), 'project'); assert(!/[<>:"|?*\\/]/.test(pr.slug('a<b>:c|d?e*f/g\\h')), 'folder names are legal on Windows');
  assert.equal(pr.update(root, 'second', { name: 'Third' }).name, 'Third'); assert.throws(() => pr.update(root, 'second', { name: 'Main project' }), /already a project/);
  assert(pr.touch(root, 'main').lastOpened, 'opening stamps the time'); assert.equal(pr.list(root).length, 4);
  const reg = path.join(root, 'projects.json'), kept = () => fs.readdirSync(root).filter(n => n.startsWith('projects.json.damaged-')).length;
  fs.writeFileSync(reg, '\uFEFF' + fs.readFileSync(reg, 'utf8')); assert.equal(pr.list(root).find(p => p.id === 'second').name, 'Third', 'a BOM is not damage');
  fs.writeFileSync(reg, '{ not json'); pr.touch(root, 'main');
  assert.deepEqual(pr.list(root).map(p => p.id).sort(), ['main', 'reactor-unit-1', 'reactor-unit-1-2', 'second'], 'a damaged list still holds every project folder after it is rewritten (#75)');
  assert.equal(kept(), 1, 'the damaged file is kept'); pr.touch(root, 'main'); assert.equal(kept(), 1, 'a good file is not copied');
  fs.rmSync(reg); assert.equal(pr.list(root).length, 4, 'a lost list is rebuilt from the folders');
  fs.writeFileSync(path.join(root, 'projects.json'), JSON.stringify({ projects: [{ id: 'x', name: 'X', dir: '../outside' }] }));
  assert.throws(() => pr.fileOf(root, pr.get(root, 'x')), /outside the data folder/, 'a project cannot point out of the data folder'); assert.equal(pr.list(root)[0].id, 'main', 'main is always listed');
  fs.rmSync(root, { recursive: true, force: true });
  // describe: counts from a real database, and a project with no file yet
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-proj-')), store = require('./store.js'), db = store.open(path.join(root2, 'pmcl.db'));
  store.save(db, { milestones: [], systems: [{ id: 's1', name: 'S', nodes: [{ id: 'w1', p: '', t: 'w', name: 'W' }, { id: 'd1', p: 'w1', t: 'd', name: 'D' }], baselines: [] }], panes: [{ sys: 's1' }], tab: 'wbs', fp: 0 }); db.close();
  const d = pr.describe(root2, pr.list(root2)[0]); assert.deepEqual([d.exists, d.systems, d.items], [true, 1, 2]);
  assert.deepEqual([pr.describe(root2, pr.add(root2, 'New one')).exists], [false], 'a new project has no file until it is opened');
  fs.rmSync(root2, { recursive: true, force: true });
}

{ // the reactor sample: the project is the Reactor System (RX); its four sub-systems are four systems, valid, importable
  const { readFile, validate, schedule, chainLen } = require('./logic.js'), J = readFile(require('fs').readFileSync(require('path').join(__dirname, 'samples', 'reactor-project.json'), 'utf8'));
  assert.deepEqual(validate(J), []);
  assert.deepEqual(J.systems.map(s => s.name), ['Reactor Pressure Vessel', 'Reactor Internals - Metallics', 'Reactor Internals - Graphite', 'Reactor Cavity Cooling System (RCCS)']);
  const d = J.systems.flatMap(s => s.nodes.filter(n => n.t === 'd')); assert(d.length >= 50 && d.every(n => n.p6id && n.dur), 'every deliverable has a P6 ID and a duration'); assert.equal(new Set(d.map(n => n.p6id)).size, d.length, 'P6 IDs are unique');
  assert(d.some(n => n.status === 'Complete') && d.some(n => n.status === 'In progress') && d.some(n => !n.status), 'a mix of finished, running and not started');
  for (const s of J.systems) assert(chainLen(s.cp.links) < 250 && schedule(s).crit.size > 0 && s.contracts.length && s.handoffs.length && s.baselines.length === 1, s.name);
  assert(J.plan.acts.length && J.plan.opps.some(o => o.kind === 'risk') && J.plan.acts[0].name === 'Reactor System (RX)');
}

{ // schema 9: a baseline is stored as what differs from the one before it; 8 -> 9 rewrites full copies and reads back the same
  const os = require('os'), fs2 = require('fs'), path2 = require('path'), st = require('./store.js');
  const dir = fs2.mkdtempSync(path2.join(os.tmpdir(), 'pmcl-delta-')), f = path2.join(dir, 'pmcl.db');
  const W = (id, name = id) => ({ id, p: '', t: 'w', name });
  const lists = [[W('a'), W('b'), W('c')], [W('a'), W('b', 'B2'), W('c')], [W('c'), W('a'), W('d')], [W('c'), W('a'), W('d'), W('b', 'back')], [], [W('a')]];
  const S = { milestones: [], systems: [{ id: 's1', name: 'S', nodes: [W('a')], changes: [], baselines: lists.map((nodes, i) => ({ rev: i + 1, date: '2026-01-01', nodes, changes: [] })) }] };
  let db = st.open(f); st.save(db, S);
  assert.deepEqual(st.load(db), S, 'added, renamed, removed, reordered and returning items all read back');
  const rows = d => d.prepare('select rev, id from baseline_nodes order by rev, pos').all().map(r => r.rev + r.id);
  assert.deepEqual(rows(db), ['1a', '1b', '1c', '2b', '3d', '4b', '6a'], 'only the first is whole');
  const L2 = st.load(db).systems[0].baselines;
  assert(L2[0].nodes[0] !== L2[1].nodes[0], 'baselines do not share node objects');
  // back to the schema-8 layout: every baseline whole, no ids column
  db.exec('delete from baseline_nodes; alter table baselines drop column ids');
  const ins = db.prepare('insert into baseline_nodes(system_id, rev, pos, id, parent_id, type, name) values(?,?,?,?,?,?,?)');
  lists.forEach((nodes, i) => nodes.forEach((n, k) => ins.run('s1', i + 1, k, n.id, n.p, n.t, n.name)));
  db.exec("update meta set value='8' where key='schema'"); db.close();
  assert.throws(() => st.open(f, { allowMigrate: false }), /schema 8; the code expects 9/);
  db = st.open(f);
  assert.deepEqual(st.load(db), S, '8 -> 9 reads back the same');
  assert.equal(rows(db).length, 7, 'and is stored as differences');
  db.close();
  S.systems[0].baselines = [0, 1].map(i => ({ rev: i + 1, date: '2026-01-01', nodes: [W('a'), W('a', 'twice')], changes: [] }));
  db = st.open(f); st.save(db, S); assert.deepEqual(st.load(db), S, 'repeated ids are kept whole'); db.close();
  fs2.rmSync(dir, { recursive: true, force: true });
}
{ // duplicate an item and search across systems
  const L = require('./logic.js');
  let i = 0; const uid = () => 'new' + ++i;
  const s = { id: 's1', name: 'Sys', nodes: [{ id: 'w', p: '', t: 'w', name: 'A' }, { id: 'd1', p: 'w', t: 'd', name: 'One', status: 'Complete', actualFinish: '2027-01-04', p6id: 'P1', updated: 'x', manager: 'm' },
    { id: 'x', p: '', t: 'd', name: 'Out' }, { id: 'd2', p: 'w', t: 'd', name: 'Two' }], cp: { links: [['d1', 'd2'], ['x', 'd1']] }, baselines: [] };
  const top = L.duplicateNode(s, 'w', uid);
  assert.deepEqual(s.nodes.map(n => n.id), ['w', 'new1', 'new2', 'new3', 'd1', 'x', 'd2'], 'the copy sits right after the original, its children in order');
  const [c, c1, c2] = [top, 'new2', 'new3'].map(id => s.nodes.find(n => n.id === id));
  assert(c.name === 'A copy' && c1.p === top && c2.p === top && c1.name === 'One' && c1.manager === 'm');
  assert(c1.status === 'Not started' && !c1.p6id && !c1.actualFinish && !c1.updated, 'a copy starts fresh');
  assert.deepEqual(s.cp.links, [['d1', 'd2'], ['x', 'd1'], ['new2', 'new3'], ['x', 'new2']], 'a copy keeps the predecessors of its original');
  assert.deepEqual(L.validate({ milestones: [], systems: [s] }), []);
  assert.equal(L.duplicateNode(s, 'zz', uid), null);
  const two = [s, { id: 's2', name: 'Sys', nodes: [{ id: 'w9', p: '', t: 'w', name: 'A' }] }], found = L.searchItems(two);
  assert.equal(new Set(found.map(x => x.label)).size, found.length, 'every label names one item');
  assert(found.some(x => x.id === 'd1' && x.label === '1.1 One — Sys'));
}

{ // restore a backup: the data comes back, the current data is backed up first, an older backup is read through a copy
  const os = require('os'), fs2 = require('fs'), path2 = require('path'), st = require('./store.js'), backup = require('./backup.js');
  const dir = fs2.mkdtempSync(path2.join(os.tmpdir(), 'pmcl-rs-')), f = path2.join(dir, 'pmcl.db'), bdir = path2.join(dir, 'backups');
  const S = name => ({ milestones: [], systems: [{ id: 's1', name, nodes: [], changes: [], baselines: [] }] });
  const db = st.open(f); st.save(db, S('old'));
  assert.deepEqual(st.listBackups(f), []);
  backup(f, 'set'); st.save(db, S('new'));
  const [b] = st.listBackups(f);
  st.restoreBackup(db, f, b.name);
  assert.equal(st.load(db).systems[0].name, 'old');
  assert.equal(st.listBackups(f).length, 2, 'the data being replaced was backed up');
  assert.throws(() => st.restoreBackup(db, f, '../pmcl.db'), /No such backup/);
  fs2.writeFileSync(path2.join(bdir, 'junk.db'), 'not a database');
  assert.throws(() => st.restoreBackup(db, f, 'junk.db'));
  assert.equal(st.load(db).systems[0].name, 'old', 'a bad backup changes nothing');
  const o = new (require('node:sqlite').DatabaseSync)(path2.join(bdir, b.name));
  o.exec("alter table baselines drop column ids; update meta set value='8' where key='schema'"); o.close(); // a schema-8 backup
  const bytes = fs2.readFileSync(path2.join(bdir, b.name));
  st.save(db, S('newer')); st.restoreBackup(db, f, b.name);
  assert.equal(st.load(db).systems[0].name, 'old');
  assert.deepEqual(fs2.readFileSync(path2.join(bdir, b.name)), bytes, 'the backup file itself is not changed');
  db.close(); fs2.rmSync(dir, { recursive: true, force: true });
}

{ // later migrations (schema 9 and up): every step runs in order, each in its own transaction; a missing or failing step changes nothing; the file migrations cover every version
  const os = require('os'), fs2 = require('fs'), path2 = require('path'), st = require('./store.js'), L = require('./logic.js');
  const dir = fs2.mkdtempSync(path2.join(os.tmpdir(), 'pmcl-mig-')), f = path2.join(dir, 'pmcl.db');
  const d0 = st.open(f); st.save(d0, { milestones: [], systems: [], panes: [], tab: 'wbs' }); d0.close();
  const ver = () => { const d = st.open(f, { to: '9' }); const v = d.prepare("select value from meta where key='schema'").get().value; d.close(); return v; };
  assert.throws(() => st.open(f, { to: '11', steps: { 9: () => {} } }), /No migration from schema 10 to 11/); assert.equal(ver(), '9', 'a missing step changes nothing');
  assert.throws(() => st.open(f, { to: '11', steps: { 9: db => db.exec('create table x9(a)'), 10: () => { throw new Error('boom'); } } }), /boom/);
  const raw = new (require('node:sqlite').DatabaseSync)(f); assert.equal(raw.prepare("select value from meta where key='schema'").get().value, '10', 'step 9 is kept, step 10 failed and stays at 10');
  assert.equal(raw.prepare("select count(*) c from sqlite_master where name='x9'").get().c, 1); raw.close();
  const d1 = st.open(f, { to: '12', steps: { 10: db => db.exec('create table x10(a)'), 11: db => db.exec('create table x11(a)') } });
  assert.equal(d1.prepare("select value from meta where key='schema'").get().value, '12'); assert(fs2.readdirSync(path2.join(dir, 'backups')).some(n => n.endsWith('.db')), 'a backup is taken first'); d1.close();
  assert.throws(() => st.open(f), /Unknown database schema 12/, 'a database newer than the build is refused');
  fs2.rmSync(dir, { recursive: true, force: true });
  for (let v = 6; v < L.FILE_SCHEMA; v++) assert(L.MIGRATIONS[v], `file migration ${v} -> ${v + 1} exists`);
  assert.equal(String(L.FILE_SCHEMA), require('fs').readFileSync(path2.join(__dirname, 'store.js'), 'utf8').match(/const SCHEMA = '(\d+)'/)[1], 'file and database schema numbers agree');
}
{ // one edit of a start, finish or duration (card and row list). 2027-01-04 is a Monday.
  const { applyDateEdit, planSchedule } = require('./logic.js'), holidays = ['2027-01-06'];
  const set = (a, field, value, o = {}) => applyDateEdit({ kind: 'bar', ...a }, field, value, { holidays, ...o });
  assert(set({ finish: '2027-01-15' }, 'start', '0002-01-04').error, 'a year still being typed is not taken');
  const at = a => { const d = planSchedule({ acts: [{ id: 'x', kind: 'bar', ...a }], holidays }).dates.x; return `${d.start} ${d.finish} ${d.dur}`; };
  const sd = { start: '2027-01-04', dur: '5' }, sf = { start: '2027-01-04', finish: '2027-01-11' }, fd = { finish: '2027-01-11', dur: '5' };
  for (const a of [sd, sf, fd]) assert.equal(at(a), '2027-01-04 2027-01-11 5', 'the holiday is not a working day');
  for (const a of [sd, sf, fd]) { // every stored pair edits the same way
    assert.equal(at(set(a, 'dur', '2')), '2027-01-04 2027-01-05 2', 'new duration: the finish moves');
    assert.equal(at(set(a, 'start', '2027-01-07')), '2027-01-07 2027-01-13 5', 'new start: the finish moves, duration kept');
    assert.equal(at(set(a, 'finish', '2027-01-08')), '2027-01-04 2027-01-08 4', 'new finish: the duration changes, start kept');
    assert.match(set(a, 'finish', '2027-01-01').error, /No working days/, 'a finish before the start');
  }
  assert.deepEqual(set(sf, 'start', '2027-01-07'), { start: '2027-01-07', dur: '5' });
  assert.deepEqual(set(fd, 'finish', '2027-01-08'), { start: '2027-01-04', finish: '2027-01-08' });
  assert.deepEqual(set({ start: '2027-01-04' }, 'dur', '3'), { start: '2027-01-04', dur: '3' }, 'the second entry');
  assert.deepEqual(set({ finish: '2027-01-11' }, 'dur', '3'), { finish: '2027-01-11', dur: '3' });
  assert.deepEqual(set({ dur: '3' }, 'finish', '2027-01-11'), { finish: '2027-01-11', dur: '3' });
  assert.deepEqual(set({}, 'start', '2027-01-04'), { start: '2027-01-04' });
  assert.match(set({ finish: '2027-01-04' }, 'start', '2027-01-07').error, /No working days/);
  assert.deepEqual(set(sd, 'start', ''), { dur: '5' }, 'clearing a typed box keeps the other');
  assert.deepEqual(set(sd, 'finish', ''), sd, 'clearing a worked-out box changes nothing');
  assert.match(set(sd, 'dur', '1.5').error, /whole number/); assert.match(set(sd, 'start', '2027-13-01').error, /real date/);
  assert.deepEqual(set({ dur: '3' }, 'dur', '4', { tied: true }), { dur: '4' });
  assert(set({ dur: '3' }, 'start', '2027-01-04', { tied: true }).error); assert(set({ dur: '3' }, 'finish', '2027-01-04', { tied: true }).error);
  assert(set({}, 'dur', '4', { kids: true }).error);
  assert.deepEqual(set({ kind: 'ms' }, 'start', '2027-01-04'), { start: '2027-01-04' });
  assert(set({ kind: 'ms' }, 'start', '2027-01-04', { tied: true }).error); assert(set({ kind: 'ms' }, 'dur', '1').error);
}
{ // repeat per unit: expansion, ties, unit rules, per-unit changes, roll-ups
  const L = require('./logic.js');
  const A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o }), T = (from, to, o = {}) => ({ id: from + to, from, to, type: 'FS', lag: 0, ...o });
  const run = (acts, ties = [], count = 3) => L.planSchedule({ acts, ties, units: { count } });
  const at = (sc, id) => (sc.dates[id] ? `${sc.dates[id].start.slice(5)} ${sc.dates[id].finish.slice(5)}` : sc.issues[id]?.msg);
  // a plan with nothing marked: exactly as before, whatever the unit count
  const plain = [A('a', { start: '2027-01-04', dur: '5' }), A('b', { dur: '5' })];
  assert.deepEqual(run(plain, [T('a', 'b')], 16), L.planSchedule({ acts: plain, ties: [T('a', 'b')] }));
  // 2027-01-04 is a Monday. fab -> ship per unit; once -> every unit; the last unit -> once
  const acts = [A('go', { kind: 'ms', start: '2027-01-01' }), A('fab', { dur: '5', repeat: {} }), A('ship', { dur: '5', repeat: {} }), A('done', { kind: 'ms' })];
  const ties = [T('go', 'fab'), T('fab', 'ship'), T('ship', 'done')];
  let sc = run(acts, ties);
  assert.deepEqual(['fab~1', 'fab~3', 'ship~3', 'ship', 'done'].map(i => at(sc, i)), ['01-04 01-08', '01-04 01-08', '01-11 01-15', '01-11 01-15', '01-15 01-15']);
  assert(sc.dates.fab.summary && !sc.dates['fab~1'].summary);
  // series: unit n follows unit n-1 (FS), staggered (SS), N lines; latest wins
  const fab = (repeat, o = {}) => [acts[0], A('fab', { dur: '5', repeat, ...o }), acts[2], acts[3]];
  sc = run(fab({ chain: { type: 'FS', lag: 0 } }), ties);
  assert.deepEqual(['fab~2', 'fab~3', 'fab', 'ship', 'done'].map(i => at(sc, i)), ['01-11 01-15', '01-18 01-22', '01-04 01-22', '01-11 01-29', '01-29 01-29']);
  assert.equal(at(run(fab({ chain: { type: 'SS', lag: 2 } }), ties), 'fab~3'), '01-08 01-14');
  sc = run(fab({ lines: 2 }), ties);
  assert.deepEqual(['fab~1', 'fab~2', 'fab~3'].map(i => at(sc, i)), ['01-04 01-08', '01-04 01-08', '01-11 01-15']);
  sc = run(fab({ lines: 2, chain: { type: 'SS', lag: 1 } }), ties); // both: the later of SS+1 on the unit before and FS+1 on the one two back
  assert.deepEqual(['fab~2', 'fab~3'].map(i => at(sc, i)), ['01-05 01-11', '01-12 01-18']);
  // a unit's own duration, lag and not-before date
  sc = run(fab({ chain: { type: 'FS', lag: 0 } }, { unit: { 2: { dur: '10' }, 3: { lag: 1 } } }), ties);
  assert.deepEqual(['fab~2', 'fab~3'].map(i => at(sc, i)), ['01-11 01-22', '01-26 02-01']);
  assert.equal(at(run(fab({}, { unit: { 2: { notBefore: '2027-01-13' } } }), ties), 'fab~2'), '01-13 01-19');
  assert.equal(at(run(fab({}, { unit: { 2: { notBefore: '2027-01-01' } } }), ties), 'fab~2'), '01-04 01-08', 'never earlier');
  assert.equal(at(run(fab({}, { unit: { 2: { lag: 2 } } }), ties), 'fab~2'), '01-06 01-12', 'with no unit rule the lag is the wait on its ties');
  assert.equal(at(run([A('x', { start: '2027-01-04', finish: '2027-01-08', repeat: {}, unit: { 2: { dur: '2' }, 3: { notBefore: '2027-01-11' } } })]), 'x~2'), '01-04 01-05');
  assert.equal(at(run([A('x', { dur: '2', repeat: {}, unit: { 2: { notBefore: '2027-01-11' } } })]), 'x~2'), '01-11 01-12', 'a not-before date alone places it');
  // typed dates on a chained row: unit 1 takes them, the rest follow with the same length
  sc = run([A('x', { start: '2027-01-04', finish: '2027-01-08', repeat: { chain: { type: 'FS' } } })]);
  assert.deepEqual([at(sc, 'x~1'), at(sc, 'x~3')], ['01-04 01-08', '01-18 01-22']);
  // tie choices
  const pick = (from, o) => run([A('one', { start: '2027-01-04', dur: '5' }), A('r', { dur: '5', repeat: { chain: { type: 'FS' } } }), A('end', { dur: '1' })], from === 'in' ? [T('one', 'r', o), T('r', 'end')] : [T('one', 'r'), T('r', 'end', o)]);
  assert.equal(at(pick('out', {}), 'end'), '02-01 02-01', 'default: waits for the last unit');
  assert.equal(at(pick('out', { units: 'first' }), 'end'), '01-18 01-18'); assert.equal(at(pick('out', { units: 2 }), 'end'), '01-25 01-25');
  assert.equal(pick('in', { units: 'first' }).dates['r~3'].start, '2027-01-25', 'once -> first unit; the rule carries it on');
  assert.equal(pick('in', { units: 'last' }).dates['r~3'], undefined, 'once -> last unit only: the unit rule has nothing to start from');
  const two = (o, count = 3) => run([A('a', { start: '2027-01-04', dur: '5', repeat: { chain: { type: 'FS' } } }), A('b', { dur: '5', repeat: {} })], [T('a', 'b', o)], count);
  assert.deepEqual(['b~1', 'b~3'].map(i => at(two({}), i)), ['01-11 01-15', '01-25 01-29']);
  assert.equal(at(two({ units: 'all' }), 'b~1'), '01-25 01-29'); assert.equal(at(two({ units: 'first' }), 'b~3'), '01-11 01-15');
  sc = two({ offset: 1 });
  assert.equal(at(sc, 'b~3'), '01-18 01-22');
  assert.match(sc.issues['b~1'].msg, /Needs|predecessor|two of/); assert.match(sc.issues.b.msg, /^Unit 1:/); assert(!sc.dates.b, 'a row with an undated unit has no bar');
  // per-unit changes on a tie
  sc = two({ unit: { 2: { lag: 3 }, 3: { type: 'SS', lag: 0 } } });
  assert.deepEqual([at(sc, 'b~2'), at(sc, 'b~3')], ['01-21 01-27', '01-18 01-22']);
  // a repeating group moves as one block; per-unit milestones roll up to the latest unit
  const grp = (repeat, o = {}) => [A('g', { repeat, ...o }), A('x', { p: 'g', dur: '5' }), A('y', { p: 'g', dur: '5' }), A('m', { p: 'g', kind: 'ms' })];
  const inG = [T('x', 'y'), T('y', 'm')], withGo = [A('go', { kind: 'ms', start: '2027-01-01' }), ...grp({ chain: { type: 'FS' } })];
  sc = run(withGo, [T('go', 'x'), ...inG]);
  assert.deepEqual(['x~2', 'y~2', 'm~3', 'g~2', 'g', 'm'].map(i => at(sc, i)), ['01-18 01-22', '01-25 01-29', '02-12 02-12', '01-18 01-29', '01-04 02-12', '02-12 02-12']);
  assert(sc.dates.m.ms && sc.dates.m.summary && sc.dates.g.summary);
  assert.deepEqual(L.majorMilestones({ acts: withGo, ties: [T('go', 'x'), ...inG] }, sc).map(m => [m.id, m.date]), [['go', '2027-01-01'], ['m', '2027-02-12']]);
  sc = run([A('go', { kind: 'ms', start: '2027-01-01' }), ...grp({ chain: { type: 'SS', lag: 2 } })], [T('go', 'x'), ...inG]);
  assert.deepEqual([at(sc, 'x~3'), at(sc, 'g~3')], ['01-08 01-14', '01-08 01-21']);
  sc = run([A('go', { kind: 'ms', start: '2027-01-01' }), ...grp({}, { unit: { 2: { notBefore: '2027-02-01' }, 3: { off: '1' } } })], [T('go', 'x'), ...inG]);
  assert.deepEqual([at(sc, 'x~2'), at(sc, 'y~2'), sc.dates['x~3'], sc.dates['g~3'], at(sc, 'g')], ['02-01 02-05', '02-08 02-12', undefined, undefined, '01-04 02-12']);
  // group to group, and a chain that steps over a removed unit
  sc = run([A('a', { start: '2027-01-04', dur: '5', repeat: { chain: { type: 'FS' } }, unit: { 2: { off: '1' } } })]);
  assert.equal(at(sc, 'a~3'), '01-11 01-15');
  // critical path through units, gates and the row id
  const P = { acts: withGo.concat(A('end', { kind: 'ms' })), ties: [T('go', 'x'), ...inG, T('m', 'end')], units: { count: 3 } };
  sc = L.planSchedule(P);
  let cp = L.criticalTo(P, sc, 'end');
  assert(['x~1', 'y~1', 'x~3', 'y~3', 'm~3', 'x', 'g', 'go', 'end'].every(i => i === 'g' || cp.acts.has(i)), [...cp.acts].join());
  assert(cp.ties.has('xy') && cp.ties.has('gox') && cp.ties.has('mend')); assert.equal(cp.days, 31);
  cp = L.criticalTo(P, sc, 'x~2');
  assert.deepEqual([...cp.acts].filter(i => i.includes('~')).sort(), ['m~1', 'x~1', 'x~2', 'y~1']); assert.equal(cp.days, 16);
  assert.deepEqual([...L.criticalTo(P, sc, 'm').acts].filter(i => i.startsWith('m')).sort(), ['m', 'm~1', 'm~2', 'm~3']);
}
{ // repeat per unit: loops, settings, validate, copy/paste, cards, fewer units, baselines
  const L = require('./logic.js');
  const A = (id, o = {}) => ({ id, p: '', name: id, kind: 'bar', ...o }), T = (from, to, o = {}) => ({ id: from + to, from, to, type: 'FS', lag: 0, ...o });
  let n = 0; const mk = () => 'n' + ++n;
  const P = { ...L.emptyPlan(), units: { count: 3, names: ['North'] }, acts: [A('a', { start: '2027-01-04', dur: '5', repeat: {} }), A('b', { dur: '5', repeat: {} }), A('c', { dur: '1' })], ties: [T('a', 'b'), T('b', 'c')] };
  const ok = plan => assert.deepEqual(L.validate({ systems: [{ id: 's', name: 'S', nodes: [] }], plan }), []);
  const bad = (plan, re) => assert(L.validate({ systems: [{ id: 's', name: 'S', nodes: [] }], plan }).some(m => re.test(m)), String(re));
  ok(P);
  // loops: b of unit n can feed a of unit n+1, but not of the same unit
  assert.match(L.tieProblem(P, 'b', 'a'), /loop/);
  assert.equal(L.tieProblem(P, 'b', 'a', 'FS', undefined, { offset: 1 }), null);
  assert.match(L.tieProblem(P, 'c', 'a'), /loop/);
  const off = { ...P, acts: [A('a', { dur: '5', repeat: {} }), A('b', { dur: '5', repeat: {} })], ties: [T('a', 'b'), T('b', 'a', { offset: 1 })] };
  ok(off); assert.equal(L.planSchedule(off).dates['b~1'], undefined);
  bad({ ...off, ties: [T('a', 'b'), T('b', 'a')] }, /loop/);
  bad({ ...off, acts: [A('a', { dur: '5', repeat: { chain: { type: 'FS' } } }), off.acts[1]], ties: [T('a', 'b'), T('b', 'a', { offset: -1 })] }, /loop/);
  // setRepeat / setUnit
  const g = { ...L.emptyPlan(), units: { count: 2 }, acts: [A('g'), A('x', { p: 'g', dur: '1', repeat: {} })] };
  const marked = L.setRepeat(g, 'g', { chain: { type: 'SS', lag: 1 } });
  assert.equal(marked.clears.length, 1); assert(!marked.plan.acts[1].repeat); ok(marked.plan);
  assert.match(L.setRepeat(marked.plan, 'x', {}).error, /already repeats/);
  assert.match(L.setRepeat(g, 'g', { lines: 0 }).error, /FS or SS/);
  assert(!L.setRepeat(marked.plan, 'g', null).plan.acts[0].repeat);
  assert.match(L.setRepeat(off, 'a', null).error, /loop/, 'taking the mark off leaves a loop');
  assert.deepEqual(L.setUnit(P, 'b', 2, { dur: '7', lag: 1 }).plan.acts[1].unit, { 2: { dur: '7', lag: 1 } });
  assert.equal(L.setUnit(L.setUnit(P, 'b', 2, { dur: '7' }).plan, 'b', 2, { dur: '' }).plan.acts[1].unit, undefined);
  assert(L.setUnit(P, 'b', 9, { dur: '7' }).error); assert(L.setUnit(P, 'b', 2, { dur: 'x' }).error);
  // validate
  bad({ ...P, units: { count: 65 } }, /number of units/);
  bad({ ...P, acts: [A('a', { repeat: { chain: { type: 'FF' } } })], ties: [] }, /repeat per unit/);
  bad({ ...P, acts: [A('a', { repeat: {}, unit: { 2: { dur: 3 } } })], ties: [] }, /one unit/);
  bad(g.acts.length && { ...g, acts: [A('g', { repeat: {} }), g.acts[1]] }, /inside a group/);
  bad({ ...P, ties: [T('a', 'b', { units: 4 })] }, /does not exist/); bad({ ...P, ties: [T('a', 'b', { units: 'all', offset: 1 })] }, /offset/);
  bad({ ...P, ties: [T('a', 'b', { unit: { 0: {} } })] }, /one unit/);
  bad({ ...P, opps: [{ id: 'o', name: 'o', status: 'Idea', changes: [{ op: 'dur', act: 'b', dur: '1', units: [] }] }] }, /not understood/);
  bad({ ...P, opps: [{ id: 'o', name: 'o', status: 'Idea', changes: [{ op: 'chain', act: 'b', lines: -1 }] }] }, /not understood/);
  assert(L.validate({ systems: [{ id: 's', name: 'S', nodes: [] }], milestones: [{ id: 'm', name: 'M', perUnit: 'yes', targets: { 1: 'soon' } }] }).length === 2);
  assert.deepEqual(L.syncUnitRows({ acts: [A('m', { kind: 'ms', milestoneId: 'k' })] }, [{ id: 'k', perUnit: '1' }]).acts[0].repeat, {});
  // editing a row keeps the tie's unit choice; copy/paste keeps the settings and drops a mark inside a repeating group
  const chosen = { ...P, ties: [T('a', 'b', { units: 2, unit: { 1: { lag: 1 } } }), T('b', 'c')] };
  const ed = L.editAct(chosen, { id: 'b', name: 'b', kind: 'bar', dur: '5', ties: [{ from: 'a', type: 'FS', lag: 0 }] }, mk).plan;
  assert.deepEqual([ed.ties.at(-1).units, ed.ties.at(-1).unit, ed.acts[1].repeat], [2, { 1: { lag: 1 } }, {}]);
  assert.equal(L.editAct(chosen, { id: 'b', name: 'b', kind: 'bar', dur: '5', ties: [{ from: 'a', type: 'FS', units: '' }] }, mk).plan.ties.at(-1).units, undefined);
  const pasted = L.pasteActs(chosen, L.clipActs(chosen, 'b'), 'b', mk).plan;
  assert.deepEqual([pasted.acts.find(a => a.name === 'b copy').repeat, pasted.ties.at(-1).units], [{}, 2]);
  const inGroup = L.pasteActs({ ...marked.plan, acts: [...marked.plan.acts, A('r', { dur: '1', repeat: {} })] }, { roots: ['r'], acts: [A('r', { dur: '1', repeat: {} })], ties: [] }, 'x', mk).plan;
  assert(!inGroup.acts.find(a => a.name === 'r copy').repeat); ok(inGroup);
  assert.equal(L.moveAct({ ...marked.plan, acts: [...marked.plan.acts, A('r', { dur: '1', repeat: {} })] }, 'r', 'g').clears.length, 1);
  // cards: change types for chosen units, the chain op, approve and revert, conflicts and text
  const card = (changes, id = 'o') => ({ id, name: id, status: 'Idea', changes });
  const on = changes => L.applyOpps(P, [card(changes)]);
  let r = on([{ op: 'dur', act: 'b', dur: '10', units: [2] }]);
  assert.deepEqual([r.problems, r.plan.acts[1].unit, r.plan.acts[1].dur], [[], { 2: { dur: '10' } }, '5']); ok(r.plan);
  r = on([{ op: 'actDel', act: 'b', units: [3] }]); assert.equal(L.planSchedule(r.plan).dates['b~3'], undefined); assert(L.planSchedule(r.plan).dates['b~2']); ok(r.plan);
  r = on([{ op: 'actAdd', act: A('d', { dur: '2', repeat: {} }), ties: [T('b', 'd')], units: [1] }]);
  assert.deepEqual(Object.keys(L.planSchedule(r.plan).dates).filter(k => k.startsWith('d~')), ['d~1']); ok(r.plan);
  r = on([{ op: 'tieAdd', tie: T('a', 'c', { id: 'ac' }) , units: [2] }]); assert.deepEqual(r.problems, []); ok(r.plan);
  r = on([{ op: 'tieDel', tie: 'ab', units: [2] }]); assert.equal(L.planSchedule(r.plan).dates['b~2'], undefined); assert(L.planSchedule(r.plan).dates['b~1']); ok(r.plan);
  r = on([{ op: 'tieEdit', tie: 'ab', type: 'FS', lag: 5, units: [2] }]); assert.equal(L.planSchedule(r.plan).dates['b~2'].start, '2027-01-18');
  assert.equal(on([{ op: 'dur', act: 'c', dur: '3', units: [1] }]).problems.length, 1, 'c happens once');
  assert.equal(on([{ op: 'chain', act: 'c' }]).problems.length, 1);
  const series = { ...P, acts: [{ ...P.acts[0], repeat: { chain: { type: 'FS', lag: 0 } } }, P.acts[1], P.acts[2]] };
  const par = card([{ op: 'chain', act: 'a' }]), approved = L.approveOpp({ ...series, opps: [par] }, 'o').plan;
  assert.deepEqual(approved.acts[0].repeat, {}); ok(approved); assert(approved.opps[0].applied.gain.finish > 0, 'series to parallel is earlier');
  const back = L.revertOpp(approved, 'o', 'Idea');
  assert.deepEqual([back.plan.acts, back.edited], [series.acts, []]);
  const some = L.applyOpps(series, [card([{ op: 'chain', act: 'a', units: [3] }])]).plan;
  assert.deepEqual(['a~2', 'a~3'].map(i => L.planSchedule(some).dates[i].start), ['2027-01-11', '2027-01-04']); ok(some);
  const c = (a, b) => L.oppConflict(P, card(a), card(b));
  assert(!c([{ op: 'dur', act: 'b', dur: '1', units: [1] }], [{ op: 'dur', act: 'b', dur: '2', units: [2] }]));
  assert(c([{ op: 'dur', act: 'b', dur: '1', units: [1] }], [{ op: 'dur', act: 'b', dur: '2' }]));
  assert(c([{ op: 'actDel', act: 'b', units: [1, 2] }], [{ op: 'dur', act: 'b', dur: '2', units: [2] }]));
  assert(!c([{ op: 'actDel', act: 'b', units: [1] }], [{ op: 'dur', act: 'b', dur: '2', units: [2] }]));
  assert(c([{ op: 'chain', act: 'a' }], [{ op: 'chain', act: 'a', lines: 2 }]));
  assert.equal(L.opText(P, { op: 'dur', act: 'b', dur: '3', units: [1, 2] }), 'b: duration to 3 days (North, Unit 2)');
  assert.equal(L.opText(P, { op: 'chain', act: 'a' }), 'a: units side by side');
  assert.equal(L.opText(P, { op: 'chain', act: 'a', chain: { type: 'SS', lag: 5 }, lines: 2 }), 'a: each unit follows the one before (SS+5), 2 lines');
  assert.match(L.decideInfo(P, { ...card([{ op: 'dur', act: 'b', dur: '1', units: [2] }]), decideSource: 'act' }, L.planSchedule(P), '2027-01-01').from, /b \(Unit 2\) starts/);
  // fewer units
  const big = { ...P, units: { count: 4, names: ['North', '', '', 'South'] }, acts: [{ ...P.acts[0], unit: { 4: { dur: '2' }, 2: { dur: '3' } } }, P.acts[1], P.acts[2]],
    ties: [T('a', 'b', { unit: { 3: { lag: 1 } } }), T('b', 'c', { units: 4 })],
    opps: [card([{ op: 'dur', act: 'b', dur: '1', units: [4] }, { op: 'dur', act: 'b', dur: '2', units: [1, 3] }])] };
  const ms = [{ id: 'k', name: 'Ready', targets: { 1: '2027-01-04', 4: '2027-02-01' } }], was = JSON.stringify([big, ms]);
  const less = L.setUnits(big, ms, 2);
  assert.equal(JSON.stringify([big, ms]), was, 'nothing passed in changes');
  assert.deepEqual(L.unitDrops(big, ms, 2), less.dropped); assert.equal(less.dropped.length, 7, less.dropped.join('\n'));
  assert.deepEqual([less.plan.units, less.plan.acts[0].unit, less.plan.ties[0].unit, less.plan.ties[1].units, less.plan.opps[0].changes, less.milestones[0].targets],
    [{ count: 2, names: ['North', ''] }, { 2: { dur: '3' } }, undefined, undefined, [{ op: 'dur', act: 'b', dur: '2', units: [1] }], { 1: '2027-01-04' }]);
  ok(less.plan);
  assert.equal(L.setUnits(P, [], 1).plan.units.count, 1); assert.equal(L.setUnits({ ...P, units: { count: 3 } }, [], 1).plan.units, undefined);
  assert(L.setUnits(P, [], 0).error);
  // baselines record the units; a change of units is pending and Reject undoes it
  const based = L.approveBaseline(series, '', 'x', '2027-01-01');
  assert.deepEqual(based.baselines[0].units, series.units); assert.deepEqual(L.planPending(based), []); ok(based);
  const more = L.setUnits(based, [], 4).plan;
  assert(L.planPending(more).some(x => x.item === 'units' && x.field === 'count'));
  assert.deepEqual(L.rejectPlan(more).units, series.units);
}
// Project and system milestones (DEV_PLAN_LEVEL2 section 5)
{
  const L = require('./logic.js'), { msFor, msTarget, scopeStrays, setMsScope, releaseMilestones, dropMilestone, previewMsLinks, applyMsLinks, msOfficial } = L;
  const ms = () => [{ id: 'p', name: 'Mech complete', target: '2027-01-08' }, { id: 'a', name: 'A ready', systemId: 'A', rollsInto: 'p' }, { id: 'b', name: 'B ready', systemId: 'B', rollsInto: 'p', perUnit: '1', targets: { 1: '2027-01-05', 2: '2027-01-12' } }];
  const act = (id, o) => ({ id, p: '', name: id, kind: 'ms', ...o });
  const S = () => ({ milestones: ms(), systems: [{ id: 'A', name: 'A', nodes: [{ ...N('d', '', 'd'), ms: 'a', plannedFinish: '2027-01-20' }], baselines: [] }, { id: 'B', name: 'B', nodes: [], baselines: [] }],
    plan: { units: { count: 2 }, holidays: [], ties: [], acts: [act('ra', { milestoneId: 'a', start: '2027-01-11' }), act('rb', { milestoneId: 'b', start: '2027-01-06' }), act('rp', { milestoneId: 'p', start: '2027-01-04' })] } });
  assert.deepEqual(validate(S()), []);
  const bad = (f, re) => { const x = S(); f(x); assert(validate(x).some(e => re.test(e)), `${re}: ${validate(x)}`); };
  bad(x => { x.milestones[1].systemId = 'zz'; }, /system that does not exist/);
  bad(x => { x.milestones[0].rollsInto = 'a'; }, /only a system milestone/);
  bad(x => { x.milestones[1].rollsInto = 'b'; }, /roll into a project/);
  bad(x => { x.milestones[1].rollsInto = 'zz'; }, /roll into a project/);
  bad(x => { x.milestones[2].perUnit = 'yes'; }, /perUnit/);
  bad(x => { x.milestones[2].targets = { 3: '2027-01-05' }; }, /unit that does not exist/);
  bad(x => { x.milestones[2].targets = { 1: 'soon' }; }, /bad target date for unit/);
  bad(x => { x.milestones[2].targets = []; }, /malformed/);
  bad(x => { x.systems[0].nodes[0].ms = 'b'; }, /another system's milestone/);
  assert.deepEqual(msFor(S(), 'A').map(m => m.id), ['p', 'a']);
  assert.equal(msTarget(S().milestones[2]), '2027-01-12');

  // the latest feeder drives the project date; the tagged deliverable finishes after it
  const sc = { dates: { ra: { finish: '2027-01-11' }, rb: { finish: '2027-01-13', summary: true }, 'rb~1': { finish: '2027-01-06' }, 'rb~2': { finish: '2027-01-13' }, rp: { finish: '2027-01-04' } } };
  let f = msOfficial(S(), sc);
  assert.deepEqual([f.p.date, f.p.by, f.p.days, f.p.late, f.p.tagged], ['2027-01-13', 'b', 3, true, '2027-01-20']);
  assert.deepEqual(f.b.units, { 1: '2027-01-06', 2: '2027-01-13' });
  assert.deepEqual([f.b.date, f.a.date, f.a.late, f.p.units], ['2027-01-13', '2027-01-11', true, undefined]);
  const pu = S(); pu.milestones[0].perUnit = '1';
  assert.deepEqual(msOfficial(pu, sc).p.units, { 1: '2027-01-11', 2: '2027-01-13' }, 'a once-only feeder holds back every unit');
  f = msOfficial(S()); // the date engine itself: every row happens once
  assert.deepEqual([f.p.date, f.p.by, f.b.units], ['2027-01-11', 'a', { 1: '2027-01-06', 2: '2027-01-06' }]);
  const none = S(); delete none.plan.acts[0].start;
  assert.deepEqual([msOfficial(none).p.missing, msOfficial(none).a.date], [1, '']);

  let x = S();
  assert.equal(scopeStrays(x, 'a', 'B').length, 1);
  setMsScope(x, 'p', 'A'); assert.deepEqual([x.milestones[1].rollsInto, x.milestones[2].rollsInto], [undefined, undefined]);
  x = S(); assert.deepEqual(releaseMilestones(x, 'A').map(m => m.id), ['a']); x.systems.shift(); assert.deepEqual(validate(x), []);
  x = S(); dropMilestone(x, 'p'); assert.deepEqual(validate(x), []); assert.equal(x.plan.acts[2].milestoneId, undefined);
  x = S(); dropMilestone(x, 'a'); assert.deepEqual(validate(x), []); assert.equal(x.systems[0].nodes[0].ms, undefined);

  // linking rows to the list by name; a row's system comes from the rows above it
  x = S();
  x.plan.acts = [{ id: 'top', p: '', name: 'A', kind: 'bar', systemId: 'A' }, act('1', { p: 'top', name: ' a READY' }), act('2', { name: 'mech complete' }), act('3', { name: 'A ready' }), act('4', { name: 'New one' }), act('5', { name: 'new one' }), act('6', { milestoneId: 'p' })];
  const before = JSON.stringify(x), pre = previewMsLinks(x);
  assert.deepEqual(pre.links.map(l => [l.actId, l.milestoneId]), [['1', 'a'], ['2', 'p']]);
  assert.deepEqual(pre.adds, [{ name: 'A ready', actIds: ['3'] }, { name: 'New one', actIds: ['4', '5'] }]);
  let k = 0; const got = applyMsLinks(x, pre, () => 'new' + ++k);
  assert.equal(JSON.stringify(x), before, 'the state passed in is not changed');
  assert.deepEqual(got.plan.acts.slice(1).map(a => a.milestoneId), ['a', 'p', 'new1', 'new2', 'new2', 'p']);
  assert.deepEqual(previewMsLinks({ ...x, ...got }), { links: [], adds: [] });

  // after an edit: a renamed milestone or row renames the other; a new row joins the list; a row that lost its link does not
  x = S();
  x.plan.acts = [act('1', { name: 'Ready', milestoneId: 'p' }), act('2', { name: 'Gone' })];
  const was = () => JSON.parse(JSON.stringify({ milestones: x.milestones, plan: x.plan }));
  let w = was(); x.plan.acts[0].name = 'Ready 2'; x.plan.acts.push(act('3', { name: 'Fresh' }));
  L.syncMsRows(x, w, () => 'f1');
  assert.deepEqual([x.milestones[0].name, x.milestones.at(-1), x.plan.acts.map(a => a.milestoneId)], ['Ready 2', { id: 'f1', name: 'Fresh' }, ['p', undefined, 'f1']]);
  w = was(); x.milestones[0].name = 'Ready 3'; x.milestones[0].perUnit = '1';
  L.syncMsRows(x, w, () => 'f2');
  assert.deepEqual([x.plan.acts[0].name, x.plan.acts[0].repeat], ['Ready 3', {}]);

  // the fields survive a data file and an export
  assert.deepEqual(L.readFile(L.writeFile(S())).milestones, ms());
  assert.deepEqual(L.readFile(L.exportText(S(), 'now')).milestones, ms());
}
{ // unit views: the rows of the by-unit and rolled-up lists, and the dates of the rows that only add others up
  const L = require('./logic.js');
  const P = { ...L.emptyPlan(), units: { count: 3 }, acts: [{ id: 'g', p: '', name: 'G', kind: 'bar' }, { id: 'a', p: 'g', name: 'A', kind: 'bar', start: '2027-01-04', dur: '5', repeat: { chain: { type: 'FS' } }, unit: { 2: { off: '1' } } }] };
  const by = L.unitRows(P, { units: 'unit', uopen: { '~3': true } }), sc = L.spanDates(P, by, L.planSchedule(P));
  assert.deepEqual(by.map(r => r.a.id), ['~1', 'g~1', 'a~1', '~3', 'g~3', 'a~3'], 'nothing happens once, and unit 2 is taken out');
  assert.equal(by[2].a.start, undefined, 'a unit row carries no typed dates');
  assert.deepEqual([sc.dates['~3'].start, sc.dates['g~3'].finish], ['2027-01-11', '2027-01-15']);
  assert.deepEqual(L.unitRows(P, { uopen: { a: true } }).map(r => r.a.id), ['g', 'a', 'a~1', 'a~3']);
  assert.deepEqual(L.unitRows(P, { units: 'unit', closed: { 'g~1': 1 } }).map(r => r.a.id), ['~1', 'g~1', '~3']);
}
{ // code-review fixes on repeat per unit
  const L = require('./logic.js');
  let n = 0; const mk = () => 'n' + ++n;
  const bar = (id, p, e = {}) => ({ id, p, name: id, kind: 'bar', ...e }), ms = (id, p, e = {}) => ({ id, p, name: id, kind: 'ms', ...e });
  const tie = (id, from, to, e = {}) => ({ id, from, to, type: 'FS', lag: 0, ...e });
  const P0 = (acts, ties = [], count) => ({ holidays: [], acts, ties, opps: [], changes: [], baselines: [], ...(count ? { units: { count } } : {}) });
  const bad = (plan, milestones = []) => L.validate({ systems: [{ id: 's', name: 'S', nodes: [] }], milestones, plan });

  // loopSources gives tieProblem's loop answer for every row at once (random plans: groups, once rows, offsets, units off)
  let seed = 7, loops = 0; const rnd = m => (seed = (seed * 48271) % 2147483647) % m;
  for (let k = 0; k < 600; k++) {
    const acts = [bar('G', '', { repeat: rnd(3) ? { chain: { type: rnd(2) ? 'FS' : 'SS' } } : rnd(2) ? { lines: 2 } : {} }), bar('H', '', rnd(2) ? { repeat: { chain: { type: 'FS' } } } : {})];
    for (let i = 0; i < 7; i++) acts.push(bar('r' + i, ['G', 'G', 'H', ''][rnd(4)], { dur: '1', ...(rnd(8) ? {} : { unit: { 2: { off: '1' } } }) }));
    const leaf = acts.filter(a => !acts.some(x => x.p === a.id)).map(a => a.id), ties = [], count = rnd(5) ? 3 : 1;
    for (let i = 0; i < 7; i++) {
      const from = leaf[rnd(leaf.length)], to = leaf[rnd(leaf.length)];
      const more = rnd(3) ? {} : rnd(2) ? { offset: 1 } : { units: ['all', 'first', 1][rnd(3)] };
      if (!L.tieProblem(P0(acts, ties, count), from, to, 'FS', undefined, more)) ties.push(tie('t' + i, from, to, more));
    }
    const to = leaf[rnd(leaf.length)], P = P0(acts, ties.filter(t => t.to !== to), count), got = L.loopSources(P, to);
    for (const from of leaf) if (from !== to) {
      const want = !!L.tieProblem(P, from, to)?.includes('loop'); loops += want;
      assert.equal(got.has(from), want, `loopSources ${k}: ${from} > ${to} ${JSON.stringify(P)}`);
    }
  }
  assert(loops > 100, 'the random plans do reach the loop cases');

  // moving or pasting a row into a repeating group may not make a loop
  const loopy = P0([bar('G', '', { repeat: { chain: { type: 'FS' } } }), bar('a', 'G', { start: '2027-01-04', dur: '5' }), bar('X', '', { dur: '2' }), bar('b', '', { dur: '1' })], [tie('1', 'a', 'X'), tie('2', 'X', 'b')], 3);
  assert.match(L.moveAct(loopy, 'b', 'G').error, /loop/);
  assert.match(L.indentActs({ ...loopy, acts: [loopy.acts[2], loopy.acts[0], loopy.acts[3], loopy.acts[1]] }, ['b'], 1).error, /loop/);
  assert.match(L.pasteActs(loopy, L.clipActs(loopy, 'b'), 'a', mk).error, /loop/);

  // a pasted milestone row is its own milestone, top row or not
  const marks = P0([bar('g', ''), bar('a', 'g', { start: '2027-01-04', dur: '5' }), ms('mc', 'g', { milestoneId: 'm1' })], [tie('t', 'a', 'mc')]);
  for (const root of ['mc', 'g']) {
    const r = L.pasteActs(marks, L.clipActs(marks, root), '', mk), S = { systems: [], milestones: [{ id: 'm1', name: 'mc' }], plan: r.plan };
    L.syncMsRows(S, { milestones: S.milestones, plan: marks }, mk);
    assert.deepEqual(S.milestones.map(m => m.name), ['mc', 'mc copy'], root);
    assert.equal(S.plan.acts.filter(a => a.milestoneId === 'm1').length, 1);
  }

  // paste drops, and reports, per-unit settings that name units now gone or that would do nothing where it lands
  const six = P0([bar('a', '', { start: '2027-01-04', dur: '5', repeat: {} }), bar('b', '', { dur: '1' })], [tie('1', 'a', 'b', { units: 5 })], 6);
  let r = L.pasteActs(L.setUnits(six, [], 4).plan, L.clipActs(six, 'b'), 'b', mk);
  assert.deepEqual(bad(r.plan), []); assert.equal(r.clears.length, 1);
  const inG = P0([bar('G', '', { repeat: {} }), bar('a', 'G', { start: '2027-01-04', dur: '5', unit: { 2: { dur: '9' } } }), bar('z', '', { start: '2027-01-04', dur: '5' })], [], 3);
  r = L.pasteActs(inG, L.clipActs(inG, 'a'), 'z', mk);
  assert.equal(r.plan.acts.find(a => a.id === r.id).unit, undefined); assert.match(r.clears.join(), /per-unit changes/);
  assert.deepEqual(L.pasteActs(inG, L.clipActs(inG, 'a'), 'a', mk).clears, []);

  // with one unit the marks are dormant: ordinary rows, and they return with the units
  const two = P0([bar('G', '', { repeat: { chain: { type: 'FS' } } }), bar('a', 'G', { start: '2027-01-04', dur: '5' }), bar('b', 'G', { dur: '1' }), bar('c', 'G', { dur: '1' })], [tie('0', 'a', 'b'), tie('1', 'b', 'c'), tie('2', 'c', 'b', { offset: 1 })], 3);
  assert.deepEqual(bad(two), []);
  const one = L.setUnits(two, [], 1).plan, sc = L.planSchedule(one);
  assert.deepEqual(bad(one), []);
  assert.deepEqual(Object.keys(sc.dates).sort(), ['G', 'a', 'b', 'c']);
  assert.equal(L.tieProblem({ ...one, ties: [] }, 'b', 'a'), null);
  assert(L.planSchedule(L.setUnits(one, [], 3).plan).dates['a~3']);

  // approving a card that adds a milestone, then taking it back, is not "edited again"
  const base = P0([bar('a', '', { start: '2027-01-04', dur: '5' })]);
  base.opps = [{ id: 'o', name: 'O', status: 'Idea', changes: [{ op: 'actAdd', act: ms('new1', ''), ties: [tie('t9', 'a', 'new1')] }] }];
  const S = { systems: [], milestones: [], plan: L.approveOpp(base, 'o').plan };
  L.syncMsRows(S, { milestones: [], plan: base }, mk);
  S.plan = L.syncUnitRows(S.plan, [{ id: S.milestones[0].id, perUnit: '1' }]);
  assert.deepEqual(L.revertOpp(S.plan, 'o', 'Idea').edited, []);

  // rejecting does not rename a milestone back
  const based = L.approveBaseline(P0([ms('r', '', { name: 'Old', milestoneId: 'm1', start: '2027-01-04' })]), '', '2027-01-01T00:00:00Z', '2027-01-01');
  assert.equal(L.rejectPlan(based, [{ id: 'm1', name: 'New' }]).acts[0].name, 'New');
}
// sprint finding 9: a System on the row; a system's own milestone is linked, never duplicated
{ const L = require('./logic.js'), mk = () => 'new';
  const acts = [{ id: 'r', p: '', name: 'Start-up', kind: 'ms', start: '2027-01-04' }];
  const set = L.editAct({ ...L.emptyPlan(), acts }, { ...acts[0], systemId: 's1' }, mk).plan;
  assert.equal(set.acts[0].systemId, 's1');
  assert.equal(L.editAct(set, { id: 'r', name: 'Start-up', kind: 'ms', start: '2027-01-04' }, mk).plan.acts[0].systemId, 's1', 'left alone when not given');
  const S = { systems: [], milestones: [{ id: 'own', name: 'Start-up', systemId: 's1' }], plan: { ...L.emptyPlan(), acts: L.emptyPlan().acts.concat(acts.map(a => ({ ...a }))) } };
  L.syncMsRows(S, { milestones: S.milestones, plan: { acts: [] } }, mk);
  assert.equal(S.milestones.length, 1, 'no project copy of an existing name'); assert(!S.plan.acts[0].milestoneId);
  const was = { milestones: S.milestones, plan: structuredClone(S.plan) };
  S.plan.acts[0].systemId = 's1'; L.syncMsRows(S, was, mk);
  assert.equal(S.plan.acts[0].milestoneId, 'own', 'linked once it has its system');
  const dup = { milestones: [{ id: 'proj', name: 'Start-up' }, ...S.milestones], plan: { ...S.plan, acts: [{ ...S.plan.acts[0], milestoneId: 'proj' }] } };
  assert.deepEqual(L.previewMsLinks(dup).links.map(l => l.milestoneId), ['own'], 'a row on the project copy is offered its own');
}
console.log('all tests passed');
