// Page logic from index.html, run through test-lib.js's loader. Run: node test-page.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { run, finish, loadPage, sample, MS } = require('./test-lib.js');
const store = require('./store.js');
// element-like object for run(act, a): a.closest('[data-pane]') returns the pane
const A = (id, extra = '') => `({dataset:{id:${JSON.stringify(id)}${extra}}, closest:()=>({dataset:{pane:'0'}, querySelector:()=>null})})`;

(async () => {
  // ---- Show filter and visibility ----
  await run('showN: WBS always shows; deliverables follow the filter', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'del'"); // the milestone filter is for the Deliverables tab; the WBS page ignores it
    const ids = msf => p.ev(`visible(${JSON.stringify({ msf, collapsed: {} })}, info(S.systems[0].nodes)).map(x => x[0].id).join(' ')`);
    assert.equal(ids(''), 'w1 w2 d1 d2 w3 d3', 'all deliverables');
    assert.equal(ids('none'), 'w1 w2 d2 w3', 'untagged only');
    assert.equal(ids('m1'), 'w1 w2 d1 w3', 'one milestone only');
  });
  await run('visible: depth and collapsed branches', async () => {
    const p = await loadPage({ loaded: sample() });
    const rows = (msf, collapsed) => p.ev(`visible(${JSON.stringify({ msf, collapsed })}, info(S.systems[0].nodes)).map(x => x[0].id + ':' + x[1]).join(' ')`);
    assert.equal(rows('', {}), 'w1:0 w2:1 d1:2 d2:1 w3:0 d3:1');
    assert.equal(rows('', { w1: 1 }), 'w1:0 w3:0 d3:1', 'collapsing hides everything below');
    assert.equal(rows('', { w2: 1 }), 'w1:0 w2:1 d2:1 w3:0 d3:1', 'collapsing a sub-branch');
  });
  await run('msName: Untagged, a milestone name, and a deleted milestone', async () => {
    const p = await loadPage({ loaded: sample() });
    assert.equal(p.ev("msName('none')"), 'Untagged');
    assert.equal(p.ev("msName('m1')"), 'Design freeze');
    assert.equal(p.ev("msName('zzz')"), '(deleted milestone)');
  });

  await run('duplicate selects the copy; search opens the item on the WBS tab, in any system', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.panes[0].sel = 'w2'; duplicate(S.panes[0])");
    const s = p.state();
    assert.equal(s.systems[0].nodes.find(n => n.id === s.panes[0].sel).name, 'Sub B copy');
    assert.equal(s.systems[0].nodes.length, 8, 'the element and its deliverable');
    p.ev("S.tab = 'ov'; S.panes[0].collapsed = { w1: 1, w2: 1 }; S.panes[0].hideD = true");
    assert.equal(p.ev("findItem('nothing like it')"), false);
    assert.equal(p.ev("findItem(searchItems(S.systems).find(x => x.id === 'd1').label)"), true);
    assert.equal(p.ev("S.tab + ' ' + S.panes[0].sel + ' ' + JSON.stringify(S.panes[0].collapsed) + S.panes[0].hideD"), 'wbs d1 {}false');
  });

  // ---- Summary panel ----
  const sumHTML = (p, sel) => p.ev(`summaryHTML(${JSON.stringify({ sys: 's1', view: 'tree', collapsed: {}, sel, msf: '' })}, S.systems[0], info(S.systems[0].nodes))`);
  await run('summary panel: a WBS element counts its deliverables and groups them by milestone', async () => {
    const p = await loadPage({ loaded: sample() });
    const h = sumHTML(p, 'w1');
    assert(h.includes('Scope A'), 'heading names the element');
    assert(h.includes('2 deliverables'), 'two deliverables under Scope A');
    assert.equal((h.match(/<li>/g) || []).length, 2, 'both listed');
    assert(h.includes('class="grp warn"'), 'untagged group is flagged');
  });
  await run('summary panel: a selected deliverable uses its parent; nothing selected means the system', async () => {
    const p = await loadPage({ loaded: sample() });
    assert(sumHTML(p, 'd1').includes('1 deliverable'), 'parent Sub B has one');
    assert(sumHTML(p, null).includes('Sys (system root): 3 deliverables'), 'system root totals');
  });

  // ---- Milestones tab ----
  await run('milestones tab: tagged counts and the description/goal fields', async () => {
    const p = await loadPage({ loaded: sample() });
    const h = p.ev('msEditHTML()');
    assert(/<td>1<td><button type="button" data-act="delms" data-id="m1">/.test(h), 'Design freeze has one tagged deliverable');
    assert(/<td>1<td><button type="button" data-act="delms" data-id="m2">/.test(h), 'Build has one');
    assert(h.includes('Design locked') && h.includes('No open design changes'), 'description and goal shown');
  });

  // ---- Baseline badges and diff text ----
  await run('badges and diff text: new, renamed, moved against the last baseline', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.systems[0].baselines.push({rev:1, date:'2026-01-01T00:00:00.000Z', note:'', nodes: JSON.parse(JSON.stringify(S.systems[0].nodes))})`);
    p.ev(`S.systems[0].nodes.find(n=>n.id==='d2').name='Plan 2'; S.systems[0].nodes.find(n=>n.id==='d2').p='w3'; S.systems[0].nodes.push({id:'n1',p:'',t:'w',name:'New one'})`);
    const b = JSON.parse(p.ev('JSON.stringify(badges(S.systems[0]))'));
    assert.deepEqual(b.n1, ['new', ''], 'new node');
    assert.deepEqual(b.d2, ['renamed', 'r'], 'renamed wins over moved');
    assert.equal(b.w2, undefined, 'unchanged node has no badge');
    const L = JSON.parse(p.ev("JSON.stringify(changesOf(S.systems[0].baselines[0].nodes, S.systems[0].nodes, [], 'x'))"));
    const has = (kind, id, field) => L.some(e => e.kind === kind && e.item === id && (field === undefined || e.field === field));
    assert(has('moved', 'd2'), 'the move is in the change log');
    assert(has('changed', 'd2', 'name'), 'the rename is in the change log');
    assert(has('added', 'n1'), 'the new item is in the change log');
    assert.equal(p.ev("changesOf(S.systems[0].nodes, S.systems[0].nodes, [], 'x').length"), 0, 'no change, no entries');
  });

  // ---- Undo / redo ----
  await run('undo and redo: an add is undone and redone', async () => {
    const p = await loadPage({ loaded: sample() });
    const n = () => p.ev('S.systems[0].nodes.length');
    p.ev("add(S.panes[0], '', 'w', null)");
    assert.equal(n(), 7);
    p.ev('undo()'); assert.equal(n(), 6);
    p.ev('redo()'); assert.equal(n(), 7);
  });
  await run('undo covers milestones too', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.milestones.push({id:'m9', name:'Extra'}); commit()");
    assert.equal(p.ev('S.milestones.length'), 3);
    p.ev('undo()');
    assert.equal(p.ev('S.milestones.length'), 2);
  });
  await run('a new change after an undo clears the redo stack', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("add(S.panes[0], '', 'w', null)"); p.ev('undo()');
    assert.equal(p.ev('hist.redo.length'), 1);
    p.ev("add(S.panes[0], '', 'w', null)");
    assert.equal(p.ev('hist.redo.length'), 0);
  });
  await run('selection-only moves are not undo steps', async () => {
    const p = await loadPage({ loaded: sample() });
    await p.ev(`run('sel', ${A('w1')})`);
    assert.equal(p.ev('hist.undo.length'), 0);
  });
  await run('undo history is capped at 100 steps', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("for (let i = 0; i < 101; i++) add(S.panes[0], '', 'w', null)");
    assert.equal(p.ev('S.systems[0].nodes.length'), 107);
    for (let i = 0; i < 100; i++) p.ev('undo()');
    assert.equal(p.ev('S.systems[0].nodes.length'), 7, 'the 101st step is gone');
    p.ev('undo()');
    assert.equal(p.ev('S.systems[0].nodes.length'), 7, 'nothing more to undo');
  });
  await run('an outside change resets the undo history', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("add(S.panes[0], '', 'w', null)");
    p.host.reload(sample());
    assert.equal(p.ev('hist.undo.length'), 0);
    assert.equal(p.ev('hist.redo.length'), 0);
  });
  await run('Ctrl+Z undoes, and is ignored inside a text field', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("add(S.panes[0], '', 'w', null)");
    const key = (extra) => ({ key: 'z', ctrlKey: true, metaKey: false, shiftKey: false, preventDefault() {}, ...extra });
    p.fire('keydown', key({ target: { tagName: 'INPUT', classList: { contains: () => false }, closest: () => null } }));
    assert.equal(p.ev('S.systems[0].nodes.length'), 7, 'input keeps its own undo');
    p.fire('keydown', key({ target: { tagName: 'DIV', classList: { contains: () => false }, closest: () => null } }));
    assert.equal(p.ev('S.systems[0].nodes.length'), 6, 'Ctrl+Z on the page undoes');
  });

  // ---- Editing guards ----
  await run('refused placements show the NO message and change nothing', async () => {
    const p = await loadPage({ loaded: sample() });
    const before = p.ev('S.systems[0].nodes.length');
    p.ev("S.panes[0].sel = 'd1'; addChild(S.panes[0])");
    p.ev("move(S.panes[0], 'w1', 'w2', null)");
    p.ev("move(S.panes[0], 'd2', 'd1', null)");
    assert.equal(p.ev('S.systems[0].nodes.length'), before);
    assert.equal(p.host.alerts.length, 3);
    assert(p.host.alerts.every(m => m.startsWith('Not allowed')));
  });
  await run('+ Deliverable with a deliverable selected adds a sibling under its parent', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.panes[0].sel = 'd1'; addDel(S.panes[0])");
    const last = p.state().systems[0].nodes.at(-1);
    assert.equal(last.p, 'w2'); assert.equal(last.t, 'd');
  });
  await run('removing a WBS element with children asks first, and Cancel keeps it', async () => {
    const p = await loadPage({ loaded: sample() });
    p.host.confirmAnswer = false;
    p.ev("remove(S.panes[0], 'w1')");
    assert.equal(p.host.confirms.length, 1);
    assert(p.host.confirms[0].includes('“Scope A”'), 'names what goes');
    assert.equal(p.ev('S.systems[0].nodes.length'), 6);
  });
  await run('a keyboard delete always asks, even for a leaf', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("remove(S.panes[0], 'd2', true)");
    assert.equal(p.host.confirms.length, 1);
    assert.equal(p.ev('S.systems[0].nodes.length'), 5);
  });

  // ---- Milestone actions ----
  await run('delete milestone: tags removed everywhere and the pane filter reset', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.panes[0].msf = 'm1'");
    await p.ev(`run('delms', ${A('m1')})`);
    assert.equal(p.state().milestones.length, 1);
    assert.equal(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').ms"), undefined);
    assert.equal(p.ev('S.panes[0].msf'), '');
    assert(p.host.confirms[0].includes('Design freeze'));
  });
  await run('delete milestone: cancel changes nothing', async () => {
    const p = await loadPage({ loaded: sample() });
    p.host.confirmAnswer = false;
    await p.ev(`run('delms', ${A('m1')})`);
    assert.equal(p.state().milestones.length, 2);
    assert.equal(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').ms"), 'm1');
  });
  await run('add milestone: trims, keeps description, drops an empty goal, ignores a blank name', async () => {
    const p = await loadPage({ loaded: sample() });
    const pane = `{dataset:{pane:'0'}, querySelector: s => ({'.newms':{value:' Testing '}, '.newmsdesc':{value:' Desc '}, '.newmsgoal':{value:''}})[s]}`;
    await p.ev(`run('addms', {dataset:{}, closest:()=>(${pane})})`);
    const m = p.state().milestones.at(-1);
    assert.deepEqual(m.name, 'Testing'); assert.equal(m.description, 'Desc'); assert.equal(m.goal, undefined);
    const blank = `{dataset:{pane:'0'}, querySelector: s => ({'.newms':{value:'  '}, '.newmsdesc':{value:''}, '.newmsgoal':{value:''}})[s]}`;
    await p.ev(`run('addms', {dataset:{}, closest:()=>(${blank})})`);
    assert.equal(p.state().milestones.length, 3);
  });

  // ---- Deliverable card ----
  await run('card: Save writes the fields; blank values clear them', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].people = [{ id: 'pAnn', name: 'Ann' }]; S.systems[0].nodes.find(n=>n.id==='d1').status = 'Not started'; resetHist(); openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))");
    Object.entries({ cpar: 'w2', cname: 'Spec', c_manager: 'ann', c_plannedStart: '2027-01-05', c_status: 'In progress', cms: 'm2', cnote: ' hi ' }).forEach(([k, v]) => p.setVal(k, v));
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    const d = p.state().systems[0].nodes.find(n => n.id === 'd1');
    assert.equal(d.manager, 'pAnn', 'a typed name links to the person (case ignored)'); assert.equal(d.plannedStart, '2027-01-05'); assert.equal(d.status, 'In progress');
    assert.equal(d.actualStart, p.ev('localDay()'), 'In progress stamps the actual start');
    assert.equal(d.ms, 'm2'); assert.equal(d.note, 'hi');
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))");
    Object.entries({ cpar: 'w2', cname: 'Spec', c_manager: '', c_plannedStart: '', c_status: '', cms: '', cnote: '' }).forEach(([k, v]) => p.setVal(k, v));
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    const e = p.state().systems[0].nodes.find(n => n.id === 'd1');
    assert.equal(e.manager, undefined); assert.equal(e.plannedStart, undefined); assert.equal(e.status, undefined); assert.equal(e.ms, undefined);
    assert.equal(e.note, '');
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))"); // Complete: actual finish stamped, planned dates locked
    Object.entries({ c_plannedStart: '2027-02-01', c_status: 'Complete' }).forEach(([k, v]) => p.setVal(k, v));
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    const f = p.state().systems[0].nodes.find(n => n.id === 'd1');
    assert.equal(f.actualFinish, p.ev('localDay()'), 'Complete stamps the actual finish');
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))"); // the fake DOM keeps old values: set what the real card would show
    Object.entries({ c_plannedStart: '2027-03-01', c_actualStart: f.actualStart, c_actualFinish: f.actualFinish }).forEach(([k, v]) => p.setVal(k, v));
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').plannedStart, '2027-02-01', 'a Complete card does not change its planned dates');
  });
  await run('card: Cancel (Esc without a save) changes nothing', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))");
    p.setVal('cname', 'Typed');
    p.closeCard('cancel');
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').name, 'Spec');
  });

  // ---- Filter change and startup ----
  await run('changing the Show filter re-renders and does not save (view-only change)', async () => {
    const p = await loadPage({ loaded: sample() });
    const n = p.host.saves.length;
    p.fire('change', { target: { dataset: { act: 'msf' }, value: 'm2', closest: () => ({ dataset: { pane: '0' } }) } });
    assert.equal(p.ev('S.panes[0].msf'), 'm2');
    assert.equal(p.host.saves.length, n, 'a view change is not saved (recommendation 1)');
  });
  await run('startup with nothing saved makes one system and no alert', async () => {
    const p = await loadPage({ loaded: null });
    assert.equal(p.state().systems[0].name, 'System 1');
    assert.deepEqual(p.state().milestones, []);
    assert.equal(p.host.alerts.length, 0);
  });
  await run('startup with bad saved data alerts and names the problem', async () => {
    const bad = JSON.stringify({ milestones: [], systems: [{ id: 's1', name: 'Sys', nodes: [{ id: 'o', p: 'missing', t: 'w', name: 'Orphan' }], baselines: [] }], panes: [{ sys: 's1', collapsed: {}, sel: null }], tab: 'wbs' });
    const p = await loadPage({ loaded: bad });
    assert(p.host.alerts[0].startsWith('Problems in the saved data'));
    assert(p.host.alerts[0].includes('missing parent'));
  });
  await run('outside change: the view takes the disk data and keeps the UI state', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.panes[0].sel = 'w1'");
    const other = JSON.parse(sample()); other.systems[0].nodes.push({ id: 'z1', p: '', t: 'w', name: 'From outside' });
    p.host.reload(JSON.stringify(other));
    assert.equal(p.ev('S.systems[0].nodes.length'), 7);
    assert.equal(p.ev('S.panes[0].sel'), 'w1');
  });
  await run('save conflict: the page takes disk data and alerts', async () => {
    const other = JSON.parse(sample()); other.systems[0].name = 'Renamed outside';
    const p = await loadPage({ loaded: sample(), saveResult: { ok: false, json: JSON.stringify(other) } });
    p.ev("add(S.panes[0], '', 'w', null)");
    await new Promise(r => setImmediate(r));
    assert(p.host.alerts.some(m => m.includes('changed outside the app')), 'alert shown');
    assert.equal(p.ev('S.systems[0].name'), 'Renamed outside');
  });
  // ---- Fixes from the bug review (ERROR_LOG #25-#53) ----
  const tick = () => new Promise(r => setImmediate(r));
  const sysJSON = name => JSON.stringify({ milestones: [], systems: [{ id: 's1', name, nodes: [], baselines: [] }], panes: [{}], tab: 'wbs' });

  await run('card: an Esc after an earlier Save does not save (#25)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))");
    p.setVal('cname', 'First'); p.closeCard('save');
    await tick();
    const n = p.host.saves.length;
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n=>n.id==='d1'))");
    p.setVal('cname', 'Typed');
    (p.card().listeners.close || []).forEach(f => f()); // Esc: the dialog closes and returnValue is left as it was
    await tick();
    assert.equal(p.host.saves.length, n, 'no save on Esc');
    assert.equal(p.state().systems[0].nodes.find(x => x.id === 'd1').name, 'First');
  });
  await run('startup with a validation problem writes nothing back (#27)', async () => {
    const bad = JSON.stringify({ milestones: [], systems: [{ id: 's1', name: 'Sys', nodes: [{ id: 'o', p: 'missing', t: 'w', name: 'Orphan' }], baselines: [] }], panes: [{ sys: 's1', collapsed: {}, sel: null }], tab: 'wbs' });
    const p = await loadPage({ loaded: bad });
    assert.equal(p.host.alerts.length, 1, 'alert shown');
    assert.equal(p.host.saves.length, 0, 'no save at startup');
    assert.equal(p.state().systems[0].nodes[0].p, 'missing', 'data kept as loaded');
  });
  await run('startup: a state without tab or panes still renders (#28)', async () => {
    const p = await loadPage({ loaded: sysJSON('Sys') });
    assert.equal(p.ev('S.tab'), 'wbs');
    assert.equal(p.state().panes.length, 1);
    assert(p.els['#main'].innerHTML.includes('class="pane"'), 'a pane is drawn');
    const q = await loadPage({ loaded: JSON.stringify({ milestones: [], systems: [{ id: 's1', name: 'Sys', nodes: [], baselines: [] }], panes: [{ sys: 's1' }], tab: 'zzz' }) });
    assert.equal(q.ev('S.tab'), 'wbs', 'an invalid tab falls back');
    assert(q.els['#main'].innerHTML.includes('class="pane"'), 'and still renders');
  });
  await run('summary panel: a deliverable on a deleted milestone is counted in an Unknown milestone group (#33)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].nodes.find(n=>n.id==='d2').ms='gone'");
    const h = sumHTML(p, 'w1');
    assert(h.includes('2 deliverables'), 'heading counts both');
    assert(h.includes('<b>Unknown milestone</b> 1'), 'the orphan has its own group');
    assert.equal((h.match(/<li>/g) || []).length, 2, 'both listed');
  });
  await run('save reply older than an outside reload does not overtake it (#39)', async () => {
    let hold = false; const pending = [];
    const p = await loadPage({ loaded: sample(), saveResult: q => (hold ? new Promise(r => pending.push(r)) : { ok: true, json: q.json }) });
    hold = true;
    p.ev("add(S.panes[0], '', 'w', null)"); // in flight, based on the sample
    const B2 = JSON.parse(sample()); B2.systems[0].nodes.push({ id: 'z1', p: '', t: 'w', name: 'From outside' });
    const disk2 = JSON.stringify(B2);
    p.host.reload(disk2); // the outside edit lands while the save is in flight
    hold = false;
    pending[0]({ ok: true, json: 'stale' }); // the reply to the older save arrives late
    await tick(); await tick();
    assert.equal(p.host.saves.at(-1).base, disk2, 'the next save is based on disk, not on the stale reply');
  });
  await run('Show filter: a selected item the filter hides is deselected, and Delete does not touch it (#40)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'del'");
    const msf = v => p.fire('change', { target: { dataset: { act: 'msf' }, value: v, closest: () => ({ dataset: { pane: '0' } }) } });
    p.ev("S.panes[0].sel = 'd2'"); msf('m2');
    assert.equal(p.ev('S.panes[0].sel'), null, 'hidden selection cleared');
    await p.ev(`run('rm', ${A('')})`);
    assert.equal(p.host.confirms.length, 0, 'nothing to delete');
    assert.equal(p.ev('S.systems[0].nodes.length'), 6);
    p.ev("S.panes[0].sel = 'd3'"); msf('m2');
    assert.equal(p.ev('S.panes[0].sel'), 'd3', 'a visible selection stays');
    await p.ev(`run('rm', ${A('')})`);
    assert.equal(p.host.confirms.length, 1, 'a visible item asks first');
    assert.equal(p.ev('S.systems[0].nodes.length'), 5);
  });
  await run('undo of adding a milestone resets a Show filter that named it (#43)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.milestones.push({id:'m9', name:'Extra'}); commit(); S.panes[0].msf = 'm9'");
    p.ev('undo()');
    assert.equal(p.ev('S.panes[0].msf'), '');
  });
  await run('outside change while typing in a milestone text box does not re-render (#45)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.els['#main'].innerHTML = 'MARK';
    p.ctx.document.activeElement = { tagName: 'TEXTAREA' };
    p.host.reload(sample());
    assert.equal(p.els['#main'].innerHTML, 'MARK', 'not re-rendered');
    p.ctx.document.activeElement = { tagName: 'BODY' };
    p.host.reload(sample());
    assert.notEqual(p.els['#main'].innerHTML, 'MARK', 're-rendered when no field has focus');
  });
  await run('deliverable ✕ asks first, and Cancel keeps it (#46)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.host.confirmAnswer = false;
    await p.ev(`run('rmd', ${A('d2')})`);
    assert.equal(p.host.confirms.length, 1, 'asked');
    assert.equal(p.ev('S.systems[0].nodes.length'), 6, 'cancel keeps it');
    p.host.confirmAnswer = true;
    await p.ev(`run('rmd', ${A('d2')})`);
    assert.equal(p.ev('S.systems[0].nodes.length'), 5);
  });
  await run('rename system: an outside reload during the dialog keeps the rename (#47)', async () => {
    const p = await loadPage({ loaded: sample() });
    const pending = p.ev(`run('rensys', ${A('')})`);
    const other = JSON.parse(sample()); other.systems[0].name = 'Outside';
    p.host.reload(JSON.stringify(other));
    p.ev("$('#di').value = 'Renamed'; dlg.returnValue = 'ok'; dlg.onclose()");
    await pending;
    assert.equal(p.ev('S.systems[0].name'), 'Renamed');
  });
  await run('a page with no systems gets System 1 at startup and after an outside reload (#48)', async () => {
    const p = await loadPage({ loaded: JSON.stringify({ milestones: [], systems: [], panes: [{}], tab: 'wbs' }) });
    assert.equal(p.state().systems[0].name, 'System 1');
    p.host.reload(JSON.stringify({ milestones: [], systems: [], panes: [{}], tab: 'wbs' }));
    assert.equal(p.state().systems.length, 1);
    assert(p.els['#main'].innerHTML.includes('System 1'), 'the pane draws');
  });
  await run('Ctrl+Z is ignored on a button or inside the card (#49)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("add(S.panes[0], '', 'w', null)");
    const key = { key: 'z', ctrlKey: true, metaKey: false, shiftKey: false, preventDefault() {} };
    p.fire('keydown', { ...key, target: { tagName: 'BUTTON', classList: { contains: () => false }, closest: () => null } });
    assert.equal(p.ev('S.systems[0].nodes.length'), 7, 'a button keeps its own keys');
    p.fire('keydown', { ...key, target: { tagName: 'DIV', classList: { contains: () => false }, closest: sel => (sel === '#card' ? {} : null) } });
    assert.equal(p.ev('S.systems[0].nodes.length'), 7, 'inside the card');
  });
  await run('a file dropped on the window is prevented, other drags are not (#52)', async () => {
    const p = await loadPage({ loaded: sample() });
    const target = { closest: () => null }, out = [];
    p.fire('dragover', { target, dataTransfer: { types: ['Files'] }, preventDefault() { out.push('over'); } });
    p.fire('drop', { target, dataTransfer: { types: ['Files'] }, preventDefault() { out.push('drop'); } });
    assert.deepEqual(out, ['over', 'drop']);
    p.fire('drop', { target, dataTransfer: { types: ['text/plain'] }, preventDefault() { out.push('text'); } });
    assert.equal(out.length, 2, 'non-file drops are left alone');
  });
  await run('a rejected save drops the queued save and reports the edits as not saved (#53)', async () => {
    const disk = JSON.parse(sample()); disk.systems[0].name = 'Outside';
    let hold = false; const pending = [];
    const p = await loadPage({ loaded: sample(), saveResult: q => (hold ? new Promise(r => pending.push(r)) : { ok: true, json: q.json }) });
    hold = true;
    p.ev("add(S.panes[0], '', 'w', null)"); // save 1 in flight
    p.ev("S.systems[0].name = 'Edited while saving'; commit()"); // queued behind it
    const n = p.host.saves.length;
    pending[0]({ ok: false, json: JSON.stringify(disk) });
    await tick(); await tick();
    assert.equal(p.host.saves.length, n, 'the queued save did not run');
    assert(p.host.alerts.some(m => m.includes('was not saved')), 'alert says the edits were not saved');
    assert.equal(p.ev('S.systems[0].name'), 'Outside', 'the view is the disk data');
    assert.equal(p.ev('S.systems[0].nodes.length'), 6);
  });

  // ---- Baseline control: approve, reject, undo and history (BACKLOG 'Other' 13) ----
  // A button press as the page sees it: run(act, element) with the pane and the note box it reads.
  const press = (p, act, note = '') => p.ev(`run('${act}', {dataset:{id:''}, closest:()=>({dataset:{pane:'0'}, querySelector:()=>({value:${JSON.stringify(note)}})})})`);
  await run('approve: the pending changes become that baseline\'s changes, and the pending list clears', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].baselines = []; S.systems[0].changes = []");
    await press(p, 'snap', 'Rev 1');
    assert.equal(p.ev('S.systems[0].baselines.length'), 1, 'first approval adds baseline 1');
    assert.equal(p.ev('S.systems[0].baselines[0].note'), 'Rev 1', 'the note is kept');
    p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name='Spec 2'; commit()");
    assert.deepEqual(p.ev('S.systems[0].changes.map(c=>[c.kind,c.item])'), [['changed', 'd1']], 'the rename is pending');
    await press(p, 'snap', 'Rev 2');
    assert.equal(p.ev('S.systems[0].baselines.length'), 2, 'second approval adds baseline 2');
    assert.deepEqual(p.ev('S.systems[0].baselines[1].changes.map(c=>[c.kind,c.item])'), [['changed', 'd1']], 'baseline 2 approved the rename');
    assert.equal(p.ev('S.systems[0].changes.length'), 0, 'the pending list is cleared');
  });
  await run('reject: puts the data back to the last baseline only when confirmed; undo brings the rejected change back', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].baselines = []; S.systems[0].changes = []");
    await press(p, 'snap', 'Base');
    p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name='Spec 2'; commit()");
    p.host.confirmAnswer = false;
    await press(p, 'reject');
    assert.equal(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name"), 'Spec 2', 'a refused reject changes nothing');
    p.host.confirmAnswer = true;
    await press(p, 'reject');
    assert.equal(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name"), 'Spec', 'reject goes back to baseline 1 (the sample name)');
    assert.equal(p.ev('S.systems[0].changes.length'), 0, 'nothing is pending after a reject');
    p.ev('undo()');
    assert.equal(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name"), 'Spec 2', 'undo brings the rejected change back');
  });
  await run('history: newest first, the approve label counts up, reject is disabled with nothing pending', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].baselines = []; S.systems[0].changes = []");
    const html = () => p.ev('baseHTML(S.panes[0], S.systems[0])');
    assert(html().includes('Approve as baseline 1') && /data-act="reject" disabled/.test(html()), 'no baseline: reject disabled');
    await press(p, 'snap', 'First');
    p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name='Spec 2'; commit()");
    await press(p, 'snap', 'Second');
    const h = html();
    assert(h.includes('Approve as baseline 3'), 'the approve label counts up');
    assert(h.indexOf('Baseline 2') < h.indexOf('Baseline 1'), 'history is newest first');
    assert(h.includes('First') && h.includes('Second'), 'notes shown in history');
    assert(/data-act="reject" disabled/.test(h), 'nothing pending: reject disabled');
  });

  await run('start from baseline: backup first, data replaced, undo brings it back, compare and history render', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].baselines = []; S.systems[0].changes = []; BK = 0; io.backupNow = async () => { BK++; }");
    await press(p, 'snap', 'One');
    p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name='Spec 2'; commit()");
    await press(p, 'snap', 'Two');
    p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name='Spec 3'; commit()");
    const h = p.ev("S.panes[0].hq = 'Spec'; baseHTML(S.panes[0], S.systems[0])");
    assert(h.includes('data-cmp="cmpA"') && h.includes('data-hq') && h.includes('Revert to baseline 1') && h.includes('data-revsel'), 'compare, history search and revert buttons show');
    const r = p.ev(`run('startfrom', {dataset:{id:'', rev:'1'}, closest:()=>({dataset:{pane:'0'}})})`);
    p.ev("$('#di').value = ''; dlg.returnValue = 'ok'; dlg.onclose()"); await r;
    assert.equal(p.ev('BK'), 1, 'backup written first');
    assert.notEqual(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name"), 'Spec 3', 'working data replaced');
    assert.equal(p.ev('S.systems[0].baselines.length'), 2, 'baselines kept');
    p.ev('undo()');
    assert.equal(p.ev("S.systems[0].nodes.find(n=>n.id==='d1').name"), 'Spec 3', 'undo brings it back');
  });

  // ---- one column list for the sheet and the CSV (#7), one status list (#8) ----
  await run('the sheet headers and the CSV header are the same columns, in the same order (#7)', async () => {
    const p = await loadPage({ loaded: sample() });
    const pane = "{ sys:'s1', view:'tree', collapsed:{}, sel:null, msf:'', dq:'' }";
    const sheetLabels = [...p.ev(`delHTML(${pane}, S.systems[0])`).matchAll(/<th><span class="ci">[A-Z]<\/span>([^<]+)<span/g)].map(m => m[1]);
    p.ev("CAP = null; io.exportCsv = (n, t) => { CAP = t; return true; }");
    p.ev(`exportCsv(${pane}, S.systems[0])`);
    const csvHeader = p.ev('CAP').replace(/^\uFEFF/, '').split('\r\n')[0].split(',');
    assert.deepEqual(sheetLabels, csvHeader);
    assert.equal(sheetLabels.length, p.ev('COLUMNS.length'));
  });
  await run('status choices come from logic.js: the sheet and the card offer the same four (#8)', async () => {
    const p = await loadPage({ loaded: sample() });
    const list = p.ev('DELIV_STATUSES.join("|")');
    assert.equal(list, 'Not started|In progress|Complete|On hold');
    const sheet = p.ev(`delHTML({ sys:'s1', view:'tree', collapsed:{}, sel:null, msf:'', dq:'' }, S.systems[0])`);
    assert(sheet.includes('>Not started</option>') && sheet.includes('>On hold</option>'), 'the sheet offers the statuses');
  });

  // ---- the real save path (main.js 'save' is store.saveFromPage) on a fresh db ----
  await run('fresh db: the second save after the first is accepted, and both nodes reach the db (#21)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-page-')), db = store.open(path.join(dir, 'pmcl.db'));
    const p = await loadPage({ loaded: null, saveResult: q => store.saveFromPage(db, q.json, q.base) });
    p.ev("add(S.panes[0], '', 'w', null)");
    await new Promise(r => setImmediate(r));
    p.ev("add(S.panes[0], '', 'w', null)");
    await new Promise(r => setImmediate(r));
    assert.equal(store.load(db).systems[0].nodes.length, 2, 'both saves reached the db');
    db.close(); fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('Overview: summary bar and a 2x2 (WBS deliverables with status | Contracts / Interfaces | Not updated); headings; a row opens its card', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'ov'; S.systems[0].nodes.find(n => n.id === 'd1').plannedFinish = addDays(localDay(), -3); S.systems[0].nodes.find(n => n.id === 'd2').plannedFinish = addDays(localDay(), 2)");
    const h = p.ev('ovHTML(S.panes[0])');
    const order = ['WBS deliverables', 'Contracts', 'Interfaces', 'Not updated recently'].map(x => h.indexOf(`<h4>${x}`)); assert(order.every(i => i > 0) && order.every((x, i) => !i || x > order[i - 1]), 'four boxes in two rows: WBS, Contracts, Interfaces, Not updated');
    assert(!h.includes('Scope by status') && !h.includes('Not set'), 'the status bar lives in the WBS box; no Not set');
    assert(h.includes('Not started <b>2'), 'deliverables with no status count as Not started');
    assert(!h.includes('Budget'), 'Interfaces takes the Budget box for now (option 3)');
    assert(/<div class="R"><span class="t">WBS deliverables<\/span><span class="tot">2<\/span>/.test(h), 'summary: WBS total 2, red');
    assert(h.includes('1 overdue · 1 due within 7 days'), 'WBS box heading counts');
    assert(/class="osec r"[^>]*><h4>WBS deliverables/.test(h) && /class="osec g"[^>]*><h4>Contracts/.test(h), 'red WBS heading, green Contracts heading');
    assert(/class="orow r" data-act="ovcard" data-kind="node" data-sys="s1" data-id="d1"/.test(h), 'the overdue row is red and clickable');
    p.ev(`run('ovcard', {dataset:{kind:'node', sys:'s1', id:'d2'}, closest:()=>({dataset:{pane:'0'}})})`);
    assert.equal(p.card().dataset.node, 'd2'); assert.equal(p.card().dataset.kind, 'node');
    assert.equal(p.state().tab, 'ov', 'the tab stays on the Overview');
  });
  await run('status: new deliverables start Not started; the card and sheet offer no Not set; contracts list filters and shows details on click', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("add(S.panes[0], 'w1', 'd', null)");
    const nd = p.state().systems[0].nodes.at(-1);
    assert.deepEqual([nd.t, nd.status, !!nd.updated], ['d', 'Not started', true], 'a new deliverable is Not started and stamped updated');
    const sheet = p.ev(`delHTML({ sys:'s1', view:'tree', collapsed:{}, sel:null, msf:'', dq:'' }, S.systems[0])`);
    assert(!sheet.includes('(not set)') && !sheet.includes('Not set'), 'no Not set anywhere on the sheet');
    p.ev("S.tab = 'ct'; S.systems[0].contracts = [{ id: 'c1', number: 'C-1', name: 'Alpha', status: 'Active', freq: 'Monthly', lastReport: addDays(localDay(), -45) }, { id: 'c2', number: 'C-2', name: 'Beta', status: 'Closed' }]");
    let h = p.ev('ctHTML(S.panes[0], S.systems[0])');
    assert(h.includes('2 of 2') && !h.includes('class="ctd"'), 'the list first, no details until a contract is picked');
    assert(/class="odt"/.test(h) && h.includes('class="pill cl"'), 'overdue report cell red; status pill');
    const change = (ds, value) => p.fire('change', { target: { dataset: ds, value, closest: () => ({ dataset: { pane: '0' } }) } });
    change({ ctf: 'due' }, 'overdue');
    h = p.ev('ctHTML(S.panes[0], S.systems[0])');
    assert(h.includes('1 of 2') && h.includes('Alpha') && !h.includes('<b>Beta</b>'), 'filter by next report due');
    change({ ctf: 'due' }, ''); change({ ctf: 'name' }, 'bet');
    assert(p.ev('ctHTML(S.panes[0], S.systems[0])').includes('<b>Beta</b>'), 'text filter, case ignored');
    p.ev(`run('csel', {dataset:{id:'c2'}, closest:()=>({dataset:{pane:'0'}})})`);
    assert(p.ev('ctHTML(S.panes[0], S.systems[0])').includes('class="ctd"'), 'click shows the details below');
    p.ev(`run('csel', {dataset:{id:'c2'}, closest:()=>({dataset:{pane:'0'}})})`);
    assert(!p.ev('ctHTML(S.panes[0], S.systems[0])').includes('class="ctd"'), 'click again hides them');
  });
  await run('Deliverables status filter applies to the sheet and the CSV', async () => {
    const p = await loadPage({ loaded: sample() });
    const pane = "{ sys:'s1', view:'tree', collapsed:{}, sel:null, msf:'', dq:'', dst:'In progress' }";
    assert.equal((p.ev(`delHTML(${pane}, S.systems[0])`).match(/<td class="rn">\d/g) || []).length, 1, 'one row in the sheet');
    p.ev("CAP = null; io.exportCsv = (n, t) => { CAP = t; return true; }");
    p.ev(`exportCsv(${pane}, S.systems[0])`);
    assert.equal(p.ev('CAP').trim().split('\r\n').length, 2, 'header and one row in the CSV');
  });
  await run('schema 7 in the page: approve copies contracts and path, reject restores them, delete drops links', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems[0].contracts = [{ id: 'c1', name: 'K', wbs: ['w2'], items: [{ id: 'i1', name: 'R', links: ['d1', 'd2'] }] }]; S.systems[0].cp = { links: [['d1', 'd2']], crit: ['d1', 'd1>d2'] }");
    const pe = "({dataset:{}, closest:()=>({dataset:{pane:'0'}, querySelector:()=>({value:''})})})";
    p.ev(`run('snap', ${pe})`);
    assert.deepEqual(p.state().systems[0].baselines[0].contracts[0].items[0].links, ['d1', 'd2'], 'baseline holds the contracts');
    assert.deepEqual(p.state().systems[0].baselines[0].cp.crit, ['d1', 'd1>d2'], 'baseline holds the path');
    p.ev("S.systems[0].contracts[0].name = 'Changed'; commit()");
    assert(p.state().systems[0].changes.some(e => e.item === 'c1' && e.field === 'name'), 'a contract edit is a pending change');
    p.ev(`run('reject', ${pe})`);
    assert.equal(p.state().systems[0].contracts[0].name, 'K', 'reject puts the contract back');
    p.ev("remove(S.panes[0], 'd1', true)");
    const s0 = p.state().systems[0];
    assert.deepEqual(s0.contracts[0].items[0].links, ['d2']); assert.deepEqual(s0.cp, { links: [], crit: [] }, 'links to the deleted deliverable are gone');
    assert.deepEqual(p.ev('validate(S)'), []);
  });
  await run('Contracts tab: add a contract and a deliverable, link them, flag, report sent, and the Overview lists it', async () => {
    const p = await loadPage({ loaded: sample() });
    const pane = "closest:()=>({dataset:{pane:'0'}, querySelector:q=>({value: q === '.newci' ? 'Monthly report' : q === '.newcidue' ? '2099-01-01' : ''})})";
    p.ev("S.tab = 'ct'");
    p.ev(`run('addct', {dataset:{}, ${pane}})`);
    const cid = p.state().panes[0].csel;
    assert(cid && p.state().systems[0].contracts[0].id === cid, 'new contract selected');
    p.ev(`run('addci', {dataset:{id:'${cid}'}, ${pane}})`);
    const c0 = () => p.state().systems[0].contracts[0];
    assert.equal(c0().items[0].due, '2099-01-01');
    const change = (ds, value) => p.fire('change', { target: { dataset: ds, value, closest: () => ({ dataset: { pane: '0' } }) } });
    p.ev("S.systems[0].people = [{ id: 'pPat', name: 'Pat' }]");
    change({ cf: 'pm', cid }, 'Pat'); await new Promise(r => setImmediate(r)); change({ cf: 'freq', cid }, 'Monthly');
    change({ cwbs: cid }, 'w2'); change({ clink: c0().items[0].id }, 'd1');
    p.ev("S.systems[0].nodes.find(n => n.id === 'd1').plannedFinish = '2098-12-01'; commit()");
    assert.deepEqual([c0().pm, c0().freq, c0().wbs, c0().items[0].links], ['pPat', 'Monthly', ['w2'], ['d1']]);
    const h = p.ev('ctHTML(S.panes[0], S.systems[0])');
    assert(h.includes('after WBS finish'), 'contracted date after the WBS finish is flagged');
    change({ cf: 'lastReport', cid }, p.ev("addDays(localDay(), -40)"));
    const ov = p.ev("S.tab = 'ov'; ovHTML(S.panes[0])");
    assert(/class="orow r" data-act="ovcard" data-kind="creport"/.test(ov), 'a report last sent 40 days ago is red on the Overview');
    p.ev(`run('ovcard', {dataset:{kind:'creport', sys:'s1', cid:'${cid}'}, ${pane}})`);
    assert.equal(p.card().dataset.kind, 'creport');
    p.setVal('cr_pm', 'Pat'); p.setVal('cr_freq', 'Monthly'); p.setVal('cr_last', p.ev('localDay()'));
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    assert.equal(c0().lastReport, p.ev('localDay()'), 'report sent today, from the Overview card');
    assert.equal(c0().pm, 'pPat', 'the PM stays linked');
    p.ev(`run('ovcard', {dataset:{kind:'citem', sys:'s1', cid:'${cid}', iid:'${c0().items[0].id}'}, ${pane}})`);
    p.setVal('ci_name', 'Monthly report'); p.setVal('ci_due', '2099-01-01'); p.setVal('ci_done', '2098-12-30');
    p.closeCard('save');
    assert.equal(c0().items[0].done, '2098-12-30', 'delivered date set from the Overview card');
    assert(!p.ev("ovHTML(S.panes[0])").includes('data-kind="creport"'), 'the next report is a month away, outside the 30 days');
    assert.deepEqual(p.ev('validate(S)'), []);
  });
  await run('opening the app on stored data writes nothing; a fresh db is saved once (#61)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmcl-page-')), db = store.open(path.join(dir, 'pmcl.db'));
    const first = await loadPage({ loaded: null, saveResult: q => store.saveFromPage(db, q.json, q.base) });
    await new Promise(r => setImmediate(r));
    assert.equal(first.host.saves.length, 1, 'a fresh db gets System 1 saved');
    first.ev("add(S.panes[0], '', 'w', null)"); first.ev("add(S.panes[0], '', 'd', null)");
    await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
    const again = await loadPage({ loaded: store.storedText(db), saveResult: q => store.saveFromPage(db, q.json, q.base) });
    assert.equal(again.host.saves.length, 0, 'no save when startup changed nothing');
    db.close(); fs.rmSync(dir, { recursive: true, force: true });
  });
  await run('resource pool: an unknown name asks to add the person; Cancel keeps the old value; sheet clash cells are red; reassign and leave', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.orgs = [{ id: 'o1', name: 'Engineering' }]; S.systems[0].people = [{ id: 'pA', name: 'Ann' }, { id: 'pB', name: 'Bob' }]");
    const change = (ds, value) => p.fire('change', { target: { dataset: ds, value, closest: () => ({ dataset: { pane: '0' } }) } });
    change({ k: 'preparer', person: '', id: 'd1' }, 'Ann'); await new Promise(r => setImmediate(r));
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').preparer, 'pA');
    change({ k: 'reviewer', person: '', id: 'd1' }, 'Cara'); await new Promise(r => setImmediate(r));
    p.ev("$('#p_name').value = 'Cara'; $('#p_org').value = 'o1'; $('#p_title').value = 'Lead'; $('#p_email').value = ''; $('#p_rep').value = 'pA'; pdlg.returnValue = 'save'; pdlg.onclose()"); await new Promise(r => setImmediate(r));
    const st = p.state(), cara = st.systems[0].people.find(x => x.name === 'Cara');
    assert.deepEqual([cara.org, cara.title, cara.reportsTo], ['o1', 'Lead', 'pA'], 'added with the card fields');
    assert.equal(st.systems[0].nodes.find(n => n.id === 'd1').reviewer, cara.id, 'and linked');
    change({ k: 'approver', person: '', id: 'd1' }, 'Dan'); await new Promise(r => setImmediate(r));
    p.ev("pdlg.returnValue = ''; pdlg.onclose()"); await new Promise(r => setImmediate(r));
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').approver, undefined, 'Cancel keeps the old value');
    change({ k: 'approver', person: '', id: 'd1' }, 'Ann'); await new Promise(r => setImmediate(r));
    const sheet = p.ev(`delHTML({ sys:'s1', view:'tree', collapsed:{}, sel:null, msf:'', dq:'' }, S.systems[0])`);
    assert.equal((sheet.match(/class="clashc"/g) || []).length, 2, 'preparer and approver are the same person: both red');
    assert(sheet.includes('value="Ann"') && sheet.includes('<datalist id="pp-s1">'), 'names shown, type-ahead list present');
    p.ev("S.panes[0].psel = 'pA'");
    const rs = p.ev('rsHTML(S.panes[0], S.systems[0])');
    assert(rs.includes('Org chart') && rs.includes('Engineering') && rs.includes('2 item(s)'), 'Resources tab with the org chart and Ann\'s two items');
    change({ reall: '' }, 'pB'); await new Promise(r => setImmediate(r));
    const d1 = p.state().systems[0].nodes.find(n => n.id === 'd1');
    assert.deepEqual([d1.preparer, d1.approver], ['pB', 'pB'], 'reassigned all to Bob');
    p.ev(`run('pleft', {dataset:{id:'pA'}, closest:()=>({dataset:{pane:'0'}})})`);
    assert(p.state().systems[0].people.find(x => x.id === 'pA').left, 'marked as left');
    assert(!p.ev('pdl(S.systems[0])').includes('Ann'), 'left people are not offered while typing');
    assert.deepEqual(p.ev('validate(S)'), []);
  });
  await run('Interfaces: cards per organization, Owes / Needs / Both, card save, late flag on the Overview, complete-or-keep-open prompt', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.orgs = [{ id: 'oE', name: 'Engineering' }, { id: 'oC', name: 'Construction' }]; S.systems[0].people = [{ id: 'pA', name: 'Ann' }]");
    p.ev(`openHandCard(S.systems[0], null)`);
    p.setVal('h_name', 'IFC drawings'); p.setVal('h_forg', 'oE'); p.setVal('h_torg', 'oC'); p.setVal('h_fper', 'Ann'); p.setVal('h_tper', ''); p.setVal('h_need', '2099-03-01'); p.setVal('h_status', '');
    p.ev("$('#h_links').selectedOptions = [{ value: 'd1' }, { value: 'd2' }]");
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    const h = () => p.state().systems[0].handoffs[0];
    assert.deepEqual([h().name, h().fromOrg, h().toOrg, h().fromPerson, h().need, h().links], ['IFC drawings', 'oE', 'oC', 'pA', '2099-03-01', ['d1', 'd2']]);
    p.ev("S.systems[0].nodes.find(n => n.id === 'd1').plannedFinish = '2099-03-10'; commit()");
    let v = p.ev("ifHTML(S.panes[0], S.systems[0])");
    assert(v.includes('What Engineering owes (1)') && v.includes('What Construction needs (1)'), 'Both: each card has owes and needs');
    assert((v.match(/<div class="obar"><\/div>/g) || []).length === 2, 'Both: a navy bar splits each card');
    assert(/class="ifc r"/.test(v) && v.includes('planned 2099-03-10 (+9 d)'), 'planned after need: red, with the slip');
    p.ev(`run('ifmode', {dataset:{v:'owes'}, closest:()=>({dataset:{pane:'0'}})})`);
    v = p.ev("ifHTML(S.panes[0], S.systems[0])");
    assert(v.includes('What Engineering owes') && !v.includes('needs ('), 'Owes only');
    const ov = p.ev("ovHTML(S.panes[0])");
    assert(/class="osec r"[^>]*><h4>Interfaces/.test(ov) && ov.includes('data-act="hcard"'), 'the late interface is red on the Overview, clickable');
    p.host.confirmAnswer = false;
    p.ev("S.systems[0].nodes.find(n => n.id === 'd1').status = 'Complete'; S.systems[0].nodes.find(n => n.id === 'd2').status = 'Complete'; commit()");
    assert.equal(p.host.confirms.at(-1).includes('IFC drawings'), true, 'asked once all linked deliverables are complete');
    assert.equal(h().keptOpen, '1', 'Cancel keeps it open');
    assert(p.ev("ovHTML(S.panes[0])").includes('kept open'), 'a kept-open interface is an open item on the Overview');
    const asked = p.host.confirms.length; p.ev("S.systems[0].name = 'Sys2'; commit()");
    assert.equal(p.host.confirms.length, asked, 'not asked again while kept open');
    p.ev("S.systems[0].nodes.find(n => n.id === 'd2').status = 'In progress'; commit()");
    assert.equal(h().keptOpen, undefined, 'reopened deliverable clears the kept-open mark');
    p.host.confirmAnswer = true;
    p.ev("S.systems[0].nodes.find(n => n.id === 'd2').status = 'Complete'; commit()");
    assert.equal(h().status, 'Complete', 'OK completes the interface');
    p.ev("remove(S.panes[0], 'd1', true)");
    assert.deepEqual(h().links, ['d2'], 'deleting a deliverable drops its link');
    assert.deepEqual(p.ev('validate(S)'), []);
  });
  await run('Critical path: start, durations and links set the planned dates; critical path, links, milestone forecast', async () => {
    const p = await loadPage({ loaded: sample() });
    const change = (ds, value) => p.fire('change', { target: { dataset: ds, value, closest: () => ({ dataset: { pane: '0' } }) } });
    p.ev("S.tab = 'cp'");
    assert(p.ev('cpHTML(S.panes[0], S.systems[0])').includes('Nothing to draw yet'));
    change({ cpstart: '' }, '2027-01-04'); change({ k: 'dur', id: 'd2' }, '3'); change({ k: 'dur', id: 'd3' }, '2.7'); change({ cpadd: 'd3' }, p.ev("info(S.systems[0].nodes).code.d2 + ' Plan'"));
    let n = id => p.state().systems[0].nodes.find(x => x.id === id);
    assert.deepEqual([n('d2').plannedStart, n('d2').plannedFinish, n('d3').dur, n('d3').plannedStart, n('d3').plannedFinish], ['2027-01-04', '2027-01-06', '2', '2027-01-07', '2027-01-08']);
    assert.deepEqual(p.state().systems[0].cp, { start: '2027-01-04', links: [['d2', 'd3']] });
    const h = p.ev('cpHTML(S.panes[0], S.systems[0])');
    assert(h.includes('<svg') && h.includes('0 · critical') && h.includes('finishes 2027-01-08'), 'chart and critical rows');
    assert(/data-k="plannedStart" data-id="d2"[^>]*disabled/.test(p.ev("S.tab = 'del'; delHTML(S.panes[0], S.systems[0])")), 'sheet: planned dates read-only with a duration');
    change({ msTarget: 'm2' }, '2027-01-05');
    assert(p.ev('msHTML()').includes('3 days late'), 'milestone forecast against its target');
    p.ev(`S.tab = 'cp'; run('cpdel', {dataset:{l:'d2>d3'}, closest:()=>({dataset:{pane:'0'}})})`);
    assert.deepEqual(p.state().systems[0].cp.links, []);
    assert.equal(n('d3').plannedStart, '2027-01-04', 'without its predecessor it starts at the project start');
  });
  await run('Critical path: predecessors come from one shared list; a loop, itself, a repeat and a chain over 250 are refused (#65, #66)', async () => {
    const nodes = [{ id: 'w1', p: '', t: 'w', name: 'W' }, ...Array.from({ length: 300 }, (_, i) => ({ id: 'n' + i, p: 'w1', t: 'd', name: 'Item ' + i, dur: '1' }))];
    const links = Array.from({ length: 249 }, (_, i) => ['n' + i, 'n' + (i + 1)]); // 250 in a row: n0 .. n249
    const p = await loadPage({ loaded: JSON.stringify({ milestones: [], systems: [{ id: 's1', name: 'S', nodes, baselines: [], cp: { start: '2027-01-04', links } }], panes: [{ sys: 's1', view: 'tree', collapsed: {}, sel: null }], tab: 'cp', fp: 0 }) });
    const code = id => p.ev(`info(S.systems[0].nodes).code.${id} + ' ' + S.systems[0].nodes.find(n => n.id === '${id}').name`);
    const add = (to, from) => { p.fire('change', { target: { dataset: { cpadd: to }, value: code(from), closest: () => ({ dataset: { pane: '0' } }) } }); return p.host.alerts.pop(); };
    const html = p.ev('cpHTML(S.panes[0], S.systems[0])');
    assert(!/<select[^>]*data-cpadd/.test(html) && (html.match(/<datalist/g) || []).length === 1, 'one shared list, no list in each row');
    assert(html.length < 300 * 2500, `the tab stays small (${html.length} chars for 300 rows)`);
    assert(/loop/.test(add('n0', 'n249')), 'a loop is refused');
    assert(/own predecessor/.test(add('n5', 'n5')));
    assert(/already/.test(add('n1', 'n0')));
    assert(/more than 250/.test(add('n0', 'n250')), 'a 251st in the chain is refused');
    assert(/not a deliverable/.test((p.fire('change', { target: { dataset: { cpadd: 'n0' }, value: 'zzz', closest: () => ({ dataset: { pane: '0' } }) } }), p.host.alerts.pop())));
    assert.equal(p.state().systems[0].cp.links.length, 249, 'nothing was added');
    assert.equal(add('n260', 'n250'), undefined, 'a link that keeps the chain short is added');
    assert.equal(p.state().systems[0].cp.links.length, 250);
  });
  await run('big dropdowns are filled when first used, not once per row (Deliverables, Resources, Contracts)', async () => {
    const nodes = [...Array.from({ length: 40 }, (_, i) => ({ id: 'w' + i, p: '', t: 'w', name: 'Element ' + i })), ...Array.from({ length: 400 }, (_, i) => ({ id: 'd' + i, p: 'w' + (i % 40), t: 'd', name: 'Deliv ' + i }))];
    const people = Array.from({ length: 80 }, (_, i) => ({ id: 'p' + i, name: 'Person ' + i, reportsTo: i ? 'p0' : undefined }));
    const st = { milestones: [], systems: [{ id: 's1', name: 'S', nodes, people, baselines: [], contracts: [{ id: 'c1', name: 'C', items: [{ id: 'i1', name: 'It', links: ['d1'] }] }] }], panes: [{ sys: 's1', view: 'tree', collapsed: {}, sel: null, csel: 'c1', psel: 'p3' }], tab: 'del', fp: 0 };
    const p = await loadPage({ loaded: JSON.stringify(st) });
    const size = tab => p.ev(`S.tab = '${tab}'; paneHTML(S.panes[0]).length`);
    assert(size('del') < 400 * 3000, 'Deliverables sheet: no WBS list in every row');
    assert(size('rs') < 80 * 2500, 'Resources: no people list in every row');
    assert(size('ct') < 20000, 'Contracts: no deliverable list in every item');
    const fill = (dataset, value) => { const el = { dataset: { ls: 's1', ...dataset }, value, innerHTML: '' }; p.ctx.__el = el; p.ev('fillLazy(__el)'); return el; };
    let el = fill({ lazy: 'parent' }, 'w7');
    assert.equal((el.innerHTML.match(/<option/g) || []).length, 41, 'system root + 40 WBS elements'); assert(el.innerHTML.includes('value="w7" selected') && !el.dataset.lazy);
    el = fill({ lazy: 'rep', pid: 'p1' }, 'p0'); assert.equal((el.innerHTML.match(/<option/g) || []).length, 80, 'nobody + everyone but the person'); assert(el.innerHTML.includes('value="p0" selected'));
    el = fill({ lazy: 'reassign', ex: 'p3' }, ''); assert.equal((el.innerHTML.match(/<option/g) || []).length, 80);
    el = fill({ lazy: 'clink', clink: 'i1' }, ''); assert.equal((el.innerHTML.match(/<option/g) || []).length, 400, '+ link and the 399 deliverables not linked yet');
    assert.equal(fill({}, 'x').innerHTML, '', 'a select that is not lazy is left alone');
  });
  await run('import: an export with people in organizations round-trips; a v0.10.0 file without orgs uses the current ones (#62)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.orgs = [{ id: 'o1', name: 'Engineering' }]; S.systems[0].people = [{ id: 'pA', name: 'Ann', org: 'o1' }]; commit()");
    const file = p.ev('exportText(S, new Date().toISOString())');
    assert(JSON.parse(file).orgs, 'the export carries the organizations');
    p.ev(`io.importFile = async () => ${JSON.stringify(file)}; io.backupNow = async () => true`);
    await p.ev('importProject()');
    assert.deepEqual(p.host.alerts, []); assert.deepEqual(p.state().orgs, [{ id: 'o1', name: 'Engineering' }]);
    const old = JSON.parse(file); delete old.orgs; // as v0.10.0 wrote it
    p.ev(`io.importFile = async () => ${JSON.stringify(JSON.stringify(old))}`);
    await p.ev('importProject()');
    assert.deepEqual(p.host.alerts, [], 'no validation problems'); assert.equal(p.state().systems[0].people[0].org, 'o1');
  });
  await run('startup keeps every tab, the Critical path tab included', async () => {
    for (const tab of ['ov', 'wbs', 'base', 'del', 'ms', 'ct', 'rs', 'if', 'cp', 'sch']) {
      const p = await loadPage({ loaded: JSON.stringify({ ...JSON.parse(sample()), tab }) });
      assert.equal(p.state().tab, tab);
    }
    const html = require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8'), m = html.match(/\[('[a-z]+',? ?)+\]\.includes\(S\.tab\)/)[0];
    for (const v of html.matchAll(/data-act="tab" data-v="([a-z]+)"/g)) assert(m.includes(`'${v[1]}'`), `startup list lacks tab ${v[1]}`);
  });
  await run('first change after an outside reload can be undone (#26)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.host.reload(sample());
    p.ev("add(S.panes[0], '', 'w', null)");
    p.ev('undo()');
    assert.equal(p.ev('S.systems[0].nodes.length'), 6);
  });

  await run('schedule data: saved, kept by an outside reload, undone and redone, exported', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.plan = emptyPlan(); S.plan.acts.push({id:'a1', p:'', name:'Unit 1', kind:'bar', level:1, start:'2027-01-04', dur:'5'}); commit()");
    assert.equal(p.state().plan.acts.length, 1);
    assert.equal(JSON.parse(p.host.saves.at(-1).json).plan.acts.length, 1, 'saved');
    p.ev('undo()'); assert.equal(p.state().plan, undefined);
    p.ev('redo()'); assert.equal(p.state().plan.acts[0].name, 'Unit 1');
    assert(JSON.parse(p.ev("exportText(S, '2027-01-01T00:00:00Z')")).plan);
    const j = JSON.parse(sample()); j.plan = { acts: [], ties: [] };
    p.host.reload(JSON.stringify(j)); assert.deepEqual(p.state().plan.acts, []);
    p.host.reload(sample()); assert.equal(p.state().plan, undefined);
  });

  await run('schedule tab: add through the card, tie asks before clearing typed dates, delete warns, holidays move dates', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'sch'");
    assert(p.ev('schHTML(S.panes[0])').includes('No schedule yet'));
    const add = vals => { p.ev(`openActCard(null)`); for (const [k, v] of Object.entries({ aname: '', akind: 'bar', apar: '', alevel: '', astart: '', afinish: '', adur: '', ...vals })) p.setVal(k, v); p.closeCard('save'); return p.state().plan?.acts.at(-1); };
    const a = add({ aname: 'Found', astart: '2027-01-04', adur: '10' }), b = add({ aname: 'Steel', astart: '2027-03-01', adur: '5' });
    assert.equal(p.state().plan.acts.length, 2);
    assert(p.ev('schHTML(S.panes[0])').includes('Completion: Mar 5, 27'));
    const tie = yes => { p.host.confirmAnswer = yes; p.ev(`openActCard('${b.id}'); actDraft.ties = [{ from: '${a.id}', type: 'FS', lag: 0 }]`);
      for (const [k, v] of Object.entries({ aname: 'Steel', akind: 'bar', apar: '', alevel: '', astart: '2027-03-01', afinish: '', adur: '5', tfrom0: a.id, ttype0: 'FS', tlag0: '0' })) p.setVal(k, v); p.closeCard('save'); };
    tie(false); assert.equal(p.state().plan.ties.length, 0, 'declined: nothing changes');
    tie(true); assert.equal(p.state().plan.ties.length, 1); assert.equal(p.state().plan.acts[1].start, undefined);
    assert.match(p.host.confirms.at(-1), /typed dates of “Steel”/);
    assert(p.ev('schHTML(S.panes[0])').includes('Completion: Jan 22, 27'));
    p.ev('openHolCard()'); p.setVal('hols', '2027-01-18 Holiday'); p.closeCard('save');
    assert(p.ev('schHTML(S.panes[0])').includes('Completion: Jan 25, 27'), 'the holiday pushes the finish a day');
    p.ev('openHolCard()'); p.setVal('hols', 'someday'); p.closeCard('save');
    assert.match(p.host.alerts.at(-1), /does not start with a date/); assert.equal(p.state().plan.holidays.length, 1);
    p.ev(`deleteAct('${a.id}'); commit()`);
    assert.match(p.host.confirms.at(-1), /left without logic or dates: Steel/);
    assert.equal(p.state().plan.acts.length, 1); assert.equal(p.state().plan.ties.length, 0);
    p.ev('undo()'); assert.equal(p.state().plan.acts.length, 2);
  });
  await run('schedule tab: levels, collapse, indent and outdent', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Plant', kind:'bar'}, {id:'b', p:'a', name:'System', kind:'bar'}, {id:'c', p:'b', name:'Sub', kind:'bar', start:'2027-01-04', dur:'5'}, {id:'d', p:'b', name:'Sub two', kind:'bar', start:'2027-01-11', dur:'5'}] }; commit()`);
    const ids = o => p.ev(`planRows(S.plan, ${JSON.stringify(o)}).map(r => r.a.id).join('')`);
    assert.equal(ids({}), 'abcd'); assert.equal(ids({ lv1: true }), 'ab'); assert.equal(ids({ closed: { b: 1 } }), 'ab');
    p.ev(`S.panes[0].act = 'd'; run('schin', ${A('d')})`);
    assert.equal(p.state().plan.acts.find(x => x.id === 'd').p, 'c');
    assert.match(p.host.confirms.at(-1), /typed dates of “Sub”/);
    p.ev(`run('schout', ${A('d')})`);
    assert.equal(p.state().plan.acts.find(x => x.id === 'd').p, 'b');
  });

  await run('schedule tab: dropping a row into a leaf opens the Table/Diagram card; saving builds the rows and moves the ties', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'pre', p:'', name:'Pre', kind:'bar', start:'2027-01-04', dur:'2'}, {id:'pr', p:'', name:'Proc', kind:'bar', dur:'20'}, {id:'s1', p:'', name:'S1', kind:'bar', dur:'3'}, {id:'d', p:'', name:'Drawings', kind:'bar', dur:'5'}], ties: [{id:'t1', from:'pre', to:'pr', type:'FS', lag:0}, {id:'t2', from:'pr', to:'s1', type:'FS', lag:0}] }; commit()`);
    p.ev(`openDropCard(0, 'd', 'pr')`);
    let html = p.ev(`$('#cardbody').innerHTML`);
    assert(html.includes('Pre → Proc') && html.includes('Proc → S1') && html.includes('will be cleared'), 'the table lists the ties');
    p.ev(`dropDraft.rows.push({ k: 'new1', name: 'Order', dur: '10', follow: 'FS' }); dropDraft.tab = 'd'; drawDrop()`);
    assert(p.ev(`$('#cardbody').innerHTML`).includes('<svg'), 'the diagram tab draws');
    p.closeCard('save'); await new Promise(r => setImmediate(r));
    const P = p.state().plan, kids = P.acts.filter(a => a.p === 'pr');
    assert.deepEqual(kids.map(a => a.name), ['Drawings', 'Order']);
    assert(P.ties.some(t => t.from === 'pre' && t.to === 'd') && P.ties.some(t => t.from === kids[1].id && t.to === 's1'), 'ties in to the first row, out from the last');
    p.ev('undo()'); assert.equal(p.ev(`S.plan.acts.find(a => a.id === 'd').p`), '', 'one undo puts it back');
  });

  await run('opportunities: a card previews without changing the schedule, conflicts are refused, approve applies and can be taken back', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'b', p:'', name:'Steel', kind:'bar', dur:'10'}], ties: [{id:'t1', from:'a', to:'b', type:'FS', lag:0}] }; commit()`);
    const fields = { oname: '', odesc: '', ostatus: '', oowner: '', odecidedon: '', odecidedby: '', ocost: '', ocostnote: '', oscope: '', odsrc: 'act', odact: '', olead: '0', odate: '', ofile: '' };
    const save = (id, vals, changes) => { p.ev(`openOppCard(${JSON.stringify(id)})`); if (changes) p.ev(`oppDraft.changes = ${JSON.stringify(changes)}`);
      for (const [k, v] of Object.entries({ ...fields, ...vals })) p.setVal(k, v); p.closeCard('save'); return p.state().plan.opps.at(-1); };
    const x = save(null, { oname: 'Night shift', ocost: '50000' }, [{ op: 'dur', act: 'b', dur: '5' }]), y = save(null, { oname: 'Precast' }, [{ op: 'dur', act: 'b', dur: '8' }]);
    const dates = () => p.ev('planSchedule(S.plan).finish');
    assert.equal(dates(), '2027-01-29');
    let h = p.ev('schHTML(S.panes[0])');
    assert(h.includes('Night shift') && h.includes('5 working days earlier · $10,000 per day gained'));
    assert(p.ev(`toggleOpp('a', '${x.id}')`));
    h = p.ev('schHTML(S.panes[0])'); assert(h.includes('Selected cost: $50,000') && h.includes('Jan 22, 27')); assert.equal(dates(), '2027-01-29', 'preview only');
    p.ev(`toggleOpp('a', '${y.id}')`); assert.match(p.host.alerts.at(-1), /cannot both be on/); assert.deepEqual(p.state().plan.sets.a, [x.id]);
    p.ev(`toggleOpp('b', '${y.id}')`); p.ev(`S.panes[0].sch.view = 'cmp'`);
    h = p.ev('schHTML(S.panes[0])'); assert(h.includes('<b>Set A</b>') && h.includes('<b>Set B</b>') && h.includes('2 working days earlier'));
    save(x.id, { oname: 'Night shift', ocost: '50000', ostatus: 'Approved', odecidedby: 'Zach' });
    assert.equal(dates(), '2027-01-22'); assert.deepEqual(p.state().plan.sets.a, []); assert.equal(p.state().plan.opps[0].decidedBy, 'Zach'); assert(p.state().plan.opps[0].decidedOn);
    p.ev('undo()'); assert.equal(dates(), '2027-01-29'); p.ev('redo()');
    save(x.id, { oname: 'Night shift', ocost: '50000', ostatus: 'Under review' });
    assert.equal(dates(), '2027-01-29', 'taking the approval back removes its changes'); assert.equal(p.state().plan.opps[0].decidedOn, undefined);
    assert.deepEqual(p.host.alerts.slice(1), []);
  });
  await run('risk cards: saved from the card, switched on they push the finish out, realizing applies them', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'b', p:'', name:'Steel', kind:'bar', dur:'10'}], ties: [{id:'t1', from:'a', to:'b', type:'FS', lag:0}] }; commit()`);
    const fields = { oname: 'Late steel', odesc: '', ostatus: 'Open', oowner: 'Ray', odecidedon: '', odecidedby: '', opct: '40', olo: '1000', ohi: '5000', ocostnote: '', oscope: '', odsrc: 'date', odact: '', olead: '0', odate: '2027-02-01', ofile: '' };
    const save = (id, vals) => { p.ev(`openOppCard(${JSON.stringify(id)}, 'risk')`); if (!id) p.ev(`oppDraft.changes = [{ op: 'dur', act: 'b', dur: '15' }]; oppDraft.actions = [{ id: 'm1' }]`);
      for (const [k, v] of Object.entries({ ...fields, md0: 'Visit the mill', mo0: 'Grace', mu0: '2027-01-08', mc0: '500', ...vals })) p.setVal(k, v); p.closeCard('save'); return p.state().plan.opps.at(-1); };
    const dates = () => p.ev('planSchedule(S.plan).finish');
    const r = save(null, {});
    assert.equal(r.kind, 'risk'); assert.equal(r.likelihoodPct, 40); assert.deepEqual([r.costLow, r.costHigh, r.actions[0].desc, r.actions[0].cost], [1000, 5000, 'Visit the mill', 500]);
    let h = p.ev('schHTML(S.panes[0])');
    assert(h.includes('⚠ Late steel') && h.includes('5 working days later') && h.includes('40% (Medium)') && h.includes('0 of 1 done'));
    assert(p.ev(`toggleOpp('a', '${r.id}')`));
    h = p.ev('schHTML(S.panes[0])'); assert(h.includes('1 risk, highest Medium') && h.includes('#b42318'), 'later bars are red'); assert.equal(dates(), '2027-01-29', 'preview only');
    save(r.id, { ostatus: 'Realized' });
    assert.equal(dates(), '2027-02-05'); assert(p.state().plan.opps[0].decidedOn); assert.deepEqual(p.state().plan.sets.a, []);
    save(r.id, { ostatus: 'Mitigated' });
    assert.equal(dates(), '2027-01-29', 'mitigated after all: the delay comes back out');
    // after mitigation, and the register page of the PDF
    save(r.id, { ostatus: 'Open', orpct: '10', orlo: '100', orhi: '500', orsched: 'none' });
    assert.deepEqual(p.state().plan.opps[0].residual, { schedule: 'none', likelihoodPct: 10, costLow: 100, costHigh: 500 });
    assert(p.ev(`toggleOpp('a', '${r.id}')`));
    h = p.ev('schHTML(S.panes[0])'); assert(h.includes('After mitigation: 10% (Low)') && h.includes('Jan 29') && h.includes('1 risk, highest Medium'));
    h = p.ev('schHTML(S.panes[0])'); assert(!h.includes('Unmitigated') && !h.includes('data-act="schmit"'), 'the unmitigated / after-mitigation switch is gone from the toolbar');
    const pdf = p.ev(`pdfHTML(S.plan, { reg: true, paper: 'letter' }, '2027-01-04')`);
    assert(pdf.includes('Risk register') && pdf.includes('+5d<br>→ 0d') && pdf.includes('Visit the mill') && !pdf.includes('What-if'));
    assert.deepEqual(p.host.alerts, []);
  });

  await run('Schedule cards: one click switches on or off, a double-click opens the card and switches nothing, closed cards only open (no mix of settings gets it wrong)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'b', p:'', name:'Steel', kind:'bar', dur:'10'}], ties: [{id:'t1', from:'a', to:'b', type:'FS', lag:0}],
      opps: [{ id: 'o1', name: 'Night shift', status: 'Open', decideSource: 'date', risks: [], changes: [{ op: 'dur', act: 'b', dur: '5' }] },
             { id: 'r1', kind: 'risk', name: 'Late steel', status: 'Open', decideSource: 'date', changes: [{ op: 'dur', act: 'b', dur: '15' }] },
             { id: 'x1', name: 'Old idea', status: 'Rejected', decideSource: 'date', risks: [], changes: [] }] }; commit()`);
    p.ev('var __opened = []; openOppCard = id => __opened.push(id)');
    const wait = () => new Promise(r => setTimeout(r, 330));
    const el = id => ({ dataset: { act: 'oppcard', id }, tagName: 'DIV', isConnected: true, closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } });
    const click = (a, detail) => p.fire('click', { target: a, detail });
    const on = () => p.state().plan.sets?.a || [], opened = () => p.ev('__opened.slice()');
    const h = p.ev('schHTML(S.panes[0])');
    assert(h.includes('data-act="oppcard" data-id="o1"') && h.includes('data-act="oppcard" data-id="x1"') && !/data-act="(opptog|oppedit)"/.test(h.replace(/<button data-act="opptog" data-v="[ab]"[^>]*>/g, '')), 'every card, open or closed, uses the one click rule; the ON/OFF button has no click rule of its own');
    for (const bad of ['Holidays (', '>Quarter<', '>Fit<', '>Month<']) assert(!h.includes(bad), bad + ' is gone');
    let a = el('o1'); click(a, 1); assert.deepEqual(on(), [], 'nothing happens until the double-click window has passed'); await wait();
    assert.deepEqual(on(), ['o1'], 'one click: on'); assert.deepEqual(opened(), []);
    click(a, 1); await wait(); assert.deepEqual(on(), [], 'one click: off again');
    click(a, 1); click(a, 2); await wait(); assert.deepEqual(on(), [], 'a double-click switches nothing'); assert.deepEqual(opened(), ['o1'], 'and opens the card');
    p.ev('__opened.length = 0');
    a = el('x1'); click(a, 1); await wait(); assert.deepEqual(on(), [], 'a closed card does not switch'); assert.deepEqual(opened(), [], 'and one click does not open it');
    click(a, 1); click(a, 2); assert.deepEqual(opened(), ['x1'], 'a double-click opens a closed card');
    p.ev('__opened.length = 0');
    const b = el('r1'), c = el('o1'); click(b, 1); click(c, 2); await wait(); assert.deepEqual(on(), [], 'a quick click on another card is neither a switch nor an open'); assert.deepEqual(opened(), []);
    click(b, 1); click(b, 2); click(b, 3); await wait(); assert.deepEqual(on(), [], 'a third click does not switch it back'); assert.deepEqual(opened(), ['r1']);
    // the switch on the Compare view keeps working: a chip is a plain button
    const chip = { dataset: { act: 'opptog', v: 'a', id: 'o1' }, tagName: 'BUTTON', closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } };
    click(chip, 1); assert.deepEqual(on(), ['o1'], 'a Compare chip switches at once');
  });
  await run('Level 2: the third of start, finish and duration shows in grey, rows are edited in place, the Details bar follows a what-if', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'b', p:'', name:'Steel', kind:'bar', dur:'10'}], ties: [{id:'t', from:'a', to:'b', type:'FS', lag:0}], opps: [{id:'o', name:'Fast', status:'Idea', changes:[{op:'dur', act:'a', dur:'5'}], risks:[]}] }; commit()`);
    const html = () => p.ev('schHTML(S.panes[0])'), act = id => p.state().plan.acts.find(x => x.id === id);
    assert(html().includes('<span data-cell="finish" class="calc" >Jan 15, 27</span>'), 'worked out: grey, and open to editing');
    assert(html().includes('<span data-cell="start" class="" >Jan 4, 27</span>'), 'typed: black');
    assert(html().includes('<span  class="calc" >Jan 18, 27</span>'), 'tied: read-only');
    assert(p.els['#main'].innerHTML.includes('>Level 2<') || p.ev("GUIDE_TABS.sch") === 'Level 2');
    const type = (k, v, key = 'Enter', id = 'a') => { p.ev(`schEdit = { pane: 0, id: '${id}', k: '${k}' }`); html();
      const t = { value: v, classList: { contains: c => c === 'sed' }, closest: () => null, tagName: 'INPUT' };
      p.fire('input', { target: t }); p.fire('keydown', { target: t, key, preventDefault() {} }); };
    type('dur', '4', 'Escape'); assert.equal(act('a').dur, '10', 'Escape cancels');
    type('finish', '2027-01-08'); assert.deepEqual([act('a').start, act('a').finish, act('a').dur], ['2027-01-04', '2027-01-08', undefined]);
    p.ev('undo()'); assert.equal(act('a').dur, '10', 'undo works');
    type('finish', '2027-01-15'); assert.equal(act('a').dur, '10', 'Enter on an unchanged worked-out value types nothing');
    type('finish', '2027-01-01'); assert.match(p.host.alerts.at(-1), /No working days/); assert.equal(act('a').finish, undefined, 'refused: nothing changes');
    type('name', ''); assert.match(p.host.alerts.at(-1), /name/); assert.equal(act('a').name, 'Found');
    type('name', 'Footings', 'Tab'); assert.equal(act('a').name, 'Footings'); assert.equal(p.ev('schEdit.k'), 'dur', 'Tab goes to the next editable cell');
    assert(html().includes('class="sed" data-sed="dur"'));
    p.ev('schEdit = null'); type('finish', '', 'Tab'); assert.equal(p.ev("schEdit.id + ' ' + schEdit.k"), 'b name', 'and on to the next row');
    p.ev('schEdit = null'); type('name', 'Steelwork', 'Tab', 'b'); assert.equal(p.ev('schEdit.k'), 'dur', 'a tied row: duration only');
    p.ev('schEdit = null');
    // double-click: on an editable cell it edits, elsewhere it opens the card
    p.ev('var __acts = []; openActCard = id => __acts.push(id)');
    const a = { dataset: { act: 'schsel', id: 'a' }, tagName: 'DIV', closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } };
    p.fire('click', { target: { tagName: 'SPAN', closest: s => (s === '[data-act]' ? a : s === '[data-cell]' ? { dataset: { cell: 'start' } } : null) }, detail: 2 });
    assert.equal(p.ev('schEdit.k'), 'start'); assert.deepEqual(p.ev('__acts.slice()'), []);
    p.ev('schEdit = null'); p.fire('click', { target: a, detail: 2 }); assert.deepEqual(p.ev('__acts.slice()'), ['a']);
    // what-if: no editing, and the Details bar shows the row's dates with the base ones
    p.ev("S.plan.sets = { a: ['o'], b: [] }; detail = { act: 'b', pane: 0 }; render()");
    assert(!html().includes('data-cell'), 'no editing while a what-if is on');
    const d = p.els['#detail'].innerHTML;
    assert(d.includes('<dt>Start</dt><dd>2027-01-11</dd>') && d.includes('<dt>Base start</dt><dd>2027-01-18</dd>') && d.includes('<dt>Base finish</dt><dd>2027-01-29</dd>'), d);
    p.ev("S.plan.sets = { a: [], b: [] }; render()"); assert(!p.els['#detail'].innerHTML.includes('<dt>Base '), p.els['#detail'].innerHTML);
  });
  await run('Level 2 card: grey third value is not saved as typed; a tie locks start and finish', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'p', p:'', name:'Pre', kind:'bar', start:'2027-02-01', dur:'5'}] }; commit()`);
    const open = () => { p.ev("openActCard('a')"); for (const [k, v] of [['aname', 'Found'], ['akind', 'bar'], ['apar', ''], ['alevel', '']]) p.setVal(k, v); };
    const box = k => p.els['#a' + k], change = (k, v) => { p.setVal('a' + k, v); p.ev(`actDateChange('${k}')`); };
    open(); assert.equal(box('finish').value, '2027-01-15'); assert.equal(box('finish').dataset.calc, '1');
    change('finish', '2027-01-08'); assert.equal(box('dur').value, '5'); assert.equal(box('dur').dataset.calc, '1'); assert.equal(box('finish').dataset.calc, undefined);
    change('finish', '2027-01-01'); p.closeCard('save'); assert.match(p.host.alerts.at(-1), /No working days/);
    assert.equal(p.state().plan.acts[0].dur, '10', 'refused: not saved');
    change('finish', '2027-01-08'); p.closeCard('save');
    const a = () => p.state().plan.acts[0]; assert.deepEqual([a().start, a().finish, a().dur], ['2027-01-04', '2027-01-08', undefined]);
    open(); p.ev("actDraft.ties = [{ from: 'p', type: 'FS', lag: 0 }]; actDateChange()");
    assert(box('start').readOnly && box('finish').readOnly && !box('dur').readOnly); assert.equal(box('start').value, '2027-02-08');
    p.setVal('tfrom0', 'p'); p.setVal('ttype0', 'FS'); p.setVal('tlag0', '0'); p.closeCard('save');
    assert.match(p.host.confirms.at(-1), /typed dates of “Found”/); assert.equal(a().start, undefined);
  });
  await run('Schedule rows and bars: one click selects, a double-click opens the card', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}] }; commit()`);
    p.ev('var __acts = []; openActCard = id => __acts.push(id)');
    for (const act of ['schsel', 'schbar']) {
      const a = { dataset: { act, id: 'a' }, tagName: act === 'schbar' ? 'g' : 'DIV', closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } };
      p.ev('S.panes[0].act = null; __acts.length = 0');
      p.fire('click', { target: a, detail: 1 }); assert.equal(p.ev('S.panes[0].act'), 'a', act + ': selected'); assert.deepEqual(p.ev('__acts.slice()'), [], act + ': one click opens nothing');
      p.fire('click', { target: a, detail: 2 }); assert.deepEqual(p.ev('__acts.slice()'), ['a'], act + ': double-click opens the card');
    }
  });
  await run('Level 2: several rows are picked, linked, copied, moved and deleted', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: ['a', 'b', 'c', 'd'].map(id => ({ id, p: '', name: id.toUpperCase(), kind: 'bar', dur: '2', ...(id === 'd' ? { start: '2027-01-04' } : {}) })) }; commit()`);
    p.ev('getSelection = () => ""');
    const click = (id, keys = {}) => { const a = { dataset: { act: 'schsel', id }, tagName: 'DIV', closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } }; p.fire('click', { target: a, detail: 1, ...keys }); };
    const sel = () => p.ev('schSel(S.panes[0]).join("")');
    const press = (key, keys = {}) => p.fire('keydown', { key, ...keys, preventDefault() {}, target: { tagName: 'BODY', classList: { contains: () => false }, closest: () => null } });
    click('c'); click('a', { ctrlKey: true }); click('b', { metaKey: true }); assert.equal(sel(), 'cab', 'click order');
    assert.match(p.ev('schHTML(S.panes[0])'), /class="ord">3<\/b><span class="code">2</);
    click('a', { ctrlKey: true }); assert.equal(sel(), 'cb', 'toggled off');
    click('b'); assert.equal(sel(), 'b', 'a plain click selects one');
    click('d', { shiftKey: true }); assert.equal(sel(), 'bcd');
    press('ArrowUp', { shiftKey: true }); assert.equal(sel(), 'bc');
    press('ArrowDown'); assert.equal(sel(), 'd', 'arrow moves from the current row');
    click('a', { ctrlKey: true }); press('F2', { ctrlKey: true });
    assert.deepEqual(p.state().plan.ties.map(t => t.from + t.to), ['da']);
    click('a'); click('d', { ctrlKey: true }); press('l', { metaKey: true });
    assert.match(p.host.alerts.at(-1), /Nothing was linked.*loop/); assert.equal(p.state().plan.ties.length, 1);
    click('b'); click('d', { ctrlKey: true }); p.host.confirmAnswer = false; press('F2', { ctrlKey: true });
    assert.match(p.host.confirms.at(-1), /typed dates of “D”/); assert.equal(p.state().plan.ties.length, 1, 'said no'); p.host.confirmAnswer = true;
    click('b'); click('c', { ctrlKey: true }); press('c', { ctrlKey: true }); press('v', { ctrlKey: true });
    assert.equal(p.state().plan.acts.map(a => a.name).join(), 'A,B,C,B copy,C copy,D'); assert.equal(p.ev('schSel(S.panes[0]).length'), 2, 'the copies are selected');
    press('Delete'); assert.match(p.host.confirms.at(-1), /Delete 2 rows/); assert.equal(p.state().plan.acts.length, 4);
    click('c'); click('d', { ctrlKey: true }); p.ev("run('schin', { dataset: {}, closest: () => ({ dataset: { pane: '0' } }) })"); await null;
    assert.equal(p.state().plan.acts.map(a => a.p).join(), ',,b,b');
  });
  await run('WBS Focus: clicking another item moves the focus to it', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'wbs'; S.panes[0].sel = 'w3'; wbsFocus(S.panes[0], S.systems[0])");
    assert.equal(p.ev('S.panes[0].focusId'), 'w3'); assert(p.ev('S.panes[0].collapsed.w1'), 'the other branch is folded');
    p.ev("S.panes[0].sel = 'd2'; paneHTML(S.panes[0])");
    assert.equal(p.ev('S.panes[0].focusId'), 'd2', 'a click on a deliverable moves the focus'); assert(p.ev('S.panes[0].focusBack'), 'still in Focus');
    assert(!p.ev('S.panes[0].collapsed.w1') && p.ev('S.panes[0].collapsed.w3'), 'its branch is open and the one it left is folded');
    p.ev("S.panes[0].sel = 'w1'; paneHTML(S.panes[0])"); assert.equal(p.ev('S.panes[0].focusId'), 'w1', 'and on an element on its path');
    p.ev("wbsFocus(S.panes[0], S.systems[0])"); assert(!p.ev('S.panes[0].focusBack'), 'the button leaves Focus; the old folds come back');
    p.ev("S.panes[0].sel = 'd3'; paneHTML(S.panes[0])"); assert.equal(p.ev('S.panes[0].focusId'), undefined, 'outside Focus a click changes nothing about folds');
  });
  await run('system bar: on every tab, one group per view, and it switches the system', async () => {
    const st = JSON.parse(sample()); st.systems.push({ id: 's2', name: 'Second', nodes: [{ id: 'x1', p: '', t: 'w', name: 'Other' }], baselines: [] });
    const p = await loadPage({ loaded: JSON.stringify(st) });
    for (const tab of ['ov', 'wbs', 'base', 'del', 'ms', 'ct', 'rs', 'if', 'cp', 'sch']) {
      p.ev(`S.tab = '${tab}'; render()`); const bar = p.els['#sysbar'].innerHTML;
      assert(bar.includes('data-act="sys"') && bar.includes('+ System') && bar.includes('Rename') && bar.includes('Delete') && bar.includes('Rev 1') && bar.includes('Second'), `${tab}: the system bar is there`);
      assert(!p.ev('paneHTML(S.panes[0])').includes('data-act="sys"'), `${tab}: and not repeated in the page`);
    }
    p.ev("S.tab = 'wbs'; S.panes.push({ ...S.panes[0], sys: 's2' }); render()");
    const two = p.els['#sysbar'].innerHTML; assert((two.match(/data-act="sys"/g) || []).length === 2 && two.includes('Left system') && two.includes('Right system'), 'two views, two selectors');
    p.fire('change', { target: { dataset: { act: 'sys' }, value: 's2', closest: () => ({ dataset: { pane: '0' } }) } });
    assert.equal(p.state().panes[0].sys, 's2', 'the selector in the bar switches that view');
    p.ev("S.tab = 'ov'; render()"); assert.equal((p.els['#sysbar'].innerHTML.match(/data-act="sys"/g) || []).length, 1, 'the Overview is one view');
  });
  await run('Flow is a view of the Deliverables tab (no Flow tab); a saved Flow tab opens there; items highlight and open on double-click', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'del'; S.panes[0].dview = 'flow'; S.panes[0].fvT = 'd:d3'; S.systems[0].cp = { start: '2027-01-04', links: [['d1', 'd3']] }");
    const h = p.ev('paneHTML(S.panes[0])');
    assert(h.includes('Target') && h.includes('data-act="dview" data-v="sheet"') && h.includes('data-act="dview" data-v="flow"') && h.includes('data-act="fvsel" data-sys="s1" data-id="d1"'), 'the Flow view, with the view buttons');
    const html = require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8');
    assert(!html.includes('data-act="tab" data-v="fv"'), 'no Flow tab in the header');
    p.ev("S.panes[0].fvsel = 'd1'"); const h2 = p.ev('fvHTML(S.panes[0], S.systems[0])'); assert(h2.includes('fsel') && h2.includes('stroke-width="2.5"') && h2.includes('stroke-dasharray'), 'selected box and its link stand out; guide lines drawn');
    p.ev('var __o = []; openCard = (q, n) => __o.push(n.id)');
    const el = { dataset: { act: 'fvsel', sys: 's1', id: 'd3' }, tagName: 'DIV', closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } };
    p.fire('click', { target: el, detail: 1 }); assert.equal(p.ev('S.panes[0].fvsel'), 'd3'); assert.deepEqual(p.ev('__o'), [], 'one click only highlights');
    p.fire('click', { target: el, detail: 2 }); assert.deepEqual(p.ev('__o'), ['d3'], 'double-click opens the card');
    const q = await loadPage({ loaded: JSON.stringify({ ...JSON.parse(sample()), tab: 'fv' }) });
    assert.equal(q.state().tab, 'del', 'a saved Flow tab opens the Deliverables tab'); assert.equal(q.state().panes[0].dview, 'flow', 'in the Flow view');
  });
  await run('Critical path: gridlines under every row, a click highlights the row in the chart and the table, a double-click opens the card', async () => {
    const p = await loadPage({ loaded: sample() });
    const change = (ds, value) => p.fire('change', { target: { dataset: ds, value, closest: () => ({ dataset: { pane: '0' } }) } });
    p.ev("S.tab = 'cp'"); change({ cpstart: '' }, '2027-01-04'); change({ k: 'dur', id: 'd2' }, '3'); change({ k: 'dur', id: 'd3' }, '2');
    p.ev('var __o = []; openCard = (q, n) => __o.push(n.id)');
    const el = { dataset: { act: 'cpsel', sys: 's1', id: 'd3' }, tagName: 'g', closest(s) { return s === '[data-pane]' ? { dataset: { pane: '0' } } : s === '[data-act]' ? this : null; } };
    let h = p.ev('cpHTML(S.panes[0], S.systems[0])');
    assert((h.match(/<line x1="0" y1="\d+" x2="\d+" y2="\d+" stroke="var\(--k7\)"/g) || []).length === 2, 'a line under each of the 2 rows'); assert(!/data-act="ovcard"/.test(h), 'a click no longer opens a card');
    p.fire('click', { target: el, detail: 1 });
    assert.equal(p.ev('S.panes[0].cpsel'), 'd3'); h = p.ev('cpHTML(S.panes[0], S.systems[0])');
    assert(h.includes('fill="var(--k12)"') && h.includes('<tr class="sel"'), 'chart band and table row highlighted'); assert.deepEqual(p.ev('__o'), []);
    p.fire('click', { target: el, detail: 2 }); assert.deepEqual(p.ev('__o'), ['d3'], 'double-click opens the deliverable');
    p.ev("S.systems[0].nodes = S.systems[0].nodes.filter(n => n.id !== 'd3'); cpHTML(S.panes[0], S.systems[0])"); assert.equal(p.ev('S.panes[0].cpsel'), null, 'a deleted row is no longer selected');
  });
  await run('Schedule chart: the selected row is shaded across the chart and the grid is drawn darker', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'b', p:'', name:'Steel', kind:'bar', start:'2027-02-04', dur:'10'}] }; S.panes[0].act = 'b'; commit()`);
    const h = p.ev('schHTML(S.panes[0])'); assert(h.includes('<rect class="selr" x="0" y="26" width=') && h.includes('fill="#dbe7ff"'), 'row b is shaded in the chart'); assert(h.includes('stroke="#d3d8e1"') && h.includes('stroke="#dfe3ea"'), 'row and month lines');
  });
  await run('projects: the home screen shows on launch and nothing loads until a project is opened; an error stays on the home screen; a project already open skips it', async () => {
    const calls = [], list = { ok: true, current: null, projects: [{ id: 'main', name: 'Main project', file: '/d/pmcl.db', exists: true, systems: 1, items: 6, lastOpened: '2026-12-20T10:00:00Z' }, { id: 'new-one', name: 'New one', file: '/d/projects/new-one/pmcl.db', exists: false }] };
    const api = { current: async () => null, list: async () => list, open: async id => { calls.push(['open', id]); return id === 'bad' ? { ok: false, error: 'The database is from a newer version.' } : { ok: true, project: { id, name: 'Main project' } }; }, home: async () => { calls.push(['home']); } };
    const p = await loadPage({ loaded: sample(), projects: api }); await new Promise(r => setTimeout(r, 20));
    const box = p.host.made.find(e => e.id === 'home'); assert(box, 'the home screen is up'); assert.equal(p.host.loads, 0, 'no data is loaded yet');
    assert(box.innerHTML.includes('Main project') && box.innerHTML.includes('1 system') && box.innerHTML.includes('New, nothing in it yet') && box.innerHTML.includes('data-home="new"') && box.innerHTML.includes('data-home="rename"'), 'projects, with counts, New project and Rename');
    const click = (home, id) => box.listeners.click[0]({ target: { closest: () => ({ dataset: { home, id, name: 'x' } }) } });
    await click('open', 'bad'); await new Promise(r => setTimeout(r, 20));
    assert(box.innerHTML.includes('newer version') && !box.removed && p.host.loads === 0, 'a refusal is shown on the home screen and nothing loads');
    await click('open', 'main'); await new Promise(r => setTimeout(r, 20));
    assert(box.removed && p.host.loads === 1, 'opening a project removes the home screen and loads its data'); assert.equal(p.state().systems[0].id, 's1');
    assert.equal(p.els['#pbtn'].textContent, 'Project: Main project'); assert.equal(p.els['#pbtn'].hidden, false, 'the header button shows in the app');
    p.ev("var __re = 0; var location = { reload() { __re++ } }"); await p.ev('goHome()'); assert.deepEqual(calls.at(-1), ['home']); assert.equal(p.ev('__re'), 1, 'Projects closes the project and reloads to the home screen');
    const q = await loadPage({ loaded: sample(), projects: { ...api, current: async () => ({ id: 'main', name: 'Main project' }) } }); await new Promise(r => setTimeout(r, 20));
    assert(!q.host.made.some(e => e.id === 'home') && q.host.loads === 1, 'after a switch the window reloads straight into the project');
    const w = await loadPage({ loaded: sample() }); assert(!w.host.made.some(e => e.id === 'home') && w.host.loads === 1, 'the browser version has no home screen'); assert.equal(w.els['#pbtn']?.hidden ?? true, true);
  });
  await run('details side bar: a click on a WBS row, a Deliverables card or a Schedule row opens the metadata; Close shuts it; Edit opens the card', async () => {
    const p = await loadPage({ loaded: sample() }), s = p.state().systems[0], d = s.nodes.find(n => n.t === 'd'), w = s.nodes.find(n => n.t === 'w');
    const click = (act, id, extra = {}) => p.fire('click', { target: { closest: sel => (sel === '[data-act]' ? { tagName: 'DIV', dataset: { act, id, sys: s.id, ...extra }, closest: () => ({ dataset: { pane: '0' } }) } : null), tagName: 'DIV' }, detail: 1 });
    const bar = () => p.els['#detail'];
    p.ev("S.tab = 'wbs'; render()"); click('sel', d.id); assert(bar().innerHTML.includes(d.name) && bar().innerHTML.includes('Deliverable'), 'a deliverable row shows its metadata'); assert.notEqual(p.ev('detail'), null, 'the bar has something to show');
    click('sel', w.id); assert(bar().innerHTML.includes('WBS element') && bar().innerHTML.includes('Contains'), 'a WBS element shows what it contains');
    click('detclose', ''); assert.equal(p.ev('detail'), null, 'Close empties the bar');
    p.ev("S.tab = 'del'; render()"); click('card', d.id); assert(bar().innerHTML.includes(d.name), 'a Deliverables card shows its metadata');
  });
  await run('the reactor sample (four systems, a project-wide schedule) draws on every tab and view, and the Details bar opens for each kind of item', async () => {
    const { readFile } = require('./logic.js'), J = readFile(require('fs').readFileSync(require('path').join(__dirname, 'samples', 'reactor-project.json'), 'utf8'));
    const p = await loadPage({ loaded: JSON.stringify({ ...J, panes: [{ sys: J.systems[0].id, view: 'tree', collapsed: {}, sel: null }], tab: 'wbs' }) });
    for (const tab of ['ov', 'wbs', 'base', 'del', 'ms', 'ct', 'rs', 'if', 'cp', 'sch']) { p.ev(`S.tab = ${JSON.stringify(tab)}; render()`); assert(p.els['#main'].innerHTML.length > 100, tab + ' draws'); }
    for (const v of ['spread', 'cards', 'flow']) { p.ev(`S.tab = 'del'; S.panes[0].dview = ${JSON.stringify(v)}; render()`); assert(p.els['#main'].innerHTML.length > 100, 'Deliverables ' + v); }
    for (const s of J.systems) { p.ev(`S.panes[0].sys = ${JSON.stringify(s.id)}; S.tab = 'cp'; render(); S.tab = 'wbs'; render()`); }
    const d = J.systems[1].nodes.find(n => n.t === 'd'), click = (act, id, sys) => p.fire('click', { target: { closest: sel => (sel === '[data-act]' ? { tagName: 'DIV', dataset: { act, id, sys }, closest: () => ({ dataset: { pane: '0' } }) } : null), tagName: 'DIV' }, detail: 1 });
    p.ev("S.tab = 'cp'; render()"); click('cpsel', d.id, J.systems[1].id); assert(p.els['#detail'].innerHTML.includes(d.name) && p.els['#detail'].innerHTML.includes(J.systems[1].name), 'Critical path item');
    const act = J.plan.acts.find(a => a.kind === 'ms'); p.ev("S.tab = 'sch'; render()"); click('schsel', act.id); assert(p.els['#detail'].innerHTML.includes(act.name) && p.els['#detail'].innerHTML.includes('Milestone'), 'Schedule milestone row');
    const body = { scrollTop: 40 }; p.els['#detail'].querySelector = () => body; p.ev('renderDetail()'); assert.equal(body.scrollTop, 40, 'a redraw keeps the scroll');
    const risk = J.plan.opps.find(o => o.kind === 'risk'); body.scrollTop = 40; p.els['#detail'].querySelector = () => ({ get scrollTop() { return body.scrollTop; }, set scrollTop(v) { body.scrollTop = v; } }); click('oppcard', risk.id); assert.equal(body.scrollTop, 0, 'another item starts at the top'); assert(p.els['#detail'].innerHTML.includes(risk.name) && p.els['#detail'].innerHTML.includes('Risk'), 'a risk card');
  });
  await run('overview: overdue risks and actions and upcoming decisions, only when there are open cards', async () => {
    const p = await loadPage({ loaded: sample() });
    assert(!p.ev("S.tab = 'ov'; ovHTML(S.panes[0])").includes('Opportunity decisions'));
    const day = n => p.ev(`addDays(localDay(), ${n})`);
    p.ev(`S.plan = { ...emptyPlan(), opps: [
      { id: 'r', kind: 'risk', name: 'Flood', status: 'Open', decideSource: 'date', decideBy: '${day(-3)}', changes: [], actions: [{ id: 'm', desc: 'Pump test', due: '${day(5)}' }] },
      { id: 'o', name: 'Night shift', status: 'Under review', cost: 5000, decideSource: 'date', decideBy: '${day(10)}', changes: [], risks: [] }] }`);
    const h = p.ev('ovHTML(S.panes[0])');
    assert(h.includes('Risks and mitigating actions') && h.includes('3 d overdue') && h.includes('Pump test') && h.includes('in 5 d'));
    assert(h.includes('Opportunity decisions') && h.includes('Night shift') && h.includes('Notes only · $5,000') && h.includes('data-act="oppedit" data-id="o"'));
  });

  await run('cards: a change can be added when its form has no lag or type fields (a real page returns null for them)', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}] }; openOppCard(null)`);
    p.ev(`const real = document.querySelector.bind(document); document.querySelector = s => (s === '#clag' || s === '#ctype' ? null : real(s))`);
    p.setVal('cact', 'a'); p.setVal('cdur', '5');
    assert.equal(p.ev(`readChange('dur').dur`), '5'); assert.equal(p.ev(`readChange('actDel').act`), 'a');
  });

  await run('opportunities: decide-by date from a schedule file, and a newer file moves it', async () => {
    const p = await loadPage({ loaded: sample() });
    const xer = d => `ERMHDR\t1\n%T\tTASK\n%F\ttask_id\ttask_code\ttask_name\ttask_type\tearly_start_date\n%R\t1\tA100\tOrder\tTT_Task\t${d} 08:00\n`;
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), opps: [{ id: 'o', name: 'Early order', status: 'Idea', decideSource: 'file', decideBy: '2027-03-01', decideRef: { uid: 'A100', name: 'Order' }, changes: [] }] }; commit()`);
    p.ev(`io.importFile = async () => ({ name: 'new.xer', text: ${JSON.stringify(xer('2027-03-08'))} })`);
    await p.ev(`run('oppfile', ${A('')})`);
    assert.equal(p.state().plan.opps[0].decideBy, '2027-03-08');
    assert.match(p.host.alerts.at(-1), /Early order: 2027-03-01 → 2027-03-08/);
  });

  await run('schedule PDF: summary and pages per selection, cut to the paper, with what was asked for', async () => {
    const p = await loadPage({ loaded: sample() });
    const acts = Array.from({ length: 60 }, (_, i) => ({ id: 'a' + i, p: '', name: 'Row ' + i, kind: 'bar', start: '2027-01-04', dur: '5' }));
    p.ev(`S.plan = { ...emptyPlan(), acts: ${JSON.stringify(acts)}, opps: [{ id: 'o', name: 'Faster <row>', status: 'Idea', cost: 1000, changes: [{ op: 'dur', act: 'a1', dur: '2' }] }], sets: { a: ['o'], b: [] } }; commit()`);
    const html = o => p.ev(`pdfHTML(S.plan, ${JSON.stringify(o)}, '2026-12-22')`), pages = h => (h.match(/class="page/g) || []).length;
    let h = html({ base: true, a: true, paper: 'letter', ties: true });
    assert.equal(pages(h), 1 + 3 + 3, 'summary, then three pages each'); assert(h.includes('11in 8.5in') && h.includes('What-if Set A') && !h.includes('What-if Set B'));
    assert(h.includes('Faster &lt;row&gt;') && !h.includes('Faster <row>'), 'names are escaped'); assert(h.includes('page 3 of 3'));
    h = html({ base: true, paper: 'tabloid', ties: false });
    assert.equal(pages(h), 1 + 2); assert(h.includes('17in 11in'));
    let made; p.ev('io.exportPdf = async (name, h, paper) => { globalThis.made = [name, h.length, paper]; }');
    p.ev('openPdfCard(S.panes[0])');
    for (const [k, v] of Object.entries({ pdflv: '2', pdfpaper: 'tabloid' })) p.setVal(k, v);
    p.ev("$('#pdfbase').checked = true"); p.closeCard('save'); await new Promise(r => setImmediate(r));
    made = p.ev('made'); assert.match(made[0], /^schedule-\d{4}-\d\d-\d\d\.pdf$/); assert.equal(made[2], 'tabloid');
  });

  await run('schedule baseline: approve, change, reject with confirm, undo, history', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'Found', kind:'bar', start:'2027-01-04', dur:'10'}, {id:'m', p:'', name:'Ready', kind:'ms', start:'2027-02-01'}] }; commit()`);
    const pane = `({dataset:{}, closest:()=>({dataset:{pane:'0'}, querySelector:()=>({value:'kickoff'})})})`;
    await p.ev(`run('schsnap', ${pane})`);
    assert.equal(p.state().plan.baselines[0].note, 'kickoff');
    p.ev("S.plan.acts[0].dur = '15'; commit()");
    assert.equal(p.state().plan.changes.length, 1, 'the pending log follows the data');
    p.ev("S.panes[0].sch.view = 'base'");
    let h = p.ev('schHTML(S.panes[0])');
    assert(h.includes('Pending changes since baseline 1: 1') && h.includes('duration: 10 → 15') && h.includes('Major milestones') && h.includes('Baseline (1)'));
    p.host.confirmAnswer = false; await p.ev(`run('schreject', ${pane})`); assert.equal(p.state().plan.acts[0].dur, '15');
    p.host.confirmAnswer = true; await p.ev(`run('schreject', ${pane})`); assert.equal(p.state().plan.acts[0].dur, '10'); assert.equal(p.state().plan.changes.length, 0);
    p.ev('undo()'); assert.equal(p.state().plan.acts[0].dur, '15', 'undo brings the changes back');
  });

  await run('overview: each box can be minimized, a row of two minimized boxes shrinks, and WBS shows its total beside the counts', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'ov'; render()`);
    let h = p.ev('ovHTML(S.panes[0])');
    assert(!h.includes('in the filters') && /<span class="cnt">\d+ items? · /.test(h), 'the total sits with the counts');
    assert.equal((h.match(/data-act="ovmin"/g) || []).length, h.includes('Risks and mitigating') ? 6 : 4);
    p.ev(`run('ovmin', ${A('wbs')})`);
    h = p.ev('ovHTML(S.panes[0])'); assert(/class="osec [ryg] min"/.test(h), 'the box is marked minimized');
    p.ev(`S.panes[0].ovMin = { wbs: 1, con: 1 }`); h = p.ev('ovHTML(S.panes[0])');
    assert(h.includes('class="or2 min"'), 'both boxes of a row minimized: that row is only headings'); p.ev(`S.panes[0].ovMin = { wbs: 1 }`); assert(!p.ev('ovHTML(S.panes[0])').includes('class="or2 min"'), 'one minimized: the row keeps its share');
  });

  await run('Schedule tab: Stacked layout, critical path to a milestone, and the Guide slide tab', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), acts: [{id:'a', p:'', name:'A', kind:'bar', dur:'5', start:'2027-01-04'}, {id:'b', p:'', name:'B', kind:'bar', dur:'10'}, {id:'c', p:'', name:'C', kind:'bar', dur:'3'}, {id:'m', p:'', name:'Done', kind:'ms'}], ties: [{id:'1', from:'a', to:'b', type:'FS', lag:0}, {id:'2', from:'a', to:'c', type:'FS', lag:0}, {id:'3', from:'b', to:'m', type:'FS', lag:0}, {id:'4', from:'c', to:'m', type:'FS', lag:0}] }; render()`);
    p.ev(`run('stackv', ${A('x')})`);
    assert.equal(p.state().panes.length, 2); assert(p.state().panes[0].stackV, 'stacked');
    p.ev(`S.panes[0].sch = { closed: {}, pxv: 4 }`);
    assert(p.ev('schHTML(S.panes[1])').includes('Match zoom') && !p.ev('schHTML(S.panes[0])').includes('Match zoom'), 'the button is on the second view only');
    p.ev(`S.panes[1].sch = { closed: {}, linked: true, pxv: 9 }; zoomOpts(S.panes[1]).pxv = 5`);
    assert.equal(p.ev('S.panes[0].sch.pxv'), 5, 'a linked second view zooms the first one: both change together');
    assert.equal(p.ev('zoomOpts(S.panes[0]) === S.panes[0].sch'), true);
    p.ev(`run('split', ${A('x')})`); assert.equal(p.state().panes.length, 2, 'Side by side switches the layout, it does not close the view'); assert(!p.state().panes[0].stackV);
    p.ev(`run('split', ${A('x')})`); assert.equal(p.state().panes.length, 1, 'the button of the layout in use closes the second view');
    assert(p.ev('schHTML(S.panes[0])').includes('Critical path to…'));
    p.ev(`S.panes[0].sch = { closed: {}, cpto: 'm' }`);
    const h = p.ev('schHTML(S.panes[0])'); assert(h.includes('3 rows, 15 working days'), 'A, B and the milestone; C has float');
    assert.equal(p.ev('guideOpen'), false, 'the Guide starts shut');
    p.ev(`run('guide', ${A('x')})`); assert.equal(p.ev('guideOpen'), true, 'the tab opens it');
  });

  await run('WBS: Collapse all, the level stepper, Focus, and the page has no Sibling, Delete or milestone filter', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'wbs'; S.systems[0].nodes = [{id:'a',p:'',t:'w',name:'A'},{id:'b',p:'a',t:'w',name:'B'},{id:'c',p:'b',t:'w',name:'C'},{id:'d',p:'c',t:'d',name:'D'}]; S.panes[0].collapsed = {}; render()`);
    const h = p.ev('wbsHTML(S.panes[0], S.systems[0])');
    assert(!h.includes('data-act="adds"') && !h.includes('data-act="rm"') && !h.includes('All deliverables') && !h.includes('Collapse all') && !h.includes('Expand all'));
    p.ev(`run('colall', ${A('x')})`); assert.deepEqual(Object.keys(p.ev('S.panes[0].collapsed')).sort(), ['a', 'b', 'c']);
    p.ev(`run('exp', ${A('x')})`); assert.deepEqual(p.ev('S.panes[0].collapsed'), {});
    const step = v => p.ev(`run('lvstep', { dataset: { v: '${v}' }, closest: () => ({ dataset: { pane: '0' } }) })`), col = () => Object.keys(p.ev('S.panes[0].collapsed')).join();
    assert(p.ev('wbsHTML(S.panes[0], S.systems[0])').includes('All levels'), 'nothing folded reads All levels');
    step(-1); assert.equal(col(), 'c'); step(-1); assert.equal(col(), 'b'); step(-1); assert.equal(col(), 'a'); step(-1); assert.equal(col(), 'a', 'level 1 is the floor');
    step(1); assert.equal(col(), 'b'); assert(p.ev('wbsHTML(S.panes[0], S.systems[0])').includes('Level 2'));
    p.ev(`S.systems[0].nodes.push({id:'z',p:'',t:'w',name:'Z'},{id:'y',p:'z',t:'w',name:'Y'}); S.panes[0].collapsed = {}; S.panes[0].sel = 'b'`); p.ev(`run('focus', ${A('x')})`);
    assert.equal(col(), 'z', 'focus on b at the deepest level: b and everything under it show, only the unrelated Z folds');
    step(-1); assert.equal(col(), 'c,z', 'stepper to level 3: the level 3 element under b folds');
    step(-1); assert.equal(col(), 'b,c,z', 'level 2: b itself shows folded');
    assert(p.ev('wbsHTML(S.panes[0], S.systems[0])').includes('Exit focus'));
    p.ev(`run('focus', ${A('x')})`); assert.equal(col(), '', 'Exit focus puts the folds back');
  });

  await run('settings: the button opens project and system settings', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`run('settings', ${A('x')})`);
    const b = p.ev(`document.querySelector('#cardbody').innerHTML`);
    assert(b.includes('Holidays') && b.includes('Project start') && b.includes('id="dk"') && b.includes('Status date'), 'settings has project and system parts');
    assert(p.ev('typeof saveSettings') === 'function');
  });

  await run('settings: Project and System tabs; a click outside saves, Escape saves, Cancel throws the changes away', async () => {
    const p = await loadPage({ loaded: sample() });
    const open = () => { p.ev(`run('settings', ${A('x')})`); p.card().getBoundingClientRect = () => ({ left: 100, right: 500, top: 100, bottom: 400 }); p.card().close = v => p.closeCard(v); };
    open(); const b = p.ev(`document.querySelector('#cardbody').innerHTML`);
    assert(b.includes('data-act="settab" data-v="project"') && b.includes('data-act="settab" data-v="system"') && b.includes('data-setpanel="project"') && b.includes('data-setpanel="system" hidden') && b.includes('id="dk"') && b.includes('Holidays'), 'two tabs, dark mode on the System tab, the rest on Project');
    assert(!/data-setpanel="project"[^>]*hidden/.test(b), 'Project shows first'); p.ev(`run('settab', {dataset:{v:'system'}, closest:()=>null})`); // the fake page has no panels to flip; it must not throw
    const outside = (x, y, target = p.card()) => (p.card().listeners.mousedown || []).forEach(f => f({ target, clientX: x, clientY: y }));
    p.setVal('hols', '2027-01-01 New Year'); outside(300, 200); // inside the window
    assert.deepEqual(p.state().plan?.holidays || [], [], 'a click inside does nothing');
    outside(300, 200, { id: 'x' }); assert.deepEqual(p.state().plan?.holidays || [], [], 'a click on something inside the window does nothing');
    outside(20, 20); assert.equal(p.state().plan.holidays.length, 1, 'a click outside closes the window and saves');
    open(); p.setVal('hols', '2027-01-01 New Year\n2027-07-05 Independence'); p.closeCard('cancel');
    assert.equal(p.state().plan.holidays.length, 1, 'Cancel saves nothing');
    open(); p.setVal('hols', '2027-01-01 New Year\n2027-07-05 Independence'); p.closeCard('');
    assert.equal(p.state().plan.holidays.length, 2, 'Escape keeps the changes: only Cancel discards');
    open(); p.setVal('setstatus', '2026-12-01'); p.closeCard('save'); assert.equal(p.state().guide.statusDate, '2026-12-01');
  });
  await run('P6 ID: a column on the Deliverables sheet and a field on the card, kept on the deliverable; a repeat is flagged; the search finds it', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.tab = 'del'; S.systems[0].nodes.find(n => n.id === 'd1').p6id = 'A1000'; S.systems[0].nodes.find(n => n.id === 'd2').p6id = 'A1000'; commit()");
    let h = p.ev('paneHTML(S.panes[0])');
    assert(h.includes('P6 ID') && h.includes('data-k="p6id" data-id="d1"') && (h.match(/class="clashc"[^>]*title="Another deliverable/g) || []).length === 2, 'the column, with both repeats flagged');
    const hdr = (h.match(/<th><span class="ci">[A-Z]/g) || []).length; assert.equal(hdr, p.ev('COLUMNS.length'), 'one header per column, P6 ID among them');
    p.fire('change', { target: { dataset: { k: 'p6id', id: 'd3' }, value: ' A2000 ', closest: () => ({ dataset: { pane: '0' } }) } });
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd3').p6id, 'A2000', 'typed in the sheet');
    p.ev("S.panes[0].dq = 'a2000'"); h = p.ev('paneHTML(S.panes[0])'); assert(h.includes('data-id="d3"') && !h.includes('data-id="d1"'), 'search by P6 ID');
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n => n.id === 'd1'))"); assert(p.ev("document.querySelector('#cardbody').innerHTML").includes('id="c_p6id" value="A1000"'), 'on the card');
    p.setVal('c_p6id', 'B5'); p.closeCard('save'); await new Promise(r => setImmediate(r)); assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').p6id, 'B5');
    p.ev("openCard(S.panes[0], S.systems[0].nodes.find(n => n.id === 'd1'))"); p.setVal('c_p6id', ''); p.closeCard('save'); await new Promise(r => setImmediate(r));
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').p6id, undefined, 'cleared when emptied');
    assert.deepEqual(p.ev('validate(S)'), []);
    p.ev("S.panes[0].colw = SHEET_W.slice(0, -1).map((w, i) => w + i); S.panes[0].dq = ''; paneHTML(S.panes[0])"); assert.equal(p.ev('S.panes[0].colw.length'), p.ev('SHEET_W.length'), 'widths saved before the column existed get one more');
    assert(p.ev("COLUMNS.map(c => c.label).includes('P6 ID')"), 'in the CSV export too');
  });
  await run('Guide check lists: each section can be minimized to its heading, all at once, and it is remembered', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.panes[0].sel = null; guideMode = 'daily'"); const full = p.ev("checkHTML('daily')");
    assert(full.includes('data-act="gmin"') && full.includes('data-act="gminall" data-v="1"') && full.includes('data-act="gminall" data-v=""'), 'each section has a fold heading; Minimize all and Show all');
    const id = /data-act="gmin" data-id="(daily\.[a-z]+)"/.exec(full)[1];
    p.ev(`run('gmin', {dataset:{id:'${id}'}, closest:()=>null})`); const one = p.ev("checkHTML('daily')");
    assert(one.includes('▸') && one.length < full.length, 'a section folds to its heading (the others stay open)'); assert.equal(p.ev('guideMin["' + id + '"]'), 1);
    p.ev(`run('gminall', {dataset:{v:'1'}, closest:()=>null})`); const all = p.ev("checkHTML('daily')");
    assert(!all.includes('▾ ') && !all.includes('class="di"'), 'everything minimized'); assert(all.includes('data-act="gseen"') || !full.includes('data-act="gseen"'), 'Mark checked stays on a folded heading');
    p.ev(`run('gminall', {dataset:{v:''}, closest:()=>null})`); assert.equal(p.ev("checkHTML('daily')").length, full.length, 'Show all puts it back');
  });
  await run('milestones by system: matrix, swimlane and dot plot, with the project as the last system', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.milestones = [{id:'m1', name:'M1', target:'2027-03-01'}]; S.systems[0].nodes = [{id:'x', p:'', t:'d', name:'X', ms:'m1', plannedFinish:'2027-03-10', status:'In progress'}]; S.panes[0].msv = 'matrix'`);
    let h = p.ev('msByHTML(S.panes[0])');
    assert(h.includes('<table class="msxt">') && h.includes('9 days late') && h.includes('Project (last system)'), 'the matrix shows the system and the project row');
    for (const v of ['lane', 'dots']) { p.ev(`S.panes[0].msv = '${v}'`); h = p.ev('msByHTML(S.panes[0])'); assert(h.includes('<svg') && h.includes('<title>'), v + ' draws'); }
    p.ev(`S.tab = 'sch'; S.plan = emptyPlan(); S.panes[0].sch = { closed: {}, view: 'ms' }`); assert(p.ev('schHTML(S.panes[0])').includes('Milestones by system'), 'the Schedule tab has the same view');
  });

  await run('guide: Project Setup Complete shows only when every step is settled, and hides the New project list', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`guideMode = 'new'; setGuide(true); renderGuide()`);
    assert(!p.ev(`$('#guide').innerHTML`).includes('Project Setup Complete'), 'not while steps are open');
    p.ev(`S.guide = { skip: Object.fromEntries(guideSteps(S).map(x => [x.id, '1'])) }; renderGuide()`);
    let h = p.ev(`$('#guide').innerHTML`);
    assert(h.includes('Project Setup Complete') && h.includes('>New project<'), 'every step settled: the button appears');
    p.ev(`run('gsetup', $('#guide [data-act=gsetup]'))`);
    h = p.ev(`$('#guide').innerHTML`);
    assert(!h.includes('>New project<') && h.includes('>Daily<') && p.ev('guideMode') === 'daily', 'the New project button is gone');
  });

  await run('guide daily list: quick updates, checked groups and history', async () => {
    const p = await loadPage({ loaded: sample() });
    const tap = (act, ds) => p.ev(`run(${JSON.stringify(act)}, { closest: () => null, dataset: ${JSON.stringify(ds)} })`);
    const sid = p.state().systems[0].id;
    p.ev("S.systems[0].nodes.find(n => n.id === 'd1').plannedFinish = '2000-01-01'; commit(); setGuide(true); setGuideMode('daily')");
    assert(p.ev("checkHTML('daily')").includes('days late'));
    await tap('gfix', { kind: 'deliv', id: 'd1', sys: sid, sub: '' });
    assert.equal(p.state().systems[0].nodes.find(n => n.id === 'd1').status, 'Complete');
    await tap('gday', {});
    const log = Object.values(p.state().guide.log);
    assert.equal(log.length, 1); assert.equal(log[0].done, '1');
    await tap('gseen', { id: 'deliv' }); await tap('gskip', { id: 'contracts' }); await tap('gskip', { id: 'contracts' });
    assert(p.state().guide.log, 'undoing a skipped step keeps the history');
  });

  await run('guide weekly and monthly lists keep their own history; status report builds', async () => {
    const p = await loadPage({ loaded: sample() });
    const tap = (act, ds = {}) => p.ev(`run(${JSON.stringify(act)}, { closest: () => null, dataset: ${JSON.stringify(ds)} })`);
    for (const m of ['weekly', 'monthly']) { p.ev(`setGuide(true); setGuideMode('${m}')`); assert(p.ev(`checkHTML('${m}')`).includes(`Guide: ${m} check`)); await tap('gday'); }
    const g = p.state().guide;
    assert.equal(Object.keys(g.week).length, 1); assert.equal(Object.keys(g.month).length, 1); assert(!g.log);
    const html = p.ev('statusHTML(S, localDay())');
    for (const h of ['Project status report', 'Milestones', 'Systems', 'Open risks', 'Open interfaces']) assert(html.includes(h), h);
    assert(!html.includes('undefined') && !html.includes('NaN'));
  });

  await run('guide status date, summary and reasons reach the status report', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.guide = { statusDate: '2020-01-06', summary: 'On track <ok>', summaryDate: '2020-01-06' }; commit(); setGuide(true); setGuideMode('monthly')");
    const panel = p.ev("checkHTML('monthly')"), html = p.ev('statusHTML(S, localDay())');
    assert(panel.includes('days old') && panel.includes('Summary for the report') && panel.includes('Changes since baseline'));
    for (const h of ['status date Jan 6', 'On track &lt;ok&gt;', 'Decisions needed', 'Behind the status date', 'with reasons', 'Critical path']) assert(html.includes(h), h);
    assert(!html.includes('undefined') && !html.includes('NaN'));
  });

  // ---- Project and system milestones, and Level 2 rows ----
  const change = (p, dataset, value, checked) => { p.fire('change', { target: { dataset, value, checked, tagName: 'INPUT', closest: () => null, classList: { contains: () => false } } }); };
  const twoSys = async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.systems.push({ id: 's2', name: 'Other', nodes: [{ id: 'd9', p: '', t: 'd', name: 'X', ms: 'm1' }], baselines: [] }); resetHist()");
    return p;
  };
  await run('system milestone: asks before removing tags; pickers offer only project and own milestones', async () => {
    const p = await twoSys();
    p.host.confirmAnswer = false;
    change(p, { msScope: 'm1' }, 's1');
    assert.equal(p.state().milestones[0].systemId, undefined, 'cancel changes nothing');
    assert(p.host.confirms[0].includes('1 deliverable'));
    p.host.confirmAnswer = true;
    change(p, { msScope: 'm1' }, 's1');
    assert.equal(p.state().milestones[0].systemId, 's1');
    assert.equal(p.ev("S.systems[1].nodes[0].ms"), undefined);
    assert(!p.ev("tagBox({ sys: 's2', sel: 'd9' })").includes('Design freeze'));
    assert(p.ev("tagBox({ sys: 's1', sel: 'd1' })").includes('Design freeze'));
    change(p, { msRoll: 'm1' }, 'm2');
    assert.equal(p.state().milestones[0].rollsInto, 'm2');
    assert.equal(p.ev('validate(S).join()'), '');
    await p.ev(`run('delsys', {dataset:{}, closest:()=>({dataset:{pane:'0'}})})`);
    assert.equal(p.state().systems.length, 1);
    assert.equal(p.state().milestones[0].systemId, undefined, 'released to the project');
    assert.equal(p.ev('validate(S).join()'), '');
  });
  await run('Level 2 rows: preview before linking; new and renamed rows stay in step; a deleted milestone stays deleted', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.plan = { ...emptyPlan(), acts: [{ id: 'r1', p: '', name: 'design freeze', kind: 'ms', start: '2027-02-01' }, { id: 'r2', p: '', name: 'Fuel load', kind: 'ms' }] }; resetHist()");
    assert(p.ev('msByHTML(S.panes[0])').includes('Link 2 Level 2 milestone row(s)'));
    p.ev('openMsLinkCard()');
    assert(p.els['#cardbody'].innerHTML.includes('Fuel load') && p.state().plan.acts[0].milestoneId === undefined, 'shown, not applied');
    p.ev('saveMsLinks()');
    let s = p.state();
    assert.equal(s.plan.acts[0].milestoneId, 'm1'); assert.equal(s.milestones.at(-1).name, 'Fuel load');
    change(p, { msName: 'm1' }, 'Design locked');
    assert.equal(p.state().plan.acts[0].name, 'Design locked');
    p.ev("S.plan.acts[0].name = 'Freeze'; commit()");
    assert.equal(p.state().milestones[0].name, 'Freeze');
    p.ev("S.plan.acts.push({ id: 'r3', p: '', name: 'Turnover', kind: 'ms' }); commit()");
    s = p.state();
    assert.equal(s.milestones.at(-1).id, s.plan.acts[2].milestoneId);
    const n = s.milestones.length;
    await p.ev(`run('delms', ${A('m1')})`);
    p.ev("S.plan.acts[0].start = '2027-02-02'; commit()");
    assert.equal(p.state().milestones.length, n - 1, 'not re-created');
    assert.equal(p.state().plan.acts[0].milestoneId, undefined);
  });
  await run('per unit milestone: unit targets, fill, repeating row with a diamond, forecast per unit', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.milestones[0].target = '2027-03-01'; S.plan = { ...emptyPlan(), units: { count: 3 }, acts: [{ id: 'r1', p: '', name: 'Design freeze', kind: 'ms', start: '2027-02-01', milestoneId: 'm1' }] }; resetHist()");
    change(p, { msPer: 'm1' }, '', true);
    assert.deepEqual(p.state().plan.acts[0].repeat, {});
    assert(p.ev('msEditHTML()').includes('data-ms-unit="m1" data-n="3" value="2027-03-01"'));
    change(p, { msUnit: 'm1', n: '1' }, '2027-02-01');
    assert.deepEqual(p.state().milestones[0].targets, { 1: '2027-02-01', 3: '2027-03-01' });
    await p.ev(`run('msfill', { dataset: { id: 'm1' }, closest: s => s === '[data-pane]' ? null : { querySelector: () => ({ value: '7' }) } })`);
    assert.deepEqual(p.state().milestones[0].targets, { 1: '2027-02-01', 2: '2027-02-08', 3: '2027-02-15' });
    assert.equal(p.ev('validate(S).join()'), '');
    const h = p.ev('msByHTML(S.panes[0])');
    assert(h.includes('Unit 3') && h.includes('10 working days ahead'), 'full plant against the last target');
    assert(p.ev("ganttSVG(planRows(S.plan, {}), S.plan, planSchedule(S.plan), { t0: '2027-01-01', t1: '2027-04-01', px: 4 }).body").includes('l7 7l-7 7l-7-7z'));
    change(p, { msPer: 'm1' }, '', false);
    const s = p.state();
    assert.equal(s.plan.acts[0].repeat, undefined); assert.equal(s.milestones[0].target, '2027-02-15');
  });

  await run('units: Settings sets the count and names, warns before dropping, and Cancel on the warning saves nothing', async () => {
    const p = await loadPage({ loaded: sample() });
    const settings = (count, names) => { p.ev('openSettings()'); p.setVal('setunits', count); p.setVal('setunames', names); p.setVal('hols', ''); p.setVal('setstatus', ''); p.closeCard('save'); };
    settings('4', 'North\nSouth\n\n');
    assert.deepEqual(p.state().plan.units, { count: 4, names: ['North', 'South'] });
    p.ev(`S.plan = { ...S.plan, acts: [{ id: 'a', p: '', name: 'Fab', kind: 'bar', start: '2027-01-04', dur: '5', repeat: {}, unit: { 3: { dur: '9' } } }] }; commit()`);
    p.host.confirmAnswer = false; settings('2', 'North\nSouth');
    assert(p.host.confirms.at(-1).includes('Unit 3') && p.state().plan.units.count === 4 && p.state().plan.acts[0].unit, 'declined: nothing changes');
    p.host.confirmAnswer = true; settings('2', 'North\nSouth');
    assert.equal(p.state().plan.units.count, 2); assert(!p.state().plan.acts[0].unit, 'the removed unit went');
  });

  await run('units: the activity card marks a row, edits one unit and picks the units of a tie; the row list shows it', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), units: { count: 3 }, acts: [{ id: 'a', p: '', name: 'Fab', kind: 'bar', start: '2027-01-04', dur: '5' }, { id: 'b', p: '', name: 'Install', kind: 'bar', dur: '2' }], ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }] }; commit()`);
    const open = id => { p.ev(`openActCard('${id}')`); for (const [k, v] of [['aname', id === 'a' ? 'Fab' : 'Install'], ['akind', 'bar'], ['apar', ''], ['alevel', '']]) p.setVal(k, v);
      for (let n = 1; n <= 3; n++) { for (const k of ['udur', 'ulag', 'unb']) p.setVal(k + n, ''); p.ev(`$('#uoff${n}').checked = false`); } };
    assert(p.ev(`openActCard('a'); $('#cardbody').innerHTML`).includes('Repeat per unit (3 units)'));
    open('a'); p.ev(`$('#arepeat').checked = true; actDraft.here = true`); p.setVal('artype', 'FS'); p.setVal('arlag', '0'); p.setVal('arlines', ''); p.setVal('udur2', '8'); p.closeCard('save');
    const a = () => p.state().plan.acts[0];
    assert.deepEqual([a().repeat, a().unit], [{ chain: { type: 'FS' } }, { 2: { dur: '8' } }]);
    // the successor happens once: its tie can wait for one unit
    assert(p.ev(`openActCard('b'); $('#cardbody').innerHTML`).includes('After the last unit'));
    open('b'); p.ev(`$('#arepeat').checked = false`); p.setVal('tfrom0', 'a'); p.setVal('ttype0', 'FS'); p.setVal('tlag0', '0'); p.setVal('tunit0', '2'); p.closeCard('save');
    assert.equal(p.state().plan.ties[0].units, 2);
    const h = p.ev('schHTML(S.panes[0])');
    assert(h.includes('class="rpt"') && h.includes('×3') && !h.includes('a~1'), 'marked, and no unit ids on screen');
    assert(!/data-cell="start"[^>]*>Jan 4/.test(h), 'start of a repeated row is typed in the card');
    p.ev(`S.plan.acts[0].dur = ''; commit()`);
    assert(p.ev('schHTML(S.panes[0])').includes('1 row(s) need attention') || p.ev('schHTML(S.panes[0])').includes('2 row(s) need attention'), 'rows are counted, not units');
  });

  await run('units: comparing with a baseline uses its units; a card can reach chosen units and change the unit rule', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.plan = { ...emptyPlan(), units: { count: 3 }, acts: [{ id: 'a', p: '', name: 'Fab', kind: 'bar', start: '2027-01-04', dur: '5', repeat: { chain: { type: 'FS' } } }] }; S.plan = approveBaseline(S.plan, '', '2027-01-01T00:00:00Z', '2027-01-01'); S.plan.units = { count: 1 }`);
    assert.equal(p.ev(`planSchedule(compareBase(S.plan, { vsBase: true })).finish`), '2027-01-22');
    p.ev(`S.plan.units = { count: 3 }; openOppCard(null); $('#copto').value = ''; $('#cact').value = 'a'; for (const k of ['rtype', 'rlag', 'rlines']) $('#c' + k).value = ''; $('#cunits').selectedOptions = []`);
    assert(p.ev(`changeFields('chain')`).includes('id="cunits" multiple'));
    assert.deepEqual(JSON.parse(p.ev(`JSON.stringify(readChange('chain'))`)), { op: 'chain', act: 'a' }, 'series to parallel');
    p.ev(`$('#cunits').selectedOptions = [{ value: '2' }]; $('#cdur').value = '9'`);
    assert.deepEqual(JSON.parse(p.ev(`JSON.stringify(readChange('dur'))`)), { op: 'dur', act: 'a', dur: '9', units: [2] });
  });

  await run('unit views: rolled up opens into units, by unit groups them, a unit row selects its row; LOB, critical path, target, PDF', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.milestones[0].perUnit = '1'; S.milestones[0].targets = { 1: '2027-01-08', 2: '2027-01-29' };
      S.plan = { ...emptyPlan(), units: { count: 2, names: ['North'] }, acts: [
        { id: 'g', p: '', name: 'System', kind: 'bar' },
        { id: 'a', p: 'g', name: 'Fab', kind: 'bar', start: '2027-01-04', dur: '5', repeat: { chain: { type: 'FS' } } },
        { id: 'm', p: 'g', name: 'Ready', kind: 'ms', milestoneId: 'm1', repeat: {} },
        { id: 'z', p: '', name: 'Plant done', kind: 'ms' }],
        ties: [{ id: 't', from: 'a', to: 'm', type: 'FS', lag: 0 }, { id: 'u', from: 'm', to: 'z', type: 'FS', lag: 0 }] };
      S.panes[0].sch = { closed: {} }; resetHist()`);
    const html = () => p.ev('schHTML(S.panes[0])'), ids = () => JSON.parse(p.ev('JSON.stringify(unitRows(S.plan, S.panes[0].sch).map(r => r.a.id))'));
    let h = html();
    assert(h.includes('data-v="lob"') && h.includes('×2') && h.includes('data-u="1"'), 'view choice, mark, chevron to open');
    assert(h.includes('value="m~1"') && h.includes('Ready (North)'), 'critical path to one unit');
    assert(h.includes('class="tgt"') && h.includes('-10d</tspan>'), 'target marker and working days (latest unit: Jan 15 against Jan 29 is 10 ahead)');
    p.ev(`S.panes[0].sch.uopen = { a: true }`); assert.deepEqual(ids(), ['g', 'a', 'a~1', 'a~2', 'm', 'z']);
    p.ev(`S.panes[0].sch.units = 'unit'`);
    assert.deepEqual(ids(), ['~0', 'z', '~1', 'g~1', 'a~1', 'm~1', '~2'], 'once first, then a section per unit; only the first unit starts open');
    p.ev(`S.panes[0].sch.uopen['~2'] = true`);
    h = html();
    assert(h.includes('data-id="a~2"') && h.includes('North') && h.includes('Unit 2') && !h.includes('data-act="schsel" data-id="~'), 'sections are not rows');
    assert(/data-act="schbar" data-id="a~2"><title>Fab\nJan 11, 27 to Jan 15, 27/.test(h), 'unit 2 has its own dates');
    await p.ev(`run('schsel', { dataset: { act: 'schsel', id: 'a~2' }, closest: s => s === '[data-pane]' ? { dataset: { pane: '0' } } : null })`);
    assert.equal(p.state().panes[0].act, 'a', 'the row under it is selected');
    const det = p.ev(`actDetail('a', 0, undefined, 2)`); assert(det.includes('Unit 2') && det.includes('2027-01-11'));
    p.ev(`S.panes[0].sch.cpto = 'm~1'`); assert(html().includes('to Ready (North)'));
    p.ev(`lobHTML = (P, sc, o) => '<i>LOB ' + o.width + '</i>'; lobPages = () => ['<svg>page one</svg>', '<svg>page two</svg>']; S.panes[0].sch.units = 'lob'`);
    assert(html().includes('<i>LOB '));
    const pdf = o => p.ev(`pdfHTML(S.plan, ${JSON.stringify({ base: true, paper: 'letter', ...o })}, '2027-01-04')`);
    assert(pdf({ units: 'lob' }).includes('page two') && pdf({ units: 'lob' }).includes('2 of 2'));
    assert(pdf({}).includes('Fab ×2') && !pdf({ units: 'unit' }).includes('×2'));
    assert(pdf({ units: 'unit' }).includes('North'));
    // compare by unit: the baseline view lists the units that moved
    p.ev(`S.plan = approveBaseline(S.plan, '', '2027-01-01T00:00:00Z', '2027-01-01'); S.plan.acts[1].unit = { 2: { dur: '7' } }; S.panes[0].sch = { closed: {}, view: 'base' }`);
    h = html(); assert(h.includes('By unit against baseline 1') && h.includes('<td>Unit 2<td>') === false && h.includes('<td>Unit 2</td><td>Fab</td>') && h.includes('+2d'));
  });

  await run('line of balance: a series per repeated activity, unit bars with hover titles, pages for print, a message when nothing repeats', async () => {
    const p = await loadPage({ loaded: sample() });
    const acts = "[{ id: 'a', p: '', name: 'Fab <1>', kind: 'bar', start: '2027-01-04', dur: '5', repeat: { chain: { type: 'FS' } } }, { id: 'b', p: '', name: 'Ship', kind: 'bar', dur: '2', repeat: {} }, { id: 'c', p: '', name: 'Once', kind: 'bar', start: '2027-01-04', dur: '2' }]";
    p.ev(`S.plan = { ...emptyPlan(), units: { count: 16 }, acts: ${acts}, ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }] }`);
    const h = p.ev('lobHTML(S.plan, planSchedule(S.plan), { width: 800 })');
    assert.equal((h.match(/<circle|stroke-width="5"/g) || []).length, 32, 'a bar per unit of each repeated activity');
    assert(h.includes('Fab &lt;1&gt;, Unit 16') && h.includes('2  Ship') && !h.includes('Once') && !/NaN|undefined/.test(h));
    const pages = o => p.ev(`lobPages(S.plan, planSchedule(S.plan), ${o})`);
    assert.equal(pages('{ width: 960 }').length, 1);
    assert(!pages('{ width: 960 }')[0].includes('var('), 'literal colours for print');
    assert.equal(pages('{ width: 960, height: 250 }').length, 2);
    p.ev('S.plan.units = { count: 1 }');
    assert(p.ev('lobHTML(S.plan, planSchedule(S.plan), {})').includes('Nothing repeats per unit'));
  });

  await run('review fixes: the predecessor list skips loops; paste asks first; reject trims milestone targets and keeps names', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.tab = 'sch'; S.plan = { ...emptyPlan(), units: { count: 3 }, acts: [{ id: 'G', p: '', name: 'Grp', kind: 'bar', repeat: { chain: { type: 'FS' } } }, { id: 'a', p: 'G', name: 'Fab', kind: 'bar', start: '2027-01-04', dur: '5', unit: { 2: { dur: '9' } } }, { id: 'b', p: 'G', name: 'Fit', kind: 'bar', dur: '2' }, { id: 'z', p: '', name: 'Zed', kind: 'bar', start: '2027-01-04', dur: '1' }], ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }] }; commit()`);
    const list = p.ev(`actDraft = { id: 'a', ties: [{ from: '', type: 'FS' }] }; tieRows()`);
    assert(!list.includes('value="b"') && list.includes('value="z"'), 'a successor is not offered');
    p.ev(`schClip = clipActs(S.plan, ['a'])`); p.host.confirmAnswer = false; p.ev(`schPaste({ act: 'z', acts: ['z'] })`);
    assert(p.host.confirms.at(-1).includes('per-unit changes') && p.state().plan.acts.length === 4, 'declined: not pasted');
    p.ev(`S.milestones[0] = { id: 'm1', name: 'Old', perUnit: '1', targets: { 1: '2027-02-01' } }; S.plan = { ...emptyPlan(), units: { count: 2 }, acts: [{ id: 'r', p: '', name: 'Old', kind: 'ms', start: '2027-01-04', milestoneId: 'm1', repeat: {} }] }; S.plan = approveBaseline(S.plan, '', '2027-01-01T00:00:00Z', '2027-01-01'); resetHist()`);
    p.ev(`S.plan = { ...S.plan, units: { count: 4 }, acts: [{ ...S.plan.acts[0], name: 'New' }] }; S.milestones[0] = { ...S.milestones[0], name: 'New', targets: { 1: '2027-02-01', 4: '2027-05-01' } }; commit()`);
    p.host.confirmAnswer = true; await p.ev(`run('schreject', { dataset: {}, closest: () => null })`);
    assert(p.host.confirms.at(-1).includes('Unit 4'), 'the confirm says what goes');
    const s = p.state();
    assert.deepEqual([s.milestones[0].name, s.milestones[0].targets, s.plan.units.count], ['New', { 1: '2027-02-01' }, 2]);
    assert.equal(p.ev('validate(S).join()'), '');
  });

  await run('details panel: a field saves when left, by the card rules, one undo step each; a refused value changes nothing', async () => {
    const p = await loadPage({ loaded: sample() });
    const later = () => new Promise(r => setTimeout(r, 5));
    const bar = () => p.els['#detail'], node = id => p.state().systems[0].nodes.find(n => n.id === id);
    const field = (det, v, value, tagName = 'INPUT') => ({ tagName, value, dataset: { det, v }, closest: () => null });
    const open = d => p.ev(`detail = ${JSON.stringify(d)}; render()`);
    const leave = async (det, v, value) => { p.fire('focusout', { target: field(det, v, value) }); await later(); };
    open({ sys: 's1', id: 'd2' });
    assert(bar().innerHTML.includes('data-det="name"') && bar().innerHTML.includes('data-det="preparer"') && bar().innerHTML.includes('data-act="detmin"'), 'editable, along the bottom');
    const steps = p.ev('hist.undo.length');
    await leave('name', 'Plan', 'Plan B'); assert.equal(node('d2').name, 'Plan B'); assert.equal(p.ev('hist.undo.length'), steps + 1); assert(bar().innerHTML.includes('Plan B'));
    await leave('name', 'Plan B', 'Plan B'); assert.equal(p.ev('hist.undo.length'), steps + 1, 'unchanged: nothing saved');
    await leave('name', 'Plan B', ''); assert.equal(node('d2').name, 'Plan B'); assert.equal(p.host.alerts.length, 1, 'refused with the reason');
    await leave('dur', '', '1.5'); await leave('evmStart', '', '0002-01-05'); assert.equal(p.host.alerts.length, 3); assert(!node('d2').dur && !node('d2').evmStart);
    await leave('status', 'Not started', 'Complete'); assert.equal(node('d2').status, 'Complete'); assert(node('d2').actualFinish, 'the actual dates are stamped');
    assert(/data-det="plannedStart"[^>]*disabled/.test(bar().innerHTML), 'planned dates are locked, as in the card');
    p.ev('undo()'); assert(!node('d2').status);

    // a press elsewhere: saved on the click, to the item typed on, and the click still acts
    p.fire('mousedown', { target: { closest: () => null } });
    p.fire('focusout', { target: field('note', '', 'kept') });
    assert(!node('d2').note, 'waits for the click');
    const a = { dataset: { act: 'sel', id: 'd1' }, tagName: 'DIV', closest: q => (q === '[data-act]' ? a : q === '[data-pane]' ? { dataset: { pane: '0' } } : null) };
    p.fire('click', { target: a, detail: 1 }); p.fire('mouseup', {}); await later();
    assert.equal(node('d2').note, 'kept'); assert.equal(p.ev('detail.id'), 'd1'); assert(bar().innerHTML.includes('Spec'));

    // typing is not thrown away by a redraw, and keys in the panel do not reach the rows
    const typing = field('name', 'Spec', 'Sp'); bar().contains = x => x === typing;
    p.ctx.document.activeElement = typing; const was = bar().innerHTML; p.ev("S.systems[0].nodes[2].name = 'Other'; render()");
    assert.equal(bar().innerHTML, was); p.ctx.document.activeElement = { tagName: 'BODY' };

    p.ctx.localStorage = { getItem: k => ({ pmclDetRO: '1', pmclDetPos: 'right' })[k] || null, setItem() {} };
    p.ev('render()'); assert(!bar().innerHTML.includes('data-det') && !bar().innerHTML.includes('detmin'), 'read only, on the right side');

    // Settings: saved on Save, dropped on Cancel
    const set = []; p.ctx.localStorage = { getItem: () => null, setItem: (k, v) => set.push(k + '=' + v) };
    const choose = how => { p.ev('openSettings()'); for (const [id, v] of [['setdetedit', '1'], ['setdetpos', 'right'], ['setunits', ''], ['setstatus', ''], ['hols', '']]) p.setVal(id, v); p.closeCard(how); };
    choose('cancel'); assert(!set.some(x => x.startsWith('pmclDet')));
    choose('save'); assert(set.includes('pmclDetRO=1') && set.includes('pmclDetPos=right'));
  });
  await run('details panel: schedule rows and risk cards edit by the same rules; what-ifs, Compare columns and decided cards are read-only', async () => {
    const p = await loadPage({ loaded: sample() });
    const later = () => new Promise(r => setTimeout(r, 5));
    const bar = () => p.els['#detail'];
    const act = id => p.state().plan.acts.find(a => a.id === id);
    const leave = async (det, v, value) => { p.fire('focusout', { target: { tagName: 'INPUT', value, dataset: { det, v }, closest: () => null } }); await later(); };
    p.ev(`S.plan = { ...emptyPlan(), acts: [{ id: 'a', p: '', name: 'Fab', kind: 'bar', start: '2027-01-04', dur: '5' }, { id: 'b', p: '', name: 'Install', kind: 'bar', dur: '2' }], ties: [{ id: 't', from: 'a', to: 'b', type: 'FS', lag: 0 }],
      opps: [{ id: 'r', kind: 'risk', name: 'Flood', status: 'Open', decideSource: 'date', changes: [], actions: [] }] }; S.tab = 'sch'; commit(); detail = { act: 'a', pane: 0 }; render()`);
    assert(bar().innerHTML.includes('data-det="finish" data-v="2027-01-08"'), 'the worked-out finish shows');
    await leave('finish', '2027-01-08', '2027-01-12'); assert.deepEqual([act('a').finish, act('a').dur], ['2027-01-12', undefined], 'a new finish changes the duration, as in the card');
    await leave('finish', '2027-01-12', '2026-01-01'); assert.equal(act('a').finish, '2027-01-12'); assert.equal(p.host.alerts.length, 1);
    p.ev("detail = { act: 'b', pane: 0 }; render()");
    assert(/data-det="start"[^>]*disabled/.test(bar().innerHTML) && !/data-det="dur"[^>]*disabled/.test(bar().innerHTML), 'tied: duration only');
    await leave('dur', '2', '4'); assert.deepEqual([act('b').dur, p.state().plan.ties[0].id], ['4', 't']);
    p.ev("S.plan.sets = { a: ['r'], b: [] }; render()"); assert(!bar().innerHTML.includes('data-det'), 'what-if on');
    p.ev("S.plan.sets = { a: [], b: [] }; detail = { act: 'a', pane: 0, col: 'base' }; render()"); assert(!bar().innerHTML.includes('data-det'), 'a Compare column');
    p.ev("detail = { opp: 'r' }; render()");
    await leave('likelihoodPct', '', '40'); assert.equal(p.state().plan.opps[0].likelihoodPct, 40);
    await leave('likelihoodPct', '40', '400'); assert.equal(p.state().plan.opps[0].likelihoodPct, 40);
    p.host.confirmAnswer = true; await leave('status', 'Open', 'Mitigated'); assert(p.state().plan.opps[0].decidedOn, 'closed as the card closes it');
    assert(!bar().innerHTML.includes('data-det'), 'decided: read-only');
  });

  await run('sprint findings: repeated duration, negative risk cost, tab change, plurals, line of balance, unit rows as drop targets', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev(`S.plan = { ...emptyPlan(), units: { count: 4 }, acts: [{ id: 'a', p: '', name: 'Fab', kind: 'bar', start: '2027-01-04', finish: '2027-01-08', repeat: { chain: { type: 'FS', lag: 0 } } }],
      opps: [{ id: 'r', kind: 'risk', name: 'Flood', status: 'Open', decideSource: 'date', changes: [], actions: [] }] }; S.tab = 'sch'; commit(); detail = { act: 'a', pane: 0 }; render()`);
    assert(p.els['#detail'].innerHTML.includes('data-det="dur" data-v="5"'), 'the days of one unit, not the span of all four');
    p.ev("detSaveOpp('r', 'costLow', '-5')"); assert.equal(p.state().plan.opps[0].costLow, undefined); assert.equal(p.host.alerts.length, 1);
    p.ev("S.tab = 'wbs'; render()"); assert.equal(p.ev('detail'), null, 'the panel does not follow to another tab');
    assert.deepEqual([p.ev('nDays(1)'), p.ev('nDays(2)')], ['1 day', '2 days']);
    const svg = p.ev(`lobPages({ ...emptyPlan(), units: { count: 2 }, acts: [{ id: 'a', p: '', name: 'Fab', kind: 'bar', repeat: {} }] }, { dates: { 'a~1': { start: '2027-03-01', finish: '2027-03-05' }, 'a~2': { start: '2035-03-01', finish: '2035-03-05' } } }, { width: 600, screen: true, height: 500 })[0]`);
    assert.equal(svg.match(/class="lobs" data-s="0"/g).length, 2, 'legend and series carry the same number');
    const q = [...svg.matchAll(/<text x="([\d.]+)" y="\d+" fill="[^"]*">Q\d/g)].map(m => +m[1]);
    assert(q.length > 5 && q.every((x, i) => !i || x - q[i - 1] >= 24), 'quarter labels do not overlap');
    let prevented = 0; const over = id => p.fire('dragover', { target: { closest: s => (s === '.schr' ? { dataset: { id }, classList: { add() {} }, getBoundingClientRect: () => ({ top: 0, height: 26 }) } : null) }, clientY: 13, preventDefault() { prevented++; } });
    p.ev("schDrag = 'zz'"); over('a~1'); assert.equal(prevented, 0, 'a unit row takes no drop'); over('a'); assert.equal(prevented, 1);
  });
  await run('sprint findings: keyboard steps through a panel list save once; a field still being edited is saved as the window closes', async () => {
    const p = await loadPage({ loaded: sample() });
    const later = () => new Promise(r => setTimeout(r, 5)), node = () => p.state().systems[0].nodes.find(n => n.id === 'd2');
    p.ev("detail = { sys: 's1', id: 'd2' }; render()");
    const sel = { tagName: 'SELECT', value: 'On hold', dataset: { det: 'status', v: 'Not started' }, closest: () => null };
    p.fire('keydown', { key: 'ArrowDown', target: sel, preventDefault() {} }); p.fire('change', { target: sel }); await later();
    assert(!node().status, 'not saved at each step');
    p.fire('keydown', { key: 'Enter', target: sel, preventDefault() {} }); await later(); assert.equal(node().status, 'On hold');
    const field = { tagName: 'INPUT', value: 'Plan B', dataset: { det: 'name', v: 'Plan' }, closest: () => null };
    p.els['#detail'].contains = x => x === field; p.ctx.document.activeElement = field;
    const saves = p.host.saves.length;
    p.fire('window beforeunload', {});
    assert.equal(p.host.now.length, 1); assert(p.host.now[0].json.includes('Plan B')); assert.equal(p.host.saves.length, saves, 'one synchronous save, no other');
    p.ctx.document.activeElement = { tagName: 'BODY' };
  });
  await run('sprint findings: a risk card clicked as the page is redrawn still switches', async () => {
    const p = await loadPage({ loaded: sample() });
    p.ev("S.plan = { ...emptyPlan(), opps: [{ id: 'r', kind: 'risk', name: 'Flood', status: 'Open', decideSource: 'date', changes: [], actions: [] }] }; S.tab = 'sch'; commit()");
    const pane = { dataset: { pane: '0' }, querySelector: () => null }, card = { tagName: 'DIV', isConnected: false, dataset: { act: 'oppcard', id: 'r' }, closest: s => (s === '[data-pane]' ? pane : null) };
    p.els['#main'].querySelector = s => (s.includes('data-id="r"') ? { ...card, isConnected: true } : null);
    p.fire('click', { target: { closest: s => (s === '[data-act]' ? card : null), tagName: 'DIV' }, detail: 1 });
    await new Promise(r => setTimeout(r, 300));
    assert.deepEqual(p.ev('JSON.stringify(setsOf().a)'), '["r"]');
  });

  finish();
})();
