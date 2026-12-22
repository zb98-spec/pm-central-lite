// The projects on this computer. Each project is its own folder with its own pmcl.db (and backups/), listed in projects.json in the data folder.
// The first project, "Main project", is the data that was already there (the data folder itself, dir "."): nothing is moved or migrated.
// New projects live in <data folder>/projects/<name>/. No electron here, so main.js, cli.js and the tests all use it.
const fs = require('fs'), path = require('path');
const REG = 'projects.json', MAIN = { id: 'main', name: 'Main project', dir: '.' };

const read = root => {
  let r; try { r = JSON.parse(fs.readFileSync(path.join(root, REG), 'utf8')); } catch { /* none yet, or unreadable: start from the main project alone */ }
  const list = Array.isArray(r?.projects) ? r.projects.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.dir === 'string') : [];
  if (!list.some(p => p.dir === '.')) list.unshift({ ...MAIN });
  return list;
};
const write = (root, list) => {
  fs.mkdirSync(root, { recursive: true });
  const f = path.join(root, REG), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ projects: list }, null, 1)); fs.renameSync(tmp, f); // a half-written list is never seen
};
const list = root => read(root);
const get = (root, id) => read(root).find(p => p.id === id) || null;
// The database file of a project. A dir that leaves the data folder is refused (the list is a plain file anyone can edit).
const fileOf = (root, p) => {
  const dir = path.resolve(root, p.dir), rel = path.relative(path.resolve(root), dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Project "${p.name}" points outside the data folder.`);
  return path.join(dir, 'pmcl.db');
};
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project'; // legal on Windows and Mac
// A new, empty project (its database is made when it is first opened).
function add(root, name) {
  name = String(name ?? '').trim();
  if (!name) throw new Error('A project needs a name.');
  const all = read(root);
  if (all.some(p => p.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a project called "${name}".`);
  let id = slug(name), n = 2; while (all.some(p => p.id === id) || fs.existsSync(path.join(root, 'projects', id))) id = `${slug(name)}-${n++}`;
  const p = { id, name, dir: path.join('projects', id), created: new Date().toISOString() };
  fs.mkdirSync(path.join(root, p.dir), { recursive: true });
  write(root, [...all, p]);
  return p;
}
function update(root, id, fields) { // rename, or stamp lastOpened
  const all = read(root), p = all.find(x => x.id === id);
  if (!p) throw new Error('No such project.');
  if (fields.name !== undefined) {
    const name = String(fields.name).trim();
    if (!name) throw new Error('A project needs a name.');
    if (all.some(x => x !== p && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a project called "${name}".`);
    fields = { ...fields, name };
  }
  Object.assign(p, fields); write(root, all); return p;
}
const touch = (root, id) => update(root, id, { lastOpened: new Date().toISOString() });
// What the home screen shows about each project, read from its file without opening it for writing: systems, WBS elements and deliverables.
function describe(root, p) {
  const file = fileOf(root, p), out = { ...p, file, exists: fs.existsSync(file) };
  if (!out.exists) return out;
  try {
    const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(file, { readOnly: true });
    try {
      out.systems = db.prepare('select count(*) c from systems').get().c;
      out.items = db.prepare('select count(*) c from nodes').get().c;
    } finally { db.close(); }
  } catch { /* an older or odd file: shown without counts; opening it gives the real message */ }
  return out;
}
module.exports = { list, get, fileOf, add, update, touch, describe, slug, REG };
