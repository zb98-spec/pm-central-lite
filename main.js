const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path'), fs = require('fs'), backup = require('./backup'), store = require('./store');

// Live data: the packaged app and cli.js use the 'pm-central-lite' folder.
// Dev runs (npm start) use 'pm-central-lite-dev', a separate copy made once from live, so development never writes to live data.
// PMCL_DATA overrides both (cli.js honours it too).
const live = path.join(app.getPath('appData'), 'pm-central-lite'), dev = path.join(app.getPath('appData'), 'pm-central-lite-dev');
app.setPath('userData', process.env.PMCL_DATA || (app.isPackaged ? live : dev));
// Older databases are migrated by the packaged app only when PMCL_ALLOW_MIGRATE is set (#36). A dev run migrates its own copy,
// but not the live folder (PMCL_DATA can point there).
const projects = require('./projects'), root = app.getPath('userData'); // the data folder: projects.json, the main project's pmcl.db and backups, and projects/
const liveDb = path.join(live, 'pmcl.db'); // what a first dev run copies
app.whenReady().then(() => {
  let db = null, file = '', cur = null, last = null, saves = 0, win = null; // the open project (none while the home screen shows)
  try { // startup: any failure here is shown, not thrown (#24)
    if (!app.isPackaged && !process.env.PMCL_DATA && !fs.existsSync(path.join(root, 'pmcl.db')) && fs.existsSync(liveDb))
      fs.copyFileSync(liveDb, path.join(root, 'pmcl.db')); // first dev run: copy live data (the main project), then never write to it
    projects.list(root);
  } catch (e) {
    const why = String((e && e.message) || e);
    try { dialog.showErrorBox('PM-Central Lite could not start', `${why}\n\nNothing was changed. Data folder: ${root}`); }
    catch (e2) { console.error('could not show the startup error:', e2 && e2.message); }
    finally { app.quit(); }
    return;
  }
  // Open a project: its database (migrated only where allowed, #36), a daily backup, and the watch for outside edits (cli.js, Claude).
  // Older databases are migrated by the packaged app only when PMCL_ALLOW_MIGRATE is set; a dev run migrates its own copy, but not live data.
  const watch = f => fs.watchFile(f, { interval: 300 }, () => { // a poll that fails (a locked database, say) is logged and retried on the next tick (#50)
    try { if (!db || f !== file) return; const j = store.storedText(db); if (j !== last) { last = j; win.webContents.send('reload', j); } }
    catch (e) { console.error('reload check failed, retrying:', e && e.message); }
  });
  const closeProject = () => {
    if (!db) return;
    fs.unwatchFile(file);
    if (saves) try { backup(file, 'quit'); } catch (e) { console.error('quit backup failed:', e && e.message); } // only if this run saved something
    try { db.close(); } catch (e) { console.error('close failed:', e && e.message); }
    db = null; cur = null; saves = 0; win?.setTitle('PM-Central Lite');
  };
  const openProject = id => {
    const p = projects.get(root, id);
    if (!p) throw new Error('No such project.');
    const f = projects.fileOf(root, p);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const allowMigrate = !!process.env.PMCL_ALLOW_MIGRATE || (!app.isPackaged && !store.isInside(f, live)); // every project in the live folder is live data (#20, #74)
    backup(f, 'daily');
    const d = store.open(f, { allowMigrate }), text = store.storedText(d); // a refusal throws here: the home screen shows it and no project is open
    closeProject();
    db = d; file = f; cur = p; last = text; saves = 0;
    projects.touch(root, id); watch(f); win?.setTitle(`PM-Central Lite: ${p.name}`);
    return { id: p.id, name: p.name };
  };
  const wrap = fn => async (_, ...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; } };
  ipcMain.handle('projects:list', wrap(() => ({ projects: projects.list(root).map(p => projects.describe(root, p)), current: cur?.id || null })));
  ipcMain.handle('projects:current', () => (cur ? { id: cur.id, name: cur.name } : null));
  ipcMain.handle('projects:open', wrap(id => ({ project: openProject(id) })));
  ipcMain.handle('projects:create', wrap(name => ({ project: openProject(projects.add(root, name).id) }))); // a new project starts empty
  ipcMain.handle('projects:rename', wrap((id, name) => { projects.update(root, id, { name }); if (cur?.id === id) { cur.name = String(name).trim(); win?.setTitle(`PM-Central Lite: ${cur.name}`); } return {}; }));
  ipcMain.handle('projects:home', () => { closeProject(); }); // back to the home screen
  const need = () => { if (!db) throw new Error('No project is open.'); return db; };
  ipcMain.handle('load', () => last = store.storedText(need()));
  // check and write in one transaction, so a cli.js set cannot land between them (#55); store.saveFromPage holds the rule
  // a backup every 20 accepted saves, besides the daily one (backup.js keeps these apart)
  ipcMain.handle('save', (_, { json, base }) => { const r = store.saveFromPage(need(), json, base); last = r.json; if (r.ok) { ownFrom = base; own = r.json; } if (r.ok && ++saves % 20 === 0) backup(file, 'save'); return r; });
  // the page's last save as its window closes (a field still being edited). base may be the one behind the save that just went through
  let ownFrom = null, own = null;
  ipcMain.on('saveNow', (e, { json, base }) => {
    try { const r = store.saveFromPage(need(), json, base === ownFrom ? own : base); last = r.json; e.returnValue = r.ok; }
    catch (err) { console.error('last save failed:', err && err.message); e.returnValue = false; }
  });
  app.on('will-quit', closeProject); // after the windows have unloaded (before-quit comes first, and saveNow needs the database)
  ipcMain.handle('exportCsv', async (_, { name, text }) => { // save dialog, then write the file (no page downloads needed)
    const r = await dialog.showSaveDialog({ defaultPath: name, filters: [{ name: path.extname(name).slice(1).toUpperCase(), extensions: [path.extname(name).slice(1)] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, text.startsWith('data:image/png;base64,') ? Buffer.from(text.slice(22), 'base64') : text, text.startsWith('data:image/png') ? undefined : 'utf8'); // PNG arrives as a data URL
    return true;
  });
  ipcMain.handle('importFile', async (_, kind) => { // open dialog, then the file's text (null when cancelled)
    const sched = kind === 'sched'; // a P6 or Project file for decide-by dates: {name, text}
    const r = await dialog.showOpenDialog({ filters: [sched ? { name: 'P6 or Project', extensions: ['xer', 'xml'] } : { name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (!sched) return fs.readFileSync(r.filePaths[0], 'utf8');
    const buf = fs.readFileSync(r.filePaths[0]), text = buf.toString('utf8');
    return { name: path.basename(r.filePaths[0]), text: text.includes('\uFFFD') ? buf.toString('latin1') : text }; // XER files are often not UTF-8
  });
  ipcMain.handle('exportPdf', async (_, { name, html, paper }) => { // save dialog, then print the page's HTML in a hidden window
    const r = await dialog.showSaveDialog({ defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return false;
    const tmp = path.join(app.getPath('temp'), `pmcl-print-${process.pid}.html`);
    const view = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
    try {
      fs.writeFileSync(tmp, html, 'utf8');
      await view.loadFile(tmp);
      fs.writeFileSync(r.filePath, await view.webContents.printToPDF({ pageSize: paper === 'tabloid' ? 'Tabloid' : 'Letter', landscape: true, printBackground: true, preferCSSPageSize: true }));
    } finally { view.destroy(); fs.rmSync(tmp, { force: true }); }
    return true;
  });
  ipcMain.handle('backups:list', () => { need(); return store.listBackups(file); });
  ipcMain.handle('backups:restore', wrap(name => { store.restoreBackup(need(), file, name); last = store.storedText(db); return {}; })); // the page reloads itself
  ipcMain.handle('backupNow', () => { need(); backup(file, 'import'); }); // the db copy goes in backups/ beside it, before an import replaces the data
  win = new BrowserWindow({ width: 1400, height: 900, title: 'PM-Central Lite', webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.removeMenu?.();
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
