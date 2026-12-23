// Shared helpers for test-page.js and test-cli.js (not a test file itself).
// loadPage() runs index.html's own script (and logic.js) in a vm context with a small fake DOM and a fake api,
// so the page's pure functions and handlers can be called from node. Nothing here launches Electron.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = __dirname;
let passed = 0, failed = 0;
async function run(name, fn) {
  try { await fn(); passed++; console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.message || e).split('\n').join('\n     ')); }
}
function finish() { console.log(`${passed} passed, ${failed} failed`); if (failed) process.exitCode = 1; }

const flush = () => new Promise(r => setImmediate(r));
function makeEl() {
  return {
    tagName: 'DIV', value: '', textContent: '', innerHTML: '', dataset: {}, style: {}, returnValue: '', listeners: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(t, f) { (this.listeners[t] ??= []).push(f); },
    querySelector: () => null, querySelectorAll: () => [], closest: () => null,
    focus() {}, select() {}, showModal() {}, close() {}, scrollIntoView() {},
  };
}
// opts: { loaded: json string or null, saveResult: object or fn(payload) -> {ok, json?} }
async function loadPage(opts = {}) {
  const eol = s => (opts.crlf ? s.replace(/\r?\n/g, '\r\n') : s); // opts.crlf: run the sources with Windows line endings
  const html = eol(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const logic = eol(fs.readFileSync(path.join(ROOT, 'logic.js'), 'utf8'));
  const els = {}, docL = {};
  const host = { saves: [], alerts: [], confirms: [], confirmAnswer: true, reload: null, loads: 0, made: [] };
  const document = {
    querySelector: s => (els[s] ??= makeEl()),
    querySelectorAll: () => [],
    addEventListener: (t, f) => (docL[t] ??= []).push(f),
    activeElement: { tagName: 'BODY' },
    createElement: () => { const e = Object.assign(makeEl(), { remove() { e.removed = true; } }); host.made.push(e); return e; },
    body: { append() {} },
  };
  const api = {
    load: async () => { host.loads++; return opts.loaded ?? null; },
    save: async p => {
      host.saves.push(p);
      const r = typeof opts.saveResult === 'function' ? opts.saveResult(p) : opts.saveResult;
      return r || { ok: true };
    },
    saveNow: p => { (host.now ??= []).push(p); return true; },
    onReload: cb => { host.reload = cb; },
    ...(opts.projects ? { projects: opts.projects } : {}), // the Electron app has projects; the browser version does not
  };
  const ctx = {
    document, api, console, setTimeout, clearTimeout, dlg: makeEl(),
    alert: m => host.alerts.push(m),
    addEventListener: (t, f) => (docL['window ' + t] ??= []).push(f), // window events: fire('window beforeunload')
    confirm: m => { host.confirms.push(m); return host.confirmAnswer; },
  };
  vm.createContext(ctx);
  vm.runInContext(logic, ctx);
  vm.runInContext(script, ctx);
  await flush(); await flush();
  return {
    ctx, host, els,
    ev: code => vm.runInContext(code, ctx),
    state: () => JSON.parse(vm.runInContext('JSON.stringify(S)', ctx)),
    fire(type, e) { (docL[type] || []).forEach(f => f(e)); },
    card() { return els['#card']; },
    closeCard(returnValue) { const c = els['#card']; c.returnValue = returnValue; (c.listeners.close || []).forEach(f => f()); },
    setVal(id, v) { vm.runInContext(`$(${JSON.stringify('#' + id)}).value = ${JSON.stringify(v)}`, ctx); },
  };
}
// A small sample: one system, two WBS elements, three deliverables (two tagged, one untagged).
const MS = [{ id: 'm1', name: 'Design freeze', description: 'Design locked', goal: 'No open design changes' }, { id: 'm2', name: 'Build' }];
function sample() {
  return JSON.stringify({
    milestones: MS,
    systems: [{ id: 's1', name: 'Sys', nodes: [
      { id: 'w1', p: '', t: 'w', name: 'Scope A' },
      { id: 'w2', p: 'w1', t: 'w', name: 'Sub B' },
      { id: 'd1', p: 'w2', t: 'd', name: 'Spec', ms: 'm1', status: 'In progress' },
      { id: 'd2', p: 'w1', t: 'd', name: 'Plan' },
      { id: 'w3', p: '', t: 'w', name: 'Scope C' },
      { id: 'd3', p: 'w3', t: 'd', name: 'Test', ms: 'm2' }], baselines: [] }],
    panes: [{ sys: 's1', view: 'tree', collapsed: {}, sel: null }], tab: 'wbs', fp: 0,
  });
}
module.exports = { run, finish, loadPage, sample, MS, ROOT };
