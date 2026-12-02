import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { buildActivityGroups, countUnread } from '../../lib/activity-model.js';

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
const fixture = new JSDOM('<main></main><aside><div class="sectionHeader"><div class="searchSlot"><button aria-expanded="false"></button></div><div class="headerActions"></div></div><div class="listArea" data-sidebar-list-area></div></aside>', { pretendToBeVisual: true, url: 'https://activity-bell.test/', storageQuota: 128 });
const { window } = fixture;
const { document, MutationObserver } = window;
Object.assign(globalThis, { window, document, MutationObserver });
const React = require(path.dirname(reactPkg));
const DOM = require(path.dirname(domPkg));
const renderer = createRequire(domPkg)('react-dom/client');
const jsx = createRequire(reactPkg)('react/jsx-runtime');
const icon = () => React.createElement('svg');
let toastDone = null;
const primitives = {
  Tooltip: ({ children }) => children, StateDot: () => React.createElement('span'),
  IconFolderOpenOutlineRegular: icon, IconPinFillRegular: icon,
  IconPinOutlineRegular: icon, IconArchiveOutlineRegular: icon,
  IconArchiveOffOutlineRegular: icon, IconWarningOutlineRegular: icon,
  Toast: ({ text, onDone }) => {
    toastDone = onDone;
    return React.createElement('div', { className: 'ab-fixture-toast', role: 'alert' }, text);
  },
};
const modules = { react: React, 'react-dom': DOM, 'react/jsx-runtime': jsx,
  '@deepseek-ai/dsh-client-ui-primitives': primitives };
const counts = { group: 0, bell: 0, rows: 0, sync: 0 };
const original = fs.readFileSync(process.env.BELL_FIXTURE_BUNDLE || path.join(repo, 'lib/client.js'), 'utf8');
let source = original;
const originalVersion = process.argv.includes('--original');
const groupAnchor = originalVersion
  ? 'function buildActivityGroups(inputs, now, limit = ACTIVITY_ROW_LIMIT) {'
  : 'function buildActivityGroups(inputs, now, mode = "default", limit = ACTIVITY_ROW_LIMIT) {';
for (const [anchor, counter] of [
  [groupAnchor,'group'],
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
const unarchiveCalls = [];
props.unarchiveSession = async (id) => {
  unarchiveCalls.push(id);
  if (unarchiveCalls.length === 1) throw new Error('Rejected by fixture');
  const snapshot = props.workspaces.getSnapshot();
  props.workspaces.publish({ ...snapshot, archivedSessionIds: snapshot.archivedSessionIds.filter(value => value !== id) });
};
const reset=()=>Object.keys(counts).forEach(k=>counts[k]=0);
const inputs = { sessions:list, statuses:statuses.getSnapshot(), workspaces };
function batch() {
  const start = performance.now();
  for (let i=0; i<300; i++) baseline.buildActivityGroups(inputs, now);
  return (performance.now()-start)*1000/300;
}
for (let i=0; i<40; i++) batch();
const times = Array.from({length:101},batch).sort((a,b)=>a-b);
const orders = {
  default: ['active-new', 'active-old'],
  show: ['archived-new', 'active-new', 'archived-old', 'active-old'],
  only: ['archived-new', 'archived-old'],
};
const modes = Object.keys(orders);
const OFFICIAL_KEY = 'dsh.workspace.view.v5';
const archiveIds = ['active-old', 'archived-new', 'archived-old', 'active-new'];
const archiveInputs = {
  sessions: { ids: archiveIds, byId: Object.fromEntries(orders.show.map((id, i) => [id, {
    id, displayTitle: id, updatedAt: now - i * 1000, cwd: '/fixture', running: false,
  }])) },
  statuses: new Map(['active-new', 'archived-new'].map(id => [id, { completionUnread: true }])),
  workspaces: { items: [], archivedSessionIds: orders.only, pinnedSessionIds: ['archived-old'] },
};
const rowsOf = groups => Array.from(groups, group => Array.from(group.rows)).flat();
function checkArchiveModel(build) {
  for (const mode of modes) {
    const rows = rowsOf(build(archiveInputs, now, mode));
    assert.deepEqual(rows.map(row => row.id), orders[mode]);
    assert.deepEqual(rows.map(row => row.archived), orders[mode].map(id => orders.only.includes(id)));
    assert.deepEqual(rows.filter(row => row.pinned).map(row => row.id), mode === 'default' ? [] : ['archived-old']);
    assert.deepEqual(rowsOf(build(archiveInputs, now, mode, 2)).map(row => row.id), orders[mode].slice(0, 2));
    assert.deepEqual(rowsOf(build(archiveInputs, now, mode, 1)).map(row => row.id), orders[mode].slice(0, 1));
  }
}
function checkFilterBeforeCap(build) {
  const many = Array.from({ length: 205 }, (_, i) => 'many-' + i);
  const oldest = many[many.length - 1];
  const inputs = {
    sessions: { ids: many, byId: Object.fromEntries(many.map((id, i) => [id, {
      id, displayTitle: id, updatedAt: now - i * 1000, cwd: '/fixture', running: false,
    }])) },
    statuses: new Map(),
    workspaces: { items: [], archivedSessionIds: [oldest] },
  };
  assert.equal(rowsOf(build(inputs, now, 'default')).length, 200, 'the default view stops at the render cap');
  assert.deepEqual(rowsOf(build(inputs, now, 'only')).map(row => row.id), [oldest], 'filtering runs before the cap');
}
function measureArchiveModes() {
  const ids = Array.from({ length: 1000 }, (_, i) => 'benchmark-' + i);
  const inputs = {
    sessions: { ids, byId: Object.fromEntries(ids.map((id, i) => [id, {
      id, displayTitle: id, updatedAt: now - ((i * 73) % ids.length) * 3600000, cwd: '/fixture', running: false,
    }])) },
    statuses: new Map(),
    workspaces: { items: [], archivedSessionIds: ids.filter((_, i) => i % 2 === 0) },
  };
  const batches = 31;
  const callsPerBatch = 20;
  const samples = modes.map(() => []);
  for (let batch = -10; batch < batches; batch++) {
    for (const [i, mode] of modes.entries()) {
      const start = performance.now();
      for (let call = 0; call < callsPerBatch; call++) baseline.buildActivityGroups(inputs, now, mode);
      if (batch >= 0) samples[i].push((performance.now() - start) * 1000 / callsPerBatch);
    }
  }
  return { sessions: ids.length, archived: inputs.workspaces.archivedSessionIds.length, batches, callsPerBatch,
    p50: Object.fromEntries(modes.map((mode, i) => [mode, samples[i].sort((a, b) => a - b)[Math.floor(batches / 2)]])) };
}
let archiveGroupMicroseconds;
if (!originalVersion) {
  checkArchiveModel(buildActivityGroups);
  checkArchiveModel(baseline.buildActivityGroups);
  checkFilterBeforeCap(buildActivityGroups);
  assert.equal(countUnread(archiveInputs), 1, 'archived completions never contribute to the global badge');
  archiveGroupMicroseconds = measureArchiveModes();
  window.localStorage.removeItem(OFFICIAL_KEY);
}
const pause = () => new Promise(resolve=>setTimeout(resolve,60));
const root = renderer.createRoot(document.querySelector('main'));
const domCount = () => document.querySelectorAll('[data-activity-bell-host], [data-activity-bell-host] *').length;
async function checkArchivePanel() {
  const query = selector => document.querySelector(selector);
  const bell = () => query('.ab-bell');
  const isOpen = () => bell().getAttribute('aria-pressed') === 'true';
  const listArea = query('[data-sidebar-list-area]');
  const rowIds = () => Array.from(document.querySelectorAll('.ab-row'), row => row.title);
  // The panel samples the snapshot every 500ms. Wait for the expected rows instead
  // of sleeping a fixed span, so a slow machine cannot flake the suite.
  const waitFor = async (check) => {
    const deadline = Date.now() + 5000;
    for (;;) {
      try {
        check();
        return;
      } catch (error) {
        if (Date.now() > deadline) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  };
  const waitRows = expected => waitFor(() => assert.deepEqual(rowIds(), expected));
  let officialWrites = 0;
  let writingFromTest = false;
  // jsdom's Storage is a named-property proxy, so spy on the prototype rather than
  // assigning setItem on the instance (that would store the function as an item).
  const storagePrototype = Object.getPrototypeOf(window.localStorage);
  const nativeSetItem = storagePrototype.setItem;
  storagePrototype.setItem = function (key, value) {
    if (!writingFromTest && String(key).startsWith('dsh.workspace.view.')) officialWrites += 1;
    return nativeSetItem.call(this, key, value);
  };
  function setOfficialMode(mode) {
    writingFromTest = true;
    window.localStorage.setItem(OFFICIAL_KEY, JSON.stringify({ archivedFilter: mode }));
    writingFromTest = false;
  }
  assert.equal(query('.ab-filter, .ab-filter-button'), null, 'the panel carries no archive control of its own');

  assert.ok(isOpen(), 'the activity panel is already open here');
  const searchSlot = query('.searchSlot');
  const searchButton = searchSlot.querySelector('button');
  const actions = query('.headerActions');
  const filterButton = actions.appendChild(document.createElement('button'));
  const addButton = actions.appendChild(document.createElement('button'));
  for (const button of [filterButton, addButton, searchButton]) {
    button.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
    button.click();
    await pause();
    assert.ok(isOpen(), 'header controls leave the activity panel open');
  }
  const input = searchSlot.appendChild(document.createElement('input'));
  function sendInput(target, value, options) {
    target.value = value;
    target.dispatchEvent(new window.InputEvent('input', { bubbles: true, ...options }));
  }
  sendInput(input, '  ');
  await pause();
  assert.ok(isOpen(), 'whitespace leaves the activity panel open');
  sendInput(input, '字', { inputType: 'insertCompositionText', isComposing: true });
  await pause();
  assert.ok(!isOpen(), 'search input closes the activity panel during composition');

  props.sessions.publish(archiveInputs.sessions);
  props.workspaces.publish(archiveInputs.workspaces);
  statuses.publish(new Map([['active-new', { completionUnread: true }], ['archived-new', { running: true }]]));
  bell().click();
  await pause();
  statuses.publish(new Map([['active-new', { completionUnread: true }]]));
  await pause();
  assert.deepEqual(rowIds(), orders.default, 'an absent snapshot reads as the shipped default');

  DOM.flushSync(() => query('.ab-row[title="active-old"]').click());
  assert.ok(!query('.ab-row-current'), 'the committed view stays frozen during a session switch');
  listArea.scrollTop = 100;
  setOfficialMode('show');
  await waitRows(orders.show);
  assert.deepEqual(rowIds(), orders.show, 'the official snapshot replaces the frozen view');
  assert.equal(listArea.scrollTop, 0);
  assert.equal(query('.ab-badge').textContent, '1', 'the badge is mode-independent');

  setOfficialMode('only');
  await waitRows(orders.only);

  setOfficialMode('bogus');
  await waitRows(orders.default);
  assert.deepEqual(rowIds(), orders.default, 'an unreadable snapshot falls back to default');

  // A blocked storage read must keep the last mode and recover on a later tick.
  const nativeGetItem = storagePrototype.getItem;
  storagePrototype.getItem = function () { throw new Error('storage blocked'); };
  await new Promise(resolve => setTimeout(resolve, 560));
  assert.deepEqual(rowIds(), orders.default, 'an unreadable snapshot keeps the last known mode');
  storagePrototype.getItem = nativeGetItem;
  setOfficialMode('only');
  await waitRows(orders.only);

  setOfficialMode('show');
  await waitRows(orders.show);
  const archivedRow = query('.ab-row-archived[title="archived-new"]');
  assert.ok(archivedRow.querySelector('.ab-sr-only'), 'background completion is unread');
  archivedRow.click();
  await pause();
  assert.equal(query('.ab-fixture-toast').textContent, 'notice.archivedNotOpenable');
  assert.equal(selected, 'active-old');
  assert.ok(archivedRow.querySelector('.ab-sr-only'), 'clicking an archived session preserves unread');
  for (let i = 0; i < 4; i += 1) {
    archivedRow.click();
    await pause();
  }
  assert.equal(document.querySelectorAll('.ab-fixture-toast').length, 1, 'repeat clicks keep a single notice');
  const staleDone = toastDone;
  archivedRow.click();
  await pause();
  DOM.flushSync(() => staleDone());
  assert.equal(document.querySelectorAll('.ab-fixture-toast').length, 1, 'a stale dismissal keeps the newer notice');
  DOM.flushSync(() => toastDone());
  assert.equal(document.querySelectorAll('.ab-fixture-toast').length, 0, 'the host dismissal clears the notice');
  query('.ab-row-archived button[aria-label="action.unarchive"]').click();
  await pause();
  assert.equal(query('.ab-fixture-toast').textContent, 'action.unarchiveFailed');
  query('.ab-row-archived button[aria-label="action.unarchive"]').click();
  await pause();
  assert.deepEqual(unarchiveCalls, ['archived-new', 'archived-new']);
  assert.ok(query('.ab-row[title="archived-new"] button[aria-label="action.archive"]'));
  assert.ok(!query('.ab-row-archived[title="archived-new"]'), 'memoized row updates on unarchive');

  // Guard regression: whichever side says archived wins, and a refusal thaws
  // the stale label so the row refreshes instead of lying.
  props.workspaces.publish(archiveInputs.workspaces);
  setOfficialMode('show');
  await waitRows(orders.show);
  DOM.flushSync(() => query('.ab-row[title="active-new"]').click());
  props.workspaces.publish({ ...archiveInputs.workspaces, archivedSessionIds: [] });
  await pause();   // let the live snapshot commit; the frozen view is still on screen
  DOM.flushSync(() => query('.ab-row-archived[title="archived-new"]').click());
  assert.equal(selected, 'active-new', 'a row labelled archived never opens, even once the registry drops it');
  await pause();
  assert.equal(query('.ab-fixture-toast').textContent, 'notice.archivedNotOpenable');
  assert.equal(query('.ab-row-archived[title="archived-new"]'), null, 'the refusal thaws the stale label');

  DOM.flushSync(() => query('.ab-row[title="active-new"]').click());
  props.workspaces.publish({ ...archiveInputs.workspaces, archivedSessionIds: ['active-old'] });
  await pause();
  DOM.flushSync(() => query('.ab-row[title="active-old"]').click());
  assert.equal(selected, 'active-new', 'a row the registry has archived never opens');

  props.workspaces.publish({ ...archiveInputs.workspaces, archivedSessionIds: [] });
  setOfficialMode('only');
  await waitFor(() => assert.equal(query('.ab-empty').textContent, 'panel.emptyArchived'));

  DOM.flushSync(() => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.ok(!isOpen());
  assert.equal(officialWrites, 0, 'the bell never writes the Workspace snapshot');
  assert.equal(window.localStorage.getItem(OFFICIAL_KEY).includes('"only"'), true);
}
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
  assert.equal(closedNodes, 5);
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
  if (!originalVersion) await checkArchivePanel();
  console.log(JSON.stringify({structural,unreadPassed,closedBadge,minute,frozen,thaw,unrelated,insideList,beforeCycles,closedCounts,closedStatus,fixture:{jsdom:require(jsdomPkg).version,react:React.version,rows:26,groups:12},
    archiveChecks: originalVersion ? undefined : 'passed', archiveGroupMicroseconds,
    groupMicroseconds:{p50:times[50],p95:times[95],batches:times.length,callsPerBatch:300},
    statusUpdate, openSync,closedNodes,openNodes },null,2));
} finally { root.unmount(); window.close(); }
