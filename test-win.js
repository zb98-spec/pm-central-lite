// Windows-readiness checks that run on any OS (no Windows machine needed), plus the browser package's file API (fileApi) with fake pickers.
// Run: node test-win.js. Cannot catch: real file locking, fs.watchFile timing, antivirus, packaging, speed (see BACKLOG Priority 0).
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { run, finish, loadPage, sample, ROOT } = require('./test-lib.js');
const store = require('./store.js'), backup = require('./backup.js'), { readFile, writeFile, addDays, addWork, FILE_SCHEMA } = require('./logic.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-win-'));

(async () => {
  // ---- paths ----
  await run('dataFolder: APPDATA on win32, Application Support on darwin, .config elsewhere; always ends in the app folder', async () => {
    const was = Object.getOwnPropertyDescriptor(process, 'platform'), env = process.env.APPDATA;
    const as = (plat, f) => { Object.defineProperty(process, 'platform', { value: plat }); try { return f(); } finally { Object.defineProperty(process, 'platform', was); } };
    try {
      process.env.APPDATA = path.join(os.tmpdir(), 'AppData-Roaming');
      const w = as('win32', () => store.dataFolder('pm-central-lite'));
      assert.equal(w, path.join(process.env.APPDATA, 'pm-central-lite'));
      assert.equal(as('darwin', () => store.dataFolder('x')), path.join(os.homedir(), 'Library/Application Support', 'x'));
      assert.equal(as('linux', () => store.dataFolder('x')), path.join(os.homedir(), '.config', 'x'));
    } finally { if (env === undefined) delete process.env.APPDATA; else process.env.APPDATA = env; }
  });
  await run('shipped code has no hard-coded Mac/Unix folders or "/" joins (only dataFolder names Library/)', async () => {
    for (const f of ['main.js', 'cli.js', 'mcp-tools.js', 'mcp-server.js', 'backup.js', 'preload.js', 'build-browser.js', 'store.js']) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l) && !/^const dataFolder/.test(l)).join('\n');
      for (const bad of [/Library\//, /['"`]\/(Users|tmp|home|var|etc)\b/, /\.split\(['"]\/['"]\)/, /\+\s*['"]\/['"]\s*\+/, /~\//])
        assert(!bad.test(src), `${f} matches ${bad}`);
    }
  });
  await run('backup file names are legal on Windows (no : < > " | ? *) in every mode, and the temp folder is removable after', async () => {
    const dir = tmp(), file = path.join(dir, 'pmcl.db');
    const db = store.open(file); store.save(db, { milestones: [], systems: [{ id: 's1', name: 'S', nodes: [], baselines: [] }], panes: [], tab: 'wbs' }); db.close();
    for (const m of ['daily', 'set', 'migrate', 'import', 'save', 'quit']) backup(file, m);
    const names = fs.readdirSync(path.join(dir, 'backups'));
    assert(names.length >= 4, names.join());
    for (const n of names) assert(/^[\w.-]+$/.test(n), `illegal file name ${n}`);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['backups', 'pmcl.db'], 'no journal or other files left beside a closed db');
    fs.rmSync(dir, { recursive: true }); // Windows refuses this while a handle is open
    assert(!fs.existsSync(dir));
  });

  // ---- line endings and BOM (Windows editors) ----
  await run('the page runs and saves with CRLF sources (index.html and logic.js)', async () => {
    const lf = await loadPage({ loaded: sample() }), crlf = await loadPage({ loaded: sample(), crlf: true });
    assert.deepEqual(crlf.state().systems[0].nodes, lf.state().systems[0].nodes);
    crlf.ev("S.systems[0].nodes[0].name = 'Renamed'; commit()"); await new Promise(r => setImmediate(r));
    assert.equal(JSON.parse(crlf.host.saves.at(-1).json).systems[0].nodes[0].name, 'Renamed');
  });
  await run('readFile accepts CRLF text and a UTF-8 BOM (Notepad adds one)', async () => {
    const text = JSON.stringify({ schemaVersion: 7, milestones: [], systems: [] }, null, 2).replace(/\n/g, '\r\n');
    assert.deepEqual(readFile(text).systems, []);
    assert.deepEqual(readFile('\uFEFF' + text).systems, []);
  });

  await run('cli.js set accepts a file with a UTF-8 BOM and CRLF (as PowerShell or Notepad write it)', async () => {
    const dir = tmp(), env = { ...process.env, PMCL_DATA: dir }, cli = path.join(ROOT, 'cli.js');
    const db = store.open(path.join(dir, 'pmcl.db')); store.save(db, JSON.parse(sample())); db.close();
    const got = JSON.parse(execFileSync(process.execPath, [cli, 'get'], { env }).toString());
    got.milestones[0].name = 'Via BOM';
    execFileSync(process.execPath, [cli, 'set'], { env, input: '\uFEFF' + JSON.stringify(got, null, 2).replace(/\n/g, '\r\n') });
    const db2 = store.open(path.join(dir, 'pmcl.db')); assert.equal(store.load(db2).milestones[0].name, 'Via BOM'); db2.close();
    fs.rmSync(dir, { recursive: true });
  });

  // ---- time zones ----
  await run('date logic gives the same answers in New York, Tokyo and UTC, including a DST day', async () => {
    const code = `const L=require(${JSON.stringify(path.join(ROOT, 'logic.js'))});
      console.log(JSON.stringify([L.localDay(new Date(2026,2,8,23,30)), L.localDay(new Date(2026,10,1,0,15)), L.addDays('2026-03-07',2), L.addDays('2026-10-31',2), L.addWork('2026-03-06',3), L.addWork('2026-10-30',3)]))`;
    const out = ['America/New_York', 'Asia/Tokyo', 'UTC'].map(TZ => execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ } }).toString());
    assert(out.every(o => o === out[0]), out.join(' | '));
    assert.deepEqual(JSON.parse(out[0]).slice(0, 2), ['2026-03-08', '2026-11-01']);
  });

  // ---- browser package ----
  await run('build-browser.js writes exactly index.html and logic.js', async () => {
    execFileSync(process.execPath, [path.join(ROOT, 'build-browser.js')]);
    assert.deepEqual(fs.readdirSync(path.join(ROOT, 'dist-browser')).sort(), ['index.html', 'logic.js']);
  });

  // fileApi (index.html): the browser's file API, driven with fake pickers. The page itself loads normally; fileApi is a top-level const of its script.
  const fake = content => { // a file handle holding `content`; `writes` records what was written
    const h = { content, writes: [], getFile: async () => ({ text: async () => h.content }), createWritable: async () => { let b; return { write: async t => { b = t; }, close: async () => { h.content = b; h.writes.push(b); } }; } };
    return h;
  };
  const browser = async (h, extra = {}) => {
    const p = await loadPage({ loaded: sample() }); let ticks = [];
    Object.assign(p.ctx, { showOpenFilePicker: async () => [h], showSaveFilePicker: async () => h, setInterval: f => ticks.push(f), ...extra });
    p.ticks = ticks; return p;
  };
  const doc = { milestones: [], systems: [{ id: 's1', name: 'S', nodes: [], baselines: [] }], panes: [], tab: 'wbs' };

  await run('fileApi.load: returns the page form (schemaVersion stripped); an empty file is null', async () => {
    const h = fake(writeFile(doc)), p = await browser(h);
    await p.ev('fileApi.pick(false)');
    assert.deepEqual(JSON.parse(await p.ev('fileApi.load()')), doc);
    h.content = '  \n';
    assert.equal(await p.ev('fileApi.load()'), null);
  });
  await run('fileApi.pick(true) uses the save picker (new file)', async () => {
    const h = fake(''), p = await browser(h); let used = '';
    p.ctx.showSaveFilePicker = async o => { used = o.suggestedName; return h; };
    await p.ev('fileApi.pick(true)');
    assert.equal(used, 'pmcl.json');
  });
  await run('fileApi.save: writes with schemaVersion when base matches; refuses and writes nothing when the file changed outside', async () => {
    const h = fake(writeFile(doc)), p = await browser(h);
    await p.ev('fileApi.pick(false)');
    const base = await p.ev('fileApi.load()'), next = JSON.stringify({ ...doc, tab: 'diagram' });
    const r = await p.ev(`fileApi.save({ json: ${JSON.stringify(next)}, base: ${JSON.stringify(base)} })`);
    assert.equal(r.ok, true); assert.equal(h.writes.length, 1); assert.equal(JSON.parse(h.content).schemaVersion, FILE_SCHEMA);
    h.content = writeFile({ ...doc, tab: 'wbs', milestones: [{ id: 'm9', name: 'Outside' }] }); // someone else edits the file
    const stale = await p.ev(`fileApi.save({ json: ${JSON.stringify(next)}, base: ${JSON.stringify(next)} })`);
    assert.equal(stale.ok, false); assert.equal(JSON.parse(stale.json).milestones[0].id, 'm9'); assert.equal(h.writes.length, 1, 'nothing written');
  });
  await run('fileApi.onReload: calls back only when the file changed since the last load or save', async () => {
    const h = fake(writeFile(doc)), p = await browser(h), got = [];
    await p.ev('fileApi.pick(false)'); await p.ev('fileApi.load()');
    p.ctx.cb = j => got.push(j); await p.ev('fileApi.onReload(cb)');
    const tick = p.ticks.at(-1);
    await tick(); assert.equal(got.length, 0, 'unchanged file: no callback');
    h.content = writeFile({ ...doc, tab: 'diagram' }); await tick();
    assert.equal(got.length, 1); assert.equal(JSON.parse(got[0]).tab, 'diagram');
    await tick(); assert.equal(got.length, 1, 'the same change is not reported twice');
  });
  await run('fileApi.importFile returns the picked file text', async () => {
    const h = fake('{"hello":1}'), p = await browser(h);
    assert.equal(await p.ev('fileApi.importFile()'), '{"hello":1}');
  });
  await run('fileApi.backupNow: asks for the folder once, names files without ":" and writes the text', async () => {
    const files = {}, dir = { getFileHandle: async n => (files[n] = fake('')) }; let asked = 0;
    const p = await browser(fake(''), { showDirectoryPicker: async () => { asked++; return dir; } });
    await p.ev("fileApi.backupNow('one')"); await p.ev("fileApi.backupNow('two')");
    assert.equal(asked, 1);
    const names = Object.keys(files); assert(names.length >= 1 && names.every(n => /^pmcl-backup-[\w.-]+\.json$/.test(n)), names.join());
    assert.equal(files[names.at(-1)].content, 'two');
  });
  await run('fileApi.exportCsv: downloads a data: URL as is, and builds a blob URL for plain text', async () => {
    const made = []; const p = await browser(fake(''), {
      Blob: class { constructor(parts, o) { this.parts = parts; this.type = o.type; } }, URL: { createObjectURL: b => 'blob:' + b.parts[0] },
    });
    p.ctx.document.createElement = () => { const a = { click() { made.push([a.href, a.download]); } }; return a; };
    assert.equal(await p.ev("fileApi.exportCsv('a.csv', 'x,y')"), true);
    await p.ev("fileApi.exportCsv('b.csv', 'data:text/csv,q')");
    assert.deepEqual(made, [['blob:x,y', 'a.csv'], ['data:text/csv,q', 'b.csv']]);
  });
  await run('fileApi.load: an older file is migrated and saved back before the page starts, with the old text offered as a copy; a current file is not rewritten', async () => {
    const old = JSON.stringify({ schemaVersion: FILE_SCHEMA - 1, ...doc }), h = fake(old), made = [], p = await browser(h, {
      Blob: class { constructor(parts) { this.parts = parts; } }, URL: { createObjectURL: b => 'blob:' + b.parts[0] },
    });
    p.ctx.document.createElement = () => { const a = { click() { made.push([a.href, a.download]); } }; return a; };
    await p.ev('fileApi.pick(false)');
    assert.deepEqual(JSON.parse(await p.ev('fileApi.load()')), doc);
    assert.equal(JSON.parse(h.content).schemaVersion, FILE_SCHEMA, 'the file now holds the current schema'); assert.equal(h.writes.length, 1);
    assert.equal(made.length, 1); assert.equal(made[0][0], 'blob:' + old); assert(made[0][1].startsWith(`pmcl-before-schema-${FILE_SCHEMA - 1}-`), 'the old text was downloaded first');
    await p.ev('fileApi.load()'); assert.equal(h.writes.length, 1, 'a current file is left alone'); assert.equal(made.length, 1);
    const newer = fake(JSON.stringify({ schemaVersion: FILE_SCHEMA + 1, ...doc })), q = await browser(newer); await q.ev('fileApi.pick(false)');
    await assert.rejects(q.ev('fileApi.load()'), /newer/i); assert.equal(newer.writes.length, 0, 'a newer file is refused and untouched');
  });
  finish();
})();
