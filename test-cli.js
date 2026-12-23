// cli.js and backup.js, run as child processes against temp data folders (PMCL_DATA). Never touches live data.
// Run: node test-cli.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const { run, finish, ROOT } = require('./test-lib.js');
const store = require('./store.js'), backup = require('./backup.js');
const CLI = path.join(ROOT, 'cli.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-cli-'));
const cli = (args, dir, input = '') => spawnSync(process.execPath, [CLI, ...args], { env: { ...process.env, PMCL_DATA: dir }, input, encoding: 'utf8' });
const backups = dir => (fs.existsSync(path.join(dir, 'backups')) ? fs.readdirSync(path.join(dir, 'backups')) : []);
const S = () => ({
  milestones: [{ id: 'm1', name: 'Design freeze' }],
  systems: [{ id: 's1', name: 'Sys', nodes: [
    { id: 'w1', p: '', t: 'w', name: 'Root' },
    { id: 'd1', p: 'w1', t: 'd', name: 'Deliv', ms: 'm1', status: 'Complete' }], baselines: [] }],
  panes: [{ sys: 's1', view: 'tree', collapsed: {}, sel: null }], tab: 'wbs', fp: 0,
});

(async () => {
  await run('get on a new folder prints an empty state with a base, and creates the db', async () => {
    const dir = tmp();
    const r = cli(['get'], dir);
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout);
    assert(got._base, 'a new database still has a base (#37)');
    assert(!got.systems, 'no systems yet');
    assert(fs.existsSync(path.join(dir, 'pmcl.db')));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('no argument prints usage', async () => {
    const dir = tmp();
    const r = cli([], dir);
    assert(r.stdout.includes('usage: node cli.js get|set'));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set writes a valid state, backs up the old one first, and get returns it', async () => {
    const dir = tmp();
    store.save(store.open(path.join(dir, 'pmcl.db')), { milestones: [], systems: [], panes: [], tab: 'wbs', fp: 0 });
    const before = backups(dir).length;
    const base = JSON.parse(cli(['get'], dir).stdout)._base;
    const r = cli(['set'], dir, JSON.stringify({ ...S(), _base: base }));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(backups(dir).length, before + 1, 'one backup per set');
    const g = JSON.parse(cli(['get'], dir).stdout);
    const d1 = { ...g.systems[0].nodes[1] };
    assert(d1.updated, 'set stamps a deliverable it changes (Last updated)');
    delete d1.updated;
    const today = require('./logic.js').localDay();
    assert.deepEqual(d1, { id: 'd1', p: 'w1', t: 'd', name: 'Deliv', ms: 'm1', status: 'Complete', actualStart: today, actualFinish: today }, 'a new Complete deliverable gets its actual dates (#67)');
    assert.deepEqual(g.milestones, [{ id: 'm1', name: 'Design freeze' }]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set rejects invalid data: nothing written, no backup taken', async () => {
    const dir = tmp();
    store.save(store.open(path.join(dir, 'pmcl.db')), S());
    const before = JSON.parse(cli(['get'], dir).stdout), n = backups(dir).length;
    const bad = S(); bad.systems[0].nodes.push({ id: 'o', p: 'missing', t: 'w', name: 'Orphan' });
    const r = cli(['set'], dir, JSON.stringify(bad));
    assert.equal(r.status, 1);
    assert(r.stderr.includes('Rejected, nothing written'));
    assert.deepEqual(JSON.parse(cli(['get'], dir).stdout), before, 'data unchanged');
    assert.equal(backups(dir).length, n, 'no backup for a rejected set');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set rejects a state with no systems array', async () => {
    const dir = tmp();
    store.save(store.open(path.join(dir, 'pmcl.db')), S());
    const base = JSON.parse(cli(['get'], dir).stdout)._base;
    const r = cli(['set'], dir, JSON.stringify({ milestones: [], _base: base }));
    assert.equal(r.status, 1);
    assert(r.stderr.includes('state needs a systems array'));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set with text that is not JSON exits with an error and changes nothing', async () => {
    const dir = tmp();
    store.save(store.open(path.join(dir, 'pmcl.db')), S());
    const before = JSON.parse(cli(['get'], dir).stdout);
    const r = cli(['set'], dir, '{not json');
    assert.notEqual(r.status, 0);
    assert.deepEqual(JSON.parse(cli(['get'], dir).stdout), before);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('get on an older (schema 2) db is refused: nothing changed, no backup (schemas 1-3 are not migrated)', async () => {
    const dir = tmp(), file = path.join(dir, 'pmcl.db');
    const o = new DatabaseSync(file);
    o.exec(`create table meta(key text primary key, value text not null);
      insert into meta values('schema','2');`);
    o.close();
    const before = fs.readFileSync(file);
    const r = cli(['get'], dir);
    assert.notEqual(r.status, 0, 'get exits with an error');
    assert(r.stderr.includes('migrates from schema 4 only'), r.stderr);
    assert.deepEqual(fs.readFileSync(file), before, 'the file is unchanged');
    assert.equal(backups(dir).length, 0, 'no backup taken');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // backup.js
  await run('backup keeps the newest 30 files', async () => {
    const dir = tmp(), file = path.join(dir, 'pmcl.db');
    fs.writeFileSync(file, 'db');
    fs.mkdirSync(path.join(dir, 'backups'));
    for (let i = 0; i < 35; i++) fs.writeFileSync(path.join(dir, 'backups', `pmcl-2000-01-${String(i + 1).padStart(2, '0')}T00-00-00-000Z.db`), 'old');
    backup(file, 'set');
    const left = backups(dir).sort();
    assert.equal(left.length, 30);
    assert(!left.includes('pmcl-2000-01-06T00-00-00-000Z.db'), 'the oldest files go (36 files, 6 removed)');
    assert(left.includes('pmcl-2000-01-07T00-00-00-000Z.db'), 'the 30 newest stay');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('automatic backups (save, quit) keep their own newest 10 and leave the others alone', async () => {
    const dir = tmp(), file = path.join(dir, 'pmcl.db');
    fs.writeFileSync(file, 'db');
    fs.mkdirSync(path.join(dir, 'backups'));
    for (let i = 0; i < 30; i++) fs.writeFileSync(path.join(dir, 'backups', `pmcl-2000-01-${String(i + 1).padStart(2, '0')}T00-00-00-000Z.db`), 'old');
    for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(dir, 'backups', `pmcl-auto-2000-01-${String(i + 1).padStart(2, '0')}T00-00-00-000Z.db`), 'old');
    backup(file, 'save');
    const left = backups(dir);
    assert.equal(left.filter(f => f.startsWith('pmcl-auto-')).length, 10, 'newest 10 automatic copies');
    assert.equal(left.filter(f => !f.startsWith('pmcl-auto-')).length, 30, 'the other 30 untouched');
    assert(!left.includes('pmcl-auto-2000-01-03T00-00-00-000Z.db') && left.includes('pmcl-auto-2000-01-04T00-00-00-000Z.db'), 'oldest automatic copies go');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('daily backup is taken once per day', async () => {
    const dir = tmp(), file = path.join(dir, 'pmcl.db');
    fs.writeFileSync(file, 'db');
    backup(file, 'daily'); backup(file, 'daily');
    const today = new Date().toISOString().slice(0, 10);
    assert.deepEqual(backups(dir), [`pmcl-${today}.db`]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('backup does nothing when there is no db yet', async () => {
    const dir = tmp();
    backup(path.join(dir, 'pmcl.db'), 'set');
    assert.equal(fs.existsSync(path.join(dir, 'backups')), false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // zero systems (#48), a stale base (#38), change lists (#42), and the live-folder migration guard (#36)
  const withEnv = (extra, drop = []) => { const e = { ...process.env }; for (const k of ['PMCL_DATA', 'PMCL_ALLOW_MIGRATE', ...drop]) delete e[k]; return { ...e, ...extra }; };
  const runCli = (args, env, input = '') => spawnSync(process.execPath, [CLI, ...args], { env, input, encoding: 'utf8' });
  const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-home-'));
  const liveOf = h => path.join(h, process.platform === 'darwin' ? 'Library/Application Support' : '.config', 'pm-central-lite');
  const oldDb = file => { // a schema-4 database (migrates to the current schema)
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const o = new DatabaseSync(file);
    o.exec(`create table meta(key text primary key, value text not null);
      create table systems(id text primary key, pos integer not null, name text not null);
      create table nodes(system_id text not null, id text not null, pos integer not null, parent_id text not null, type text not null, name text not null, note text, ms text, primary key(system_id, id));
      create table baselines(system_id text not null, rev integer not null, pos integer not null, date text not null, note text, primary key(system_id, rev));
      create table baseline_nodes(system_id text not null, rev integer not null, pos integer not null, id text not null, parent_id text not null, type text not null, name text not null, note text, ms text, primary key(system_id, rev, pos));
      insert into meta values('schema','4'), ('panes','[]'), ('tab','"wbs"'), ('fp','0');`);
    o.close();
  };
  const schemaOf = file => { const o = new DatabaseSync(file), v = o.prepare("select value from meta where key='schema'").get().value; o.close(); return v; };
  await run('set rejects a state with zero systems (#48)', async () => {
    const dir = tmp();
    store.save(store.open(path.join(dir, 'pmcl.db')), S());
    const base = JSON.parse(cli(['get'], dir).stdout)._base;
    const r = cli(['set'], dir, JSON.stringify({ milestones: [], systems: [], panes: [], tab: 'wbs', _base: base }));
    assert.equal(r.status, 1);
    assert(r.stderr.includes('needs at least one system'), r.stderr);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set on a stale base is refused, writes nothing and takes no backup (#38)', async () => {
    const dir = tmp();
    store.save(store.open(path.join(dir, 'pmcl.db')), S());
    const old = JSON.parse(cli(['get'], dir).stdout);
    const adb = store.open(path.join(dir, 'pmcl.db')), now = store.load(adb); now.systems[0].nodes[0].name = 'Changed in the app'; store.save(adb, now); adb.close();
    const n = backups(dir).length, stored = JSON.parse(cli(['get'], dir).stdout);
    const r = cli(['set'], dir, JSON.stringify(old));
    assert.equal(r.status, 1);
    assert(/changed after your get/.test(r.stderr), r.stderr);
    assert.equal(backups(dir).length, n, 'no backup for a refused set');
    assert.equal(JSON.parse(cli(['get'], dir).stdout).systems[0].nodes[0].name, stored.systems[0].nodes[0].name, 'the app edit is kept');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set without change lists keeps the approved baseline changes (#42)', async () => {
    const dir = tmp(), approved = { at: '2026-01-01T00:00:00.000Z', item: 'd1', code: '1.1', name: 'Deliv', kind: 'added', field: null, old: null, new: null };
    const s = S();
    s.systems[0].baselines = [{ rev: 1, date: '2026-01-01T00:00:00.000Z', note: '', nodes: [{ id: 'w1', p: '', t: 'w', name: 'Root' }], changes: [approved] }];
    store.save(store.open(path.join(dir, 'pmcl.db')), s);
    const got = JSON.parse(cli(['get'], dir).stdout);
    delete got.systems[0].changes; delete got.systems[0].baselines[0].changes; // a file built without the change log
    const r = cli(['set'], dir, JSON.stringify(got));
    assert.equal(r.status, 0, r.stderr);
    const after = JSON.parse(cli(['get'], dir).stdout);
    assert.equal(after.systems[0].baselines[0].changes.length, 1, 'approved change kept');
    assert.equal(after.systems[0].changes.length, 1, 'pending log recomputed (the deliverable is new since the baseline)');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('live data is not migrated by cli.js unless asked (#36): default path and PMCL_DATA at the live folder', async () => {
    if (process.platform === 'win32') return;
    const h = home(), live = liveOf(h), file = path.join(live, 'pmcl.db');
    oldDb(file);
    const before = fs.readFileSync(file);
    for (const env of [withEnv({ HOME: h }, ['PMCL_DATA']), withEnv({ HOME: h, PMCL_DATA: live })]) {
      const r = runCli(['get'], env);
      assert.notEqual(r.status, 0, 'refused');
      assert(/Migrations run from the live folder/.test(r.stderr), r.stderr);
    }
    assert.deepEqual(fs.readFileSync(file), before, 'the live db is unchanged');
    assert(!fs.existsSync(path.join(live, 'backups')), 'no backup for a refused migration');
    assert.equal(runCli(['get'], withEnv({ HOME: h, PMCL_ALLOW_MIGRATE: '1' }, ['PMCL_DATA'])).status, 0, 'the flag migrates');
    assert.equal(schemaOf(file), '8');
    fs.rmSync(h, { recursive: true, force: true });
  });
  await run('a copy folder whose pmcl.db links to the live db is refused, and the live db is unchanged (#20)', async () => {
    if (process.platform === 'win32') return;
    const h = home(), live = liveOf(h), file = path.join(live, 'pmcl.db');
    oldDb(file);
    const before = fs.readFileSync(file);
    const copy = tmp();
    fs.symlinkSync(file, path.join(copy, 'pmcl.db'));
    const r = runCli(['get'], withEnv({ HOME: h, PMCL_DATA: copy }));
    assert.notEqual(r.status, 0, 'refused');
    assert(/Migrations run from the live folder/.test(r.stderr), r.stderr);
    assert.deepEqual(fs.readFileSync(file), before, 'the live db is unchanged');
    assert(!fs.existsSync(path.join(copy, 'backups')), 'no backup in the copy folder');
    fs.rmSync(h, { recursive: true, force: true }); fs.rmSync(copy, { recursive: true, force: true });
  });
  await run('a dev copy (PMCL_DATA set to another folder) still migrates (#36)', async () => {
    const dir = tmp(); oldDb(path.join(dir, 'pmcl.db'));
    assert.equal(runCli(['get'], withEnv({ PMCL_DATA: dir })).status, 0);
    assert.equal(schemaOf(path.join(dir, 'pmcl.db')), '8');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set recomputes the pending change log from the data, ignoring the file (#pending-log)', async () => {
    const dir = tmp();
    const seeded = S();
    seeded.systems[0].baselines = [{ rev: 1, date: '2026-01-01', note: 'first', changes: [], nodes: JSON.parse(JSON.stringify(seeded.systems[0].nodes)) }];
    const db = store.open(path.join(dir, 'pmcl.db')); store.save(db, seeded); db.close();
    const got = JSON.parse(cli(['get'], dir).stdout);
    got.systems[0].nodes[0].name = 'Root renamed';
    got.systems[0].changes = [{ at: '2001-01-01T00:00:00.000Z', item: 'zz', code: '9', name: 'Bogus', kind: 'added', field: null, old: null, new: null }];
    const r = cli(['set'], dir, JSON.stringify(got));
    assert.equal(r.status, 0, r.stderr);
    const after = store.open(path.join(dir, 'pmcl.db'));
    const pending = store.load(after).systems[0].changes;
    after.close();
    assert.equal(pending.length, 1, 'one pending change, from the data');
    assert.equal(pending[0].item, 'w1', 'the rename, not the bogus entry from the file');
    assert.equal(pending[0].kind, 'changed');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set stamps actual dates and works out planned dates, as the app does (#67)', async () => {
    const dir = tmp(), seeded = S();
    seeded.systems[0].cp = { start: '2027-01-04', links: [] };
    seeded.systems[0].nodes.push({ id: 'd2', p: 'w1', t: 'd', name: 'Timed', status: 'Not started' }, { id: 'd3', p: 'w1', t: 'd', name: 'Done soon', status: 'Not started' });
    const db = store.open(path.join(dir, 'pmcl.db')); store.save(db, seeded); db.close();
    const got = JSON.parse(cli(['get'], dir).stdout), n = id => got.systems[0].nodes.find(x => x.id === id);
    n('d2').dur = '4'; n('d3').status = 'Complete';
    const r = cli(['set'], dir, JSON.stringify(got));
    assert.equal(r.status, 0, r.stderr);
    const after = store.open(path.join(dir, 'pmcl.db')), st = store.load(after); after.close();
    const m = id => st.systems[0].nodes.find(x => x.id === id);
    assert.deepEqual([m('d2').plannedStart, m('d2').plannedFinish], ['2027-01-04', '2027-01-07'], 'a new duration sets the planned dates');
    assert.equal(m('d3').actualFinish, require('./logic.js').localDay(), 'Complete stamps the actual finish');
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('set refuses a critical path chain of more than 250 linked deliverables (#65)', async () => {
    const dir = tmp(), seeded = S(), sys = seeded.systems[0];
    for (let i = 0; i < 251; i++) sys.nodes.push({ id: 'x' + i, p: 'w1', t: 'd', name: 'x' + i, dur: '1' });
    sys.cp = { start: '2027-01-04', links: Array.from({ length: 250 }, (_, i) => ['x' + i, 'x' + (i + 1)]) };
    const db = store.open(path.join(dir, 'pmcl.db')); store.save(db, S()); db.close();
    const got = JSON.parse(cli(['get'], dir).stdout); Object.assign(got, { systems: seeded.systems });
    const r = cli(['set'], dir, JSON.stringify(got));
    assert.notEqual(r.status, 0); assert(/chain of more than 250/.test(r.stderr + r.stdout), r.stderr);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('projects: the list, and PMCL_PROJECT picks a project other than the main one', async () => {
    const dir = tmp(), pr = require('./projects.js');
    const main = store.open(path.join(dir, 'pmcl.db')); store.save(main, S()); main.close();
    const other = pr.add(dir, 'Second job'), env = { ...process.env, PMCL_DATA: dir, PMCL_PROJECT: other.id };
    const list = JSON.parse(cli(['projects'], dir).stdout); assert.deepEqual(list.map(p => p.id), ['main', 'second-job']); assert.equal(list[1].file, path.join(dir, 'projects', 'second-job', 'pmcl.db'));
    assert(!fs.existsSync(list[1].file), 'listing creates no database');
    const get = (e, args = ['get'], input = '') => spawnSync(process.execPath, [CLI, ...args], { env: e, input, encoding: 'utf8' });
    const empty = JSON.parse(get(env).stdout); assert(!empty.systems, 'the other project is empty: it is not the main one'); assert(fs.existsSync(list[1].file));
    const next = { ...S(), _base: empty._base }; next.systems[0].name = 'Other'; assert.equal(get(env, ['set'], JSON.stringify(next)).status, 0);
    assert.equal(JSON.parse(get({ ...process.env, PMCL_DATA: dir }).stdout).systems[0].name, 'Sys', 'the main project is untouched by that write');
    assert.equal(JSON.parse(get(env).stdout).systems[0].name, 'Other', 'the project has what was set');
    const bad = get({ ...env, PMCL_PROJECT: 'nope' }); assert.equal(bad.status, 1); assert(/No project "nope"/.test(bad.stderr));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  finish();
})();
