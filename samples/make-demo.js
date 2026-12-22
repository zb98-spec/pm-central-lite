// Demo project: one fictional system ("Riverside Pump Station Upgrade") that shows every tab, the Schedule tab included. All names, vendors and emails are made up.
// node samples/make-demo.js [YYYY-MM-DD]  -> samples/demo-project.json (Import JSON format). Dates are relative to the given day (default today).
// Same day in = same file out (seeded ids).
const fs = require('fs'), path = require('path');
const L = require('../logic.js'), { addDays, addWork, applySchedule, pendingOf, extrasOf, validate, exportText, DEFAULT_ORGS, msForecast } = L, { emptyPlan, planSchedule, approveOpp, approveBaseline, planPending, oppSet, tieProblem } = L;

const TODAY = process.argv[2] || L.localDay(), at = (days, hm = '15:30') => `${addDays(TODAY, days)}T${hm}:00.000Z`;
let seed = 20261219;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const uid = () => Array.from({ length: 7 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(rnd() * 36)]).join('');

// ---- Organizations and people ----
const orgs = DEFAULT_ORGS.map(name => ({ id: uid(), name })), org = n => orgs.find(o => o.name === n).id;
const P = {}, people = [];
const person = (key, name, o, title, boss) => { const p = { id: uid(), name, org: org(o), title, email: name.toLowerCase().replace(' ', '.') + '@example.com' }; if (boss) p.reportsTo = P[boss].id; P[key] = p; people.push(p); };
person('dana', 'Dana Whitfield', 'Project management', 'Project Manager');
person('marcus', 'Marcus Oyelaran', 'Project management', 'Project Controls Lead', 'dana');
person('priya', 'Priya Raman', 'Engineering', 'Engineering Manager', 'dana');
person('tomasz', 'Tomasz Kowal', 'Engineering', 'Lead Civil Engineer', 'priya');
person('elena', 'Elena Marsh', 'Engineering', 'Lead Electrical Engineer', 'priya');
person('jonah', 'Jonah Pike', 'Engineering', 'Mechanical Engineer', 'priya');
person('grace', 'Grace Liu', 'Procurement', 'Procurement Lead', 'dana');
person('ivy', 'Ivy Chen', 'Supply chain', 'Logistics Coordinator', 'grace');
person('ray', 'Ray Delgado', 'Construction', 'Construction Manager', 'dana');
person('hannah', 'Hannah Brooks', 'Commissioning', 'Commissioning Lead', 'ray');
person('sam', 'Sam Okafor', 'Operations', 'Operations Superintendent');
const id = k => P[k].id;

// ---- Milestones (targets set below, once the schedule is known) ----
const MS = {
  design: { id: uid(), name: 'Design complete (IFC)', description: 'Issued-for-construction drawings and specifications for civil, mechanical and electrical work.', goal: 'Contractor can mobilize with a complete, reviewed design package.' },
  equip: { id: uid(), name: 'Long-lead equipment on site', description: 'Pumps, MCC, valves and pipe delivered and inspected.', goal: 'No installation activity waits on a vendor.' },
  mech: { id: uid(), name: 'Mechanical completion', description: 'Structures, pumps, piping and electrical installed and ready for testing.', goal: 'Commissioning starts on a clean turnover with an agreed punch list.' },
  handover: { id: uid(), name: 'Handover to Operations', description: 'Station tested, operators trained, documents handed over.', goal: 'Operations runs the new station unaided; the bypass is removed.' },
};

// ---- WBS. w(name, parentKey, cam) / d(key, name, parentKey, dur, ms, roles [manager, preparer, reviewer, approver], note) ----
const nodes = [], K = {};
const w = (key, name, p = '', cam) => { const n = { id: uid(), p: p && K[p].id, t: 'w', name }; if (cam) n.cam = id(cam); K[key] = n; nodes.push(n); };
const d = (key, name, p, dur, ms, [m, pr, rv, ap], note) => {
  const n = { id: uid(), p: K[p].id, t: 'd', name, status: 'Not started', manager: id(m), preparer: id(pr), reviewer: id(rv), approver: id(ap) };
  if (dur) n.dur = String(dur); if (ms) n.ms = MS[ms].id; if (note) n.note = note;
  K[key] = n; nodes.push(n);
};
w('pm', 'Project Management', '', 'dana');
w('plan', 'Planning and Controls', 'pm');
d('pep', 'Project execution plan', 'plan', 10, '', ['dana', 'marcus', 'priya', 'dana']);
d('sched', 'Baseline schedule', 'plan', 8, '', ['dana', 'marcus', 'ray', 'dana']);
d('risk', 'Risk register', 'plan', 5, '', ['dana', 'marcus', 'priya', 'dana']);
d('progress', 'Monthly progress reports', 'plan', 0, '', ['dana', 'marcus', 'priya', 'dana'], 'Recurring: no duration, fixed dates span the project.');
w('permits', 'Permits and Approvals', 'pm');
d('env', 'Environmental permit application', 'permits', 15, '', ['dana', 'tomasz', 'priya', 'dana']);
d('bldg', 'Building permit', 'permits', 20, '', ['dana', 'tomasz', 'priya', 'dana']);
w('eng', 'Engineering', '', 'priya');
w('civ', 'Civil and Structural', 'eng');
w('site', 'Site Investigation', 'civ');
d('topo', 'Topographic survey', 'site', 5, 'design', ['priya', 'tomasz', 'jonah', 'priya']);
d('geo', 'Geotechnical report', 'site', 15, 'design', ['priya', 'tomasz', 'jonah', 'priya']);
w('struct', 'Structural Design', 'civ');
d('wetwell', 'Wet well structural design', 'struct', 20, 'design', ['priya', 'tomasz', 'jonah', 'priya']);
d('found', 'Pump house foundation drawings', 'struct', 12, 'design', ['priya', 'tomasz', 'jonah', 'priya']);
w('mecheng', 'Mechanical', 'eng');
d('pumpsel', 'Pump selection and datasheets', 'mecheng', 10, 'design', ['priya', 'jonah', 'tomasz', 'priya']);
d('piping', 'Piping and valve layout', 'mecheng', 15, 'design', ['priya', 'jonah', 'tomasz', 'priya']);
d('surge', 'Surge analysis', 'mecheng', 8, 'design', ['priya', 'jonah', 'tomasz', 'priya'], 'On hold: waiting on final pump curves from the vendor.');
w('elec', 'Electrical and Controls', 'eng');
w('power', 'Power', 'elec');
d('sld', 'Single-line diagram', 'power', 8, 'design', ['priya', 'elena', 'jonah', 'priya']);
d('mccspec', 'MCC specification', 'power', 10, 'design', ['priya', 'elena', 'jonah', 'priya']);
w('ctrl', 'Controls', 'elec');
w('scada', 'SCADA', 'ctrl');
d('narr', 'Control narrative', 'scada', 10, 'design', ['priya', 'elena', 'elena', 'priya'], 'Preparer and reviewer are the same person: flagged red on purpose.');
d('io', 'SCADA I/O list', 'scada', 6, 'design', ['priya', 'elena', 'jonah', 'priya']);
w('rev', 'Design Reviews', 'eng');
d('r60', '60% design review', 'rev', 3, 'design', ['priya', 'priya', 'ray', 'dana']);
d('r90', '90% design review', 'rev', 3, 'design', ['priya', 'priya', 'ray', 'dana']);
d('ifc', 'IFC drawing package', 'rev', 10, 'design', ['priya', 'tomasz', 'elena', 'dana']);
w('proc', 'Procurement', '', 'grace');
w('major', 'Major Equipment', 'proc');
d('rfq', 'Pump RFQ and award', 'major', 15, 'equip', ['grace', 'grace', 'jonah', 'dana']);
d('pumpfab', 'Pump fabrication and delivery', 'major', 60, 'equip', ['grace', 'ivy', 'jonah', 'grace']);
d('mccfab', 'MCC fabrication and delivery', 'major', 50, 'equip', ['grace', 'ivy', 'elena', 'grace']);
d('valves', 'Valves and actuators delivery', 'major', 35, 'equip', ['grace', 'ivy', 'jonah', 'grace']);
w('bulk', 'Bulk Materials', 'proc');
d('pipe', 'Pipe and fittings order', 'bulk', 20, 'equip', ['grace', 'ivy', 'jonah', 'grace']);
w('cons', 'Construction', '', 'ray');
w('works', 'Site Works', 'cons');
d('mob', 'Mobilization', 'works', 5, 'mech', ['ray', 'ray', 'marcus', 'dana']);
d('bypass', 'Bypass pumping setup', 'works', 5, 'mech', ['ray', 'ray', 'jonah', 'dana']);
d('excav', 'Wet well excavation and shoring', 'works', 15, 'mech', ['ray', 'ray', 'tomasz', 'dana']);
d('concrete', 'Concrete works', 'works', 25, 'mech', ['ray', 'ray', 'tomasz', 'dana']);
w('inst', 'Installation', 'cons');
w('instm', 'Mechanical Installation', 'inst');
d('pumpinst', 'Pump installation', 'instm', 10, 'mech', ['ray', 'ray', 'jonah', 'dana']);
d('pipeinst', 'Piping installation', 'instm', 20, 'mech', ['ray', 'ray', 'jonah', 'dana']);
w('inste', 'Electrical Installation', 'inst');
d('elecinst', 'Electrical installation', 'inste', 20, 'mech', ['ray', 'ray', 'elena', 'dana']);
d('panel', 'SCADA panel installation', 'inste', 8, 'mech', ['ray', 'ray', 'elena', 'dana']);
w('comm', 'Commissioning and Handover', '', 'hannah');
w('test', 'Testing', 'comm');
d('precomm', 'Pre-commissioning checks', 'test', 5, 'handover', ['hannah', 'hannah', 'ray', 'dana']);
d('perf', 'Pump performance test', 'test', 5, 'handover', ['hannah', 'hannah', 'jonah', 'dana']);
d('sit', 'SCADA integration test', 'test', 5, 'handover', ['hannah', 'hannah', 'elena', 'dana']);
w('hand', 'Handover', 'comm');
d('om', 'O&M manuals', 'hand', 10, 'handover', ['hannah', 'jonah', 'sam', 'dana']);
d('train', 'Operator training', 'hand', 5, 'handover', ['hannah', 'hannah', 'sam', 'dana']);
d('asbuilt', 'As-built drawings', 'hand', 10, 'handover', ['hannah', 'tomasz', 'priya', 'dana']);
d('cert', 'Handover certificate', 'hand', 2, 'handover', ['dana', 'hannah', 'sam', 'dana']);

// ---- Critical path: finish-to-start links ----
const chain = (...ks) => ks.slice(1).map((k, i) => [K[ks[i]].id, K[k].id]);
const links = [
  ...chain('pep', 'sched'), ...chain('pep', 'risk'),
  ...chain('topo', 'geo', 'wetwell', 'found', 'r60', 'r90', 'ifc', 'mob', 'bypass', 'excav', 'concrete', 'pumpinst', 'pipeinst', 'precomm', 'perf', 'cert'),
  ...chain('pumpsel', 'piping', 'surge', 'r60'), ...chain('sld', 'mccspec', 'r60'), ...chain('narr', 'io', 'r60'),
  ...chain('pumpsel', 'rfq', 'pumpfab', 'pumpinst'), ...chain('mccspec', 'mccfab', 'elecinst'),
  ...chain('piping', 'valves', 'pipeinst'), ...chain('piping', 'pipe', 'pipeinst'),
  ...chain('env', 'bldg', 'mob'), ...chain('concrete', 'elecinst', 'panel', 'precomm'),
  ...chain('precomm', 'sit', 'train', 'cert'), ...chain('pumpfab', 'om', 'train'),
  ...chain('pipeinst', 'asbuilt', 'cert'), ...chain('elecinst', 'asbuilt'),
];
const sys = { id: uid(), name: 'Riverside Pump Station Upgrade', nodes, baselines: [], changes: [], people, cp: { start: addWork(addDays(TODAY, -90), 0), links } };

// ---- Progress: what finished before today is Complete (a few late), what spans today is In progress ----
const slip = { geo: 4, pumpsel: 2, sld: 1 }, D = nodes.filter(n => n.t === 'd');
K.progress.plannedStart = sys.cp.start; K.progress.plannedFinish = addDays(TODAY, 150); K.progress.status = 'In progress'; K.progress.actualStart = sys.cp.start;
K.surge.status = 'On hold'; // waiting on the vendor: stays open (and overdue) while the rest moves on
for (;;) { // complete the earliest finished item, reschedule (its slip moves what follows), repeat
  applySchedule(sys);
  const n = D.filter(x => x.status === 'Not started' && x.dur && x.plannedFinish < TODAY).sort((a, b) => (a.plannedStart < b.plannedStart ? -1 : 1))[0];
  if (!n) break;
  const key = Object.keys(K).find(k => K[k] === n), fin = addWork(n.plannedFinish, slip[key] || 0);
  Object.assign(n, { status: 'Complete', actualStart: n.plannedStart, actualFinish: fin < TODAY ? fin : n.plannedFinish });
}
for (const n of D) if (n.status === 'Not started' && n.dur && n.plannedStart <= TODAY) Object.assign(n, { status: 'In progress', actualStart: n.plannedStart });
applySchedule(sys);

// ---- Contracts and interface handoffs (dates hang off the schedule) ----
const pf = k => K[k].plannedFinish, fin = k => L.finishOf(K[k]);
sys.contracts = [
  { id: uid(), number: 'RPS-C-101', name: 'Pump supply', vendor: 'Tarrow Pump Works (fictional)', pm: id('grace'), value: '1,240,000', start: fin('rfq'), end: addDays(pf('pumpfab'), 60), status: 'Active', freq: 'Monthly',
    lastReport: addDays(TODAY, -42), notes: 'Monthly report is overdue: chase the vendor.', wbs: [K.major.id],
    items: [
      { id: uid(), name: 'Certified pump curves', due: addDays(fin('rfq'), 15), links: [K.surge.id] },
      { id: uid(), name: 'Pumps delivered to site', due: addDays(pf('pumpfab'), 10), links: [K.pumpfab.id] }, // after the WBS finish: flagged
      { id: uid(), name: 'Vendor O&M manuals', due: addDays(pf('om'), -10), links: [K.om.id] },
    ] },
  { id: uid(), number: 'RPS-C-102', name: 'MCC and switchgear', vendor: 'Kestrel Switchgear Co. (fictional)', pm: id('elena'), value: '385,000', start: fin('mccspec'), end: addDays(pf('mccfab'), 30), status: 'Active', freq: 'Biweekly',
    lastReport: addDays(TODAY, -9), wbs: [K.power.id],
    items: [
      { id: uid(), name: 'MCC shop drawings', due: addDays(fin('mccspec'), 20), done: addDays(fin('mccspec'), 18), links: [K.mccfab.id] },
      { id: uid(), name: 'MCC delivered and tested', due: addDays(pf('mccfab'), -5), links: [K.mccfab.id] },
    ] },
  { id: uid(), number: 'RPS-C-201', name: 'General construction', vendor: 'Millbrook Civil Constructors (fictional)', pm: id('ray'), value: '4,870,000', start: addDays(TODAY, -20), end: addDays(pf('cert'), 20), status: 'Active', freq: 'Monthly',
    lastReport: addDays(TODAY, -6), wbs: [K.cons.id],
    items: [
      { id: uid(), name: 'Construction schedule submittal', due: addDays(TODAY, -5), done: addDays(TODAY, -7), links: [K.sched.id] },
      { id: uid(), name: 'Wet well concrete complete', due: pf('concrete'), links: [K.concrete.id] },
      { id: uid(), name: 'As-built drawings', due: addDays(pf('asbuilt'), -3), links: [K.asbuilt.id] },
    ] },
];
const ho = (name, fo, fp, to, tp, links, need, x = {}) => ({ id: uid(), name, fromOrg: org(fo), fromPerson: id(fp), toOrg: org(to), toPerson: id(tp), need, links: links.map(k => K[k].id), ...x });
sys.handoffs = [
  ho('Pump datasheets for the RFQ', 'Engineering', 'jonah', 'Procurement', 'grace', ['pumpsel'], addDays(fin('pumpsel'), 3), { status: 'Complete' }),
  ho('Draft control narrative for Operations review', 'Engineering', 'elena', 'Operations', 'sam', ['narr'], addDays(fin('narr'), 5), { keptOpen: '1' }),
  ho('IFC drawings to the contractor', 'Engineering', 'priya', 'Construction', 'ray', ['ifc'], addDays(pf('ifc'), -12)), // planned after need: late
  ho('Pumps on site for installation', 'Supply chain', 'ivy', 'Construction', 'ray', ['pumpfab'], addDays(pf('pumpfab'), 20)),
  ho('Mechanical completion turnover', 'Construction', 'ray', 'Commissioning', 'hannah', ['pumpinst', 'pipeinst', 'elecinst', 'panel'], addDays(pf('pipeinst'), 4)), // planned within 7 days before need: yellow
  ho('Trained operators and O&M manuals', 'Commissioning', 'hannah', 'Operations', 'sam', ['train', 'om'], addDays(pf('train'), 15)),
];

// ---- Baseline 1, approved earlier; then a few edits after it so Baseline control shows pending changes ----
const BASE_AT = at(-47, '16:00');
sys.baselines.push({ rev: 1, date: BASE_AT, note: 'Initial baseline: design and procurement plan approved.', nodes: JSON.parse(JSON.stringify(nodes)), changes: [], ...extrasOf(sys) });
K.excav.dur = '18'; K.excav.note = 'Duration up from 15 to 18 days: the geotechnical report found a high water table.';
K.bypass.name = 'Temporary bypass pumping';
K.piping.reviewer = id('elena');
d('arc', 'Arc flash study', 'power', 8, 'design', ['priya', 'elena', 'jonah', 'priya']);
links.push(...chain('ifc', 'arc', 'elecinst'));
sys.contracts[1].value = '402,500'; sys.contracts[1].notes = 'Change order 1: added a spare feeder section.';
applySchedule(sys);
sys.changes = pendingOf(sys, at(-3, '14:10'));

// ---- Milestone targets: two forecast late, two with time to spare ----
const S = { milestones: Object.values(MS), orgs, systems: [sys] };
const tgt = { design: -9, equip: 12, mech: -16, handover: 25 };
for (const [k, m] of Object.entries(MS)) m.target = addDays(msForecast(S, m).forecast, tgt[k]);

// ---- Level 1 and 2 schedule (Schedule tab). Rows at depth 1 and 2 are Level 1, deeper rows Level 2; milestones are Level 1. ----
const acts = [], ties = [], A = {}, T = {};
const act = (key, name, parent, x = {}) => { const a = { id: uid(), p: parent ? A[parent].id : '', name, kind: 'bar', systemId: sys.id, ...x }; A[key] = a; acts.push(a); return a; };
const group = (key, name, parent, wbs) => act(key, name, parent, wbs ? { nodeId: K[wbs].id } : {});
const bar = (key, name, parent, dur, wbs) => act(key, name, parent, { dur: String(dur), ...(wbs ? { nodeId: K[wbs].id } : {}) });
const mile = (key, name, parent, ms, x = {}) => act(key, name, parent, { kind: 'ms', level: 1, ...(ms ? { milestoneId: MS[ms].id } : {}), ...x });
const tie = (from, to, type = 'FS', lag = 0) => { const t = { id: uid(), from: A[from].id, to: A[to].id, type, lag }; T[from + '>' + to] = t; ties.push(t); };

group('station', 'Riverside Pump Station Upgrade');
mile('kick', 'Design kickoff', 'station', '', { start: sys.cp.start });
group('eng', 'Engineering', 'station', 'eng');
bar('civ', 'Civil and structural design', 'eng', 65, 'civ');
bar('mech', 'Mechanical design', 'eng', 35, 'mecheng');
bar('elec', 'Electrical and controls design', 'eng', 30, 'elec');
bar('rev', 'Design reviews and IFC package', 'eng', 16, 'rev');
mile('ifc', 'IFC drawings issued', 'station', 'design');
group('proc', 'Procurement', 'station', 'proc');
bar('pumpfab', 'Pump fabrication and delivery', 'proc', 60, 'pumpfab');
bar('mccfab', 'MCC fabrication and delivery', 'proc', 50, 'mccfab');
bar('valves', 'Valves, pipe and fittings', 'proc', 35, 'bulk');
mile('equip', 'Long-lead equipment on site', 'station', 'equip');
group('cons', 'Construction', 'station', 'cons');
bar('mob', 'Mobilization and bypass pumping', 'cons', 10, 'works');
bar('excav', 'Wet well excavation and shoring', 'cons', 15, 'excav');
bar('concrete', 'Concrete works', 'cons', 25, 'concrete');
bar('mechinst', 'Mechanical installation', 'cons', 26, 'instm');
bar('elecinst', 'Electrical installation and SCADA panel', 'cons', 25, 'inste');
mile('mc', 'Mechanical completion', 'station', 'mech');
group('comm', 'Commissioning and handover', 'station', 'comm');
bar('precomm', 'Pre-commissioning checks', 'comm', 5, 'precomm');
bar('testing', 'Performance and integration testing', 'comm', 8, 'test');
bar('train', 'Operator training and O&M manuals', 'comm', 10, 'hand');
mile('turnover', 'Handover to Operations', 'station', 'handover');

tie('kick', 'civ'); tie('kick', 'mech'); tie('kick', 'elec', 'FS', 5);
tie('civ', 'rev', 'FF', 8); tie('mech', 'rev', 'FF', 8); tie('elec', 'rev', 'FF', 8);
tie('rev', 'ifc');
tie('mech', 'pumpfab', 'SS', 15); tie('elec', 'mccfab', 'SS', 20); tie('mech', 'valves');
tie('pumpfab', 'equip'); tie('mccfab', 'equip'); tie('valves', 'equip');
tie('ifc', 'mob'); tie('mob', 'excav'); tie('excav', 'concrete');
tie('concrete', 'mechinst'); tie('pumpfab', 'mechinst'); tie('valves', 'mechinst');
tie('concrete', 'elecinst', 'FS', -5); tie('mccfab', 'elecinst');
tie('mechinst', 'mc'); tie('elecinst', 'mc');
tie('mc', 'precomm'); tie('precomm', 'testing'); tie('testing', 'train', 'SS', 3); tie('train', 'turnover'); tie('testing', 'turnover');

// Holidays inside the project's years
const nth = (y, m, dow, n) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return addDays(`${y}-${String(m).padStart(2, '0')}-01`, ((dow - first + 7) % 7) + 7 * (n - 1)); };
const lastMon = (y, m) => { const n5 = nth(y, m, 1, 5); return n5.slice(5, 7) === String(m).padStart(2, '0') ? n5 : nth(y, m, 1, 4); };
const y0 = +sys.cp.start.slice(0, 4), holidays = [y0, y0 + 1].flatMap(y => [
  { date: `${y}-01-01`, name: "New Year's Day" }, { date: lastMon(y, 5), name: 'Memorial Day' }, { date: `${y}-07-04`, name: 'Independence Day' },
  { date: nth(y, 9, 1, 1), name: 'Labor Day' }, { date: nth(y, 11, 4, 4), name: 'Thanksgiving' }, { date: `${y}-12-25`, name: 'Christmas Day' },
]).filter(h => h.date >= sys.cp.start);

// Opportunity cards. Two are decided before schedule baseline 1 (they then sit in History); the rest are open or decided after it.
const risk = (desc, likelihoodPct, impact, costLow, costHigh, mitigation, owner) => ({ id: uid(), desc, likelihoodPct, impact, costLow, costHigh, mitigation, owner });
const card = (name, x) => ({ id: uid(), name, status: 'Idea', decideSource: 'date', risks: [], changes: [], ...x });
let plan = { ...emptyPlan(), holidays, acts, ties };
const early = card('Order pumps on preliminary datasheets', { desc: 'Release the pump order before the mechanical design closes out.', status: 'Under review', owner: 'Grace Liu', cost: 18000, costNote: 'Vendor change allowance', scope: 'Procurement starts 5 working days sooner',
  decideBy: addDays(TODAY, -50), risks: [risk('Pump curves change after the order', 25, 'Medium', 10000, 40000, 'Hold the impeller trim until curves are certified', 'Jonah Pike')],
  changes: [{ op: 'tieEdit', tie: T['mech>pumpfab'].id, type: 'SS', lag: 10 }] });
const precast = card('Precast wet well sections', { desc: 'Replace the cast-in-place wet well with precast rings.', status: 'Rejected', owner: 'Tomasz Kowal', cost: 210000, scope: 'Redesign of the wet well', decideBy: addDays(TODAY, -55),
  decidedOn: addDays(TODAY, -52), decidedBy: 'Dana Whitfield', risks: [risk('Crane access is too tight for the rings', 75, 'High', 30000, 90000, 'Lift study before design', 'Ray Delgado')],
  changes: [{ op: 'dur', act: A.concrete.id, dur: '15' }] });
plan.opps = [early, precast];
plan = approveOpp(plan, early.id).plan;
Object.assign(plan.opps.find(o => o.id === early.id), { decidedOn: addDays(TODAY, -50), decidedBy: 'Dana Whitfield' });
plan = approveBaseline(plan, 'Schedule baseline 1: early pump order accepted, precast wet well declined.', BASE_AT, BASE_AT.slice(0, 10));

const fatId = uid();
const night = card('Second shift on concrete works', { desc: 'Run a second shift through the wet well and pump house pours.', status: 'Under review', owner: 'Ray Delgado', cost: 85000, costNote: 'Premium time and lighting', scope: 'No scope change',
  decideSource: 'act', decideRef: A.concrete.id, leadDays: 15, risks: [risk('Noise complaints stop night work', 45, 'Medium', 15000, 35000, 'Agree hours with the neighbors first', 'Ray Delgado'), risk('Cold-weather curing adds cost', 15, 'Low', 5000, 12000, 'Heated blankets', 'Tomasz Kowal')],
  changes: [{ op: 'dur', act: A.concrete.id, dur: '18' }] });
const overlap = card('Start mechanical installation during concrete curing', { desc: 'Set the pumps in the pump house while the last pours cure.', owner: 'Jonah Pike', cost: 12000, scope: 'Temporary protection for set equipment', status: 'Under review',
  decideBy: addDays(TODAY, 20), risks: [risk('Rework from damage to set equipment', 20, 'High', 20000, 75000, 'Barriers and a daily walkdown', 'Jonah Pike')],
  changes: [{ op: 'tieEdit', tie: T['concrete>mechinst'].id, type: 'FS', lag: -8 }] });
const skid = card('Skid-mounted pump assembly', { desc: 'The vendor delivers pumps, valves and headers assembled and factory tested.', owner: 'Grace Liu', cost: 140000, costNote: 'Vendor budget quote', scope: 'Adds a factory test; shortens field piping',
  decideSource: 'file', decideRef: { uid: 'A1040', name: 'Pump vendor purchase order release', file: 'pump-vendor.xer' }, decideBy: addDays(TODAY, 30),
  risks: [risk('Skid does not fit the access hatch', 10, 'High', 25000, 60000, 'Confirm dimensions against the IFC set', 'Priya Raman')],
  changes: [{ op: 'actAdd', act: { id: fatId, p: A.proc.id, name: 'Skid factory acceptance test', kind: 'bar', dur: '5', systemId: sys.id }, ties: [{ id: uid(), from: A.pumpfab.id, to: fatId, type: 'FS', lag: 0 }, { id: uid(), from: fatId, to: A.mechinst.id, type: 'FS', lag: 0 }] },
    { op: 'dur', act: A.mechinst.id, dur: '20' }] });
const crew = card('Second commissioning crew', { desc: 'Test pumps and controls in parallel instead of one after the other.', status: 'Under review', owner: 'Hannah Brooks', cost: 32000, scope: 'No scope change', decideBy: addDays(TODAY, -4),
  risks: [risk('Operators cannot cover both crews', 30, 'Medium', 0, 15000, 'Book Operations support now', 'Sam Okafor')], changes: [{ op: 'dur', act: A.testing.id, dur: '5' }] });
const bypass = card('Vendor-designed bypass pumping', { desc: 'Cost and risk note only: a rental vendor designs and runs the temporary bypass.', owner: 'Ray Delgado', cost: -15000, costNote: 'Saving against self-performed bypass', scope: 'Bypass design moves to the vendor',
  decideBy: addDays(TODAY, -10), risks: [risk('Vendor response time during a storm', 72, 'High', 10000, 50000, 'Standby pump written into the rental', 'Ray Delgado')] });
plan.opps.push(night, overlap, skid, crew, bypass);
// Risk cards: same store as the opportunities, kind 'risk'
const rcard = (name, x) => ({ ...card(name, x), kind: 'risk', status: x.status || 'Open', });
const action = (desc, owner, due, cost, done) => ({ id: uid(), desc, owner, due: addDays(TODAY, due), ...(cost ? { cost } : {}), ...(done ? { done: true } : {}) });
const water = rcard('High water table floods the excavation', { desc: 'Dewatering cannot keep up and the excavation stalls.', status: 'Mitigating', owner: 'Ray Delgado', likelihoodPct: 55, costLow: 40000, costHigh: 120000, scope: 'Added dewatering wells',
  decideSource: 'act', decideRef: A.excav.id, leadDays: 5, changes: [{ op: 'dur', act: A.excav.id, dur: '30' }],
  actions: [action('Pump test before mobilization', 'Tomasz Kowal', -6, 8000, true), action('Price a standby well point system', 'Ray Delgado', 8, 3000)] });
const lateMcc = rcard('MCC delivery slips', { desc: 'The switchgear vendor is running behind on breakers.', owner: 'Grace Liu', likelihoodPct: 35, costLow: 15000, costHigh: 45000, scope: 'Temporary power for testing',
  decideBy: addDays(TODAY, 25), changes: [{ op: 'dur', act: A.mccfab.id, dur: '120' }],
  actions: [action('Visit the vendor factory', 'Elena Marsh', -2, 2500), action('Order long-lead breakers directly', 'Grace Liu', 15, 22000)] });
const permit = rcard('Building permit comments delay mobilization', { desc: 'The county asks for a second review round.', owner: 'Dana Whitfield', likelihoodPct: 15, costLow: 0, costHigh: 20000,
  status: 'Mitigated', decidedOn: addDays(TODAY, -5), decidedBy: 'Dana Whitfield', decideBy: addDays(TODAY, -5), changes: [],
  actions: [action('Pre-submittal meeting with the county', 'Tomasz Kowal', -20, 0, true)] });
water.residual = { likelihoodPct: 25, costLow: 10000, costHigh: 40000, schedule: 'changes', changes: [{ op: 'dur', act: A.excav.id, dur: '22' }] };
lateMcc.residual = { likelihoodPct: 10, costLow: 5000, costHigh: 15000, schedule: 'changes', changes: [{ op: 'dur', act: A.mccfab.id, dur: '70' }] };
for (const r of [water, lateMcc, permit]) delete r.risks;
plan.opps.push(water, lateMcc, permit);
plan = approveOpp(plan, crew.id).plan;
Object.assign(plan.opps.find(o => o.id === crew.id), { decidedOn: addDays(TODAY, -3), decidedBy: 'Dana Whitfield' });
plan.acts.find(a => a.id === A.excav.id).dur = '18'; // same slip as the deliverable: shows as a pending schedule change
plan.sets = { a: [night.id, overlap.id], b: [skid.id, water.id] };
plan.changes = planPending(plan, at(-3, '14:10'));

// ---- Last updated: Complete items near their finish; open items spread so the Overview shows red, yellow and recent ----
const AGES = [1, 2, 4, 9, 16, 21, 26, 33, 45, 60];
sys.nodes.filter(n => n.t === 'd').forEach((n, i) => { n.updated = n.status === 'Complete' && n.actualFinish ? `${n.actualFinish}T17:00:00.000Z` : n.status === 'In progress' ? at(i % 2 ? -2 : -16) : at(-AGES[i % AGES.length], `${String(9 + (i % 8)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`); });

S.plan = plan;
for (const t of ties) { const why = tieProblem({ acts, ties: ties.filter(x => x !== t) }, t.from, t.to, t.type); if (why) throw new Error(why); }
const bad = validate(S);
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
// Import keeps orgs (importProject: if (J.orgs) S.orgs = J.orgs); exportText leaves them out, so they are added here.
const out = { ...JSON.parse(exportText(S, at(0, '12:00'))), orgs };
fs.writeFileSync(path.join(__dirname, 'demo-project.json'), JSON.stringify(out, null, 1) + '\n');
const c = L.countsOf(S), st = {}; for (const n of sys.nodes) if (n.t === 'd') st[n.status] = (st[n.status] || 0) + 1;
console.log(`demo-project.json: ${c.elements} WBS elements, ${c.deliverables} deliverables ${JSON.stringify(st)}, ${people.length} people, ${sys.contracts.length} contracts, ${sys.handoffs.length} handoffs, ${links.length} links, ${sys.changes.length} pending changes`);
for (const m of S.milestones) { const f = msForecast(S, m); console.log(`  ${m.name}: target ${m.target}, forecast ${f.forecast}${f.late ? ' LATE' : ''}`); }
const sc = planSchedule(plan), name = id => plan.acts.find(a => a.id === id).name;
console.log(`  schedule: ${plan.acts.length} rows, ${plan.ties.length} ties, ${plan.holidays.length} holidays, ${plan.opps.length} cards, ${plan.baselines.length} baseline, ${plan.changes.length} pending changes, ${sc.start} to ${sc.finish}`);
for (const [id, i] of Object.entries(sc.issues)) console.log(`    ${name(id)}: ${i.msg}`);
for (const k of ['a', 'b']) { const r = oppSet(plan, plan.sets[k], sc); console.log(`    Set ${k.toUpperCase()}: ${r.gain.finish} working days gained${r.problems.length ? ' PROBLEMS ' + r.problems.join('; ') : ''}`); }
for (const a of plan.acts) if (a.kind === 'ms') console.log(`    ${a.name}: ${sc.dates[a.id]?.start}`);
