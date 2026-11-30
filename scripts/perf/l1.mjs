import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';
import assert from 'node:assert/strict';

// The fork ships a bundle without installed devDependencies. Resolve the existing
// fixture packages read-only so a benchmark cannot change the desktop profile.
process.env.NODE_ENV = 'production';
const repo = process.cwd();
const peers = path.dirname(repo);
const require = createRequire(path.join(repo, 'package.json'));
function dependency(name, owner, folder) {
  try { return require.resolve(name + '/package.json'); }
  catch {
    return path.join(peers, owner, 'node_modules/.pnpm', folder, 'node_modules', name, 'package.json');
  }
}
const jsdomPkg = dependency('jsdom', 'dsh-cloud-workspaces', 'jsdom@25.0.0');
const reactPkg = dependency('react', 'dsh-image-gen', 'react@18.3.1');
const domPkg = dependency('react-dom', 'dsh-image-gen', 'react-dom@18.3.1_react@18.3.1');
const { JSDOM } = require(path.dirname(jsdomPkg));
const fixture = new JSDOM('<main></main><aside><div class="sectionHeader"><div class="searchSlot"><button aria-expanded="false"></button></div><div class="headerActions"></div></div><div class="listArea" data-sidebar-list-area></div></aside>', { pretendToBeVisual: true });
const { window } = fixture;
const { document, MutationObserver } = window;
Object.assign(globalThis, { window, document, MutationObserver });
const React = require(path.dirname(reactPkg));
const DOM = require(path.dirname(domPkg));
const renderer = createRequire(domPkg)('react-dom/client');
const jsx = createRequire(reactPkg)('react/jsx-runtime');
const icon = () => React.createElement('svg');
const primitives = {
  Tooltip: ({ children }) => children, StateDot: () => React.createElement('span'),
  IconFolderOpenOutlineRegular: icon, IconPinFillRegular: icon,
  IconPinOutlineRegular: icon, IconArchiveOutlineRegular: icon,
};
const modules = { react: React, 'react-dom': DOM, 'react/jsx-runtime': jsx,
  '@deepseek-ai/dsh-client-ui-primitives': primitives };
const counts = { group: 0, bell: 0, rows: 0, sync: 0 };
const original = fs.readFileSync(process.env.BELL_FIXTURE_BUNDLE || path.join(repo, 'lib/client.js'), 'utf8');
let source = original;
for (const [anchor, counter] of [
  ['function buildActivityGroups(inputs, now, limit = ACTIVITY_ROW_LIMIT) {','group'],
  ['const anchors = useSidebarAnchors();','bell'],
  ['const status = statusText(row, t);','rows'],
  ['const sync = () => {','sync'],
]) {
  assert.equal(source.split(anchor).length, 2, anchor);
  source = source.replace(anchor, anchor + ' counts.' + counter + '++;');
}
function loadBundle(code) {
  let model;
  window.__ModuleLoader__ = { load({ factory }) {
    model = factory(name => { assert.ok(modules[name], name); return modules[name]; });
  }};
  vm.runInNewContext(code.replace('return module.exports;', 'return {ActivityBell,buildActivityGroups,nextPending};'),
    { window, document, MutationObserver, requestAnimationFrame:window.requestAnimationFrame, cancelAnimationFrame:window.cancelAnimationFrame, counts, Date:TestDate, console }, { filename: 'lib/client.js' });
  return model;
}
let epoch = new Date(2026,10,29,12).getTime();
const NativeDate = Date;
class TestDate extends NativeDate {
  static now(){ return epoch; }
}
let minuteTick;
const interval = window.setInterval.bind(window);
window.setInterval = (fn,ms,...args) => {
  if(ms===60000) minuteTick=fn;
  return interval(fn,ms,...args);
};
const baseline = loadBundle(original);
const instrumented = loadBundle(source);
const originalVersion = process.argv.includes('--original');
function checkUnread(nextPending) {
  const cases = [
    ['foreground completion', false, [true,true], [false,true], false],
    ['background completion', false, [true,false], [false,false], true],
    ['opened at completion', false, [true,false], [false,true], false],
    ['open unread', true, [false,false], [false,true], false],
    ['restart', true, [false,false], [true,false], false],
    ['clear stale foreground mark', true, [true,true], [false,true], false],
    ['removed session', true, [false,false], null, false],
  ];
  const facts = state => new Map(state ? [['a',{running:state[0],mainView:state[1]}]] : []);
  for (const [label, pending, before, after, expected] of cases) {
    const actual = nextPending(new Set(pending ? ['a'] : []), facts(before), facts(after));
    assert.equal(actual.has('a'), expected, label);
  }
  return cases.length;
}
const unreadPassed = checkUnread(baseline.nextPending);
function store(initial) {
  let value = initial;
  const listeners = new Set();
  return { getSnapshot: () => value, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    publish(next) { value = next; for (const fn of listeners) fn(); } };
}
const now = new Date(2026, 10, 29, 12).getTime();
const ids = Array.from({length:26}, (_, i) => 'fixture-' + i);
const list = { ids, byId: Object.fromEntries(ids.map((id, i) => [id, { id, displayTitle:id,
  updatedAt:now - (i % 12) * 86400000, cwd:'/fixture', running:false }])) };
const workspaces = { items:[], archivedSessionIds:[], pinnedSessionIds:[] };
const statuses = store(new Map());
const props = { wide:true, t:key=>key, sessions:store(list), statuses, workspaces:store(workspaces) };
let selected = ids[0];
function selectSession(id) {
  const prev = props.sessions.getSnapshot();
  const byId = {...prev.byId};
  for(const key of [selected,id]) byId[key]={...byId[key],retainedBy:{mainView:Number(key===id)}};
  selected=id;
  props.sessions.publish({...prev,byId});
}
selectSession(selected);
props.openSession=selectSession;
const reset=()=>Object.keys(counts).forEach(k=>counts[k]=0);
const inputs = { sessions:list, statuses:statuses.getSnapshot(), workspaces };
function batch() {
  const start = performance.now();
  for (let i=0; i<300; i++) baseline.buildActivityGroups(inputs, now);
  return (performance.now()-start)*1000/300;
}
for (let i=0; i<40; i++) batch();
const times = Array.from({length:101},batch).sort((a,b)=>a-b);
const pause = () => new Promise(resolve=>setTimeout(resolve,60));
const root = renderer.createRoot(document.querySelector('main'));
const domCount = () => document.querySelectorAll('[data-activity-bell-host], [data-activity-bell-host] *').length;
try {
  root.render(React.createElement(instrumented.ActivityBell,props));
  await pause();
  const closedNodes=domCount();
  Object.keys(counts).forEach(key=>counts[key]=0);
  document.querySelector('.ab-bell').click();
  await pause();
  assert.equal(document.querySelectorAll('.ab-row').length,ids.length);
  const openSync=counts.sync;
  const openNodes=domCount();
  if(process.env.BELL_LAYOUT_HTML){
    const css=original.match(/var CSS = `([\s\S]*?)`;/)[1];
    fs.writeFileSync(process.env.BELL_LAYOUT_HTML,'<!doctype html><meta charset="utf-8"><style>.listArea{height:400px;width:280px;overflow:auto}'+css+'</style>'+document.body.innerHTML);
  }
  Object.keys(counts).forEach(key=>counts[key]=0);
  statuses.publish(new Map([[ids[0], {running:true}]]));
  await pause();
  assert.equal(document.querySelectorAll('.ab-row .ab-sr-only').length,1);
  const statusUpdate={...counts};
  reset();epoch+=61000;minuteTick();await pause();const minute={...counts};
  reset();document.querySelector('.ab-row[title="fixture-1"]').click();
  await pause();const frozen={...counts};
  assert.equal(document.querySelector('.ab-row-current').title,'fixture-0');
  await new Promise(resolve=>setTimeout(resolve,200));const thaw={...counts};
  assert.equal(document.querySelector('.ab-row-current').title,'fixture-1');
  reset();document.querySelector('main').appendChild(document.createElement('i'));
  await pause();const unrelated={...counts};
  reset();
  const insertedRow=document.createElement("div");
  document.querySelector("[data-sidebar-list-area]").append(insertedRow);
  await pause();
  const insideList={...counts};
  assert.equal(insideList.sync, 1, "listArea insertion must trigger anchor synchronization");
  insertedRow.remove();
  await pause();
  document.querySelector('.ab-bell').click();await pause();
  const beforeCycles=domCount();
  const closedCounts=[];
  for(let i=0;i<20;i++){
    document.querySelector('.ab-bell').click();await pause();
    document.querySelector('.ab-bell').click();await pause();
    closedCounts.push(domCount());
  }
  assert.ok(closedCounts.every(n=>n===beforeCycles));
  reset();statuses.publish(new Map());await pause();const closedStatus={...counts};
  const structural = { closedGroups:closedStatus.group, outsideSync:unrelated.sync,
    insideSync:insideList.sync, minuteGroups:minute.group, openSync, openNodes };
  assert.deepEqual(structural, { closedGroups:originalVersion ? 2 : 0, outsideSync:originalVersion ? 1 : 0,
    insideSync:1, minuteGroups:originalVersion ? 1 : 0, openSync:1, openNodes:originalVersion ? 370 : 369 });
  assert.equal(document.querySelector('.ab-bell').getAttribute('aria-pressed'),'false');
  const closedBadge = document.querySelector('.ab-bell .ab-badge')?.textContent;
  assert.equal(closedBadge,'1','background completion must light the closed bell');
  const header=document.querySelector('.sectionHeader');
  const nextHeader=header.cloneNode(true);
  nextHeader.querySelector('.ab-bell-host').remove();
  header.replaceWith(nextHeader);
  // Recovery requires a subsequent body mutation in the baseline observer.
  await pause();document.body.appendChild(document.createElement('i'));await pause();
  assert.equal(document.querySelectorAll('.sectionHeader .ab-bell').length,1);
  document.querySelector('.ab-bell').click();await pause();
  epoch+=86400000;minuteTick();await pause();
  assert.equal(document.querySelector('.ab-group-label').textContent,'day.yesterday');
  console.log(JSON.stringify({structural,unreadPassed,closedBadge,minute,frozen,thaw,unrelated,insideList,beforeCycles,closedCounts,closedStatus,fixture:{jsdom:require(jsdomPkg).version,react:React.version,rows:26,groups:12},
    groupMicroseconds:{p50:times[50],p95:times[95],batches:times.length,callsPerBatch:300},
    statusUpdate, openSync,closedNodes,openNodes },null,2));
} finally { root.unmount(); window.close(); }
