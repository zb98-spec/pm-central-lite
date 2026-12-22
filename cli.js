// Usage: node cli.js get > state.json   |   node cli.js set < state.json   (set validates, backs up first, and refuses a file
// whose data changed since its get: the file carries a _base fingerprint that set checks and removes)
// Reads/writes the same SQLite db the app uses; a running app live-reloads on `set`. Backups: <data folder>/backups
const path = require('path'), fs = require('fs');
const { keepChanges } = require('./logic.js'), store = require('./store.js');
const liveFolder = store.dataFolder('pm-central-lite');
const file = process.env.PMCL_DATA ? path.join(process.env.PMCL_DATA, 'pmcl.db') : path.join(liveFolder, 'pmcl.db');
// Live data is migrated only on request (PMCL_ALLOW_MIGRATE=1). A dev copy (PMCL_DATA set to another folder) migrates freely.
// PMCL_DATA pointed at the live folder is live data too, so it is not migrated without the flag (#36).
// Compares the database file, not the folder: a copy folder whose pmcl.db links to live data is live data (#20).
const pointsAtLive = !!process.env.PMCL_DATA && store.sameFile(file, path.join(liveFolder, 'pmcl.db'));
const allowMigrate = !!process.env.PMCL_ALLOW_MIGRATE || (!!process.env.PMCL_DATA && !pointsAtLive);
let db;
try { db = store.open(file, { allowMigrate }); }
catch (e) { console.error(e.message); process.exit(1); }
if (process.argv[2] === 'get') console.log(JSON.stringify({ ...(store.load(db) ?? {}), _base: store.revision(db) }));
else if (process.argv[2] === 'set') {
  const { _base, ...S } = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')); // BOM: PowerShell and Notepad add one
  if (!_base) { console.error('Rejected, nothing written: the file has no _base. Run "node cli.js get" and edit that file.'); process.exit(1); }
  // The base check, validation, stamps and write are one guarded transaction (store.commitGuarded, #38); backup only after the check passes.
  let saved;
  try {
    saved = store.commitGuarded(db, file, _base, cur => {
      if (S.plan === undefined && cur?.plan) S.plan = cur.plan; // a file without the schedule keeps the stored one
      return Array.isArray(S.systems) ? keepChanges(S, cur?.systems) : S; // keepChanges: a change log the file leaves out is kept (#42)
    }, 'set');
  } catch (e) {
    if (!(e instanceof store.GuardError)) throw e;
    console.error('Rejected, nothing written:\n' + e.problems.join('\n')); process.exit(1);
  }
  if (!saved) { console.error('Rejected, nothing written: the data changed after your get (the app or another edit). Run get again and redo your edit.'); process.exit(1); }
} else console.log('usage: node cli.js get|set');
