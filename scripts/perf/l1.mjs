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
// Keep the host Menu boundary in the fixture without rendering the desktop app.
function FixtureMenu({ open, anchorRef, items, selectedId, onSelect, onClose, autoFocus, portal }) {
  const menu = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!open) return;
    assert.equal(anchorRef.current, document.querySelector('.ab-bell'));
    if (autoFocus) menu.current.querySelector('button').focus();
    const dismissOutside = event => {
      if (!menu.current.contains(event.target) && !anchorRef.current.contains(event.target)) onClose();
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open, anchorRef, autoFocus, onClose]);
  if (!open) return null;
  const content = React.createElement('div', { ref: menu, role: 'menu', 'data-bell-fixture-menu': '' },
    items.map(item => item.type === 'label'
      ? React.createElement('span', { key: item.id }, item.text)
      : React.createElement('button', {
        key: item.id, role: 'menuitem', 'data-selected': String(item.id === selectedId), onClick: () => onSelect(item.id),
      }, item.label)));
  return portal ? DOM.createPortal(content, document.body) : content;
}
const primitives = {
  Menu: FixtureMenu,
  Tooltip: ({ children }) => children, StateDot: () => React.createElement('span'),
  IconFolderOpenOutlineRegular: icon, IconPinFillRegular: icon,
  IconPinOutlineRegular: icon, IconArchiveOutlineRegular: icon,
  IconArchiveOffOutlineRegular: icon,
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
  assert.equal(countUnread(archiveInputs), 1, 'archived completions never contribute to the global badge');
  archiveGroupMicroseconds = measureArchiveModes();
  window.localStorage.setItem('dsh-activity-bell.archived-filter', 'invalid');
}
const pause = () => new Promise(resolve=>setTimeout(resolve,60));
const root = renderer.createRoot(document.querySelector('main'));
const domCount = () => document.querySelectorAll('[data-activity-bell-host], [data-activity-bell-host] *').length;
async function checkArchivePanel() {
  const query = selector => document.querySelector(selector);
  const bell = () => query('.ab-bell');
  const isOpen = () => bell().getAttribute('aria-pressed') === 'true';
  const listArea = query('[data-sidebar-list-area]');
  const menu = () => query('[data-bell-fixture-menu]');
  const menuItems = () => Array.from(menu().querySelectorAll('[role="menuitem"]'));
  function assertMenuClosed() {
    assert.equal(menu(), null);
    assert.equal(bell().getAttribute('aria-expanded'), isOpen() ? 'false' : null);
    assert.equal(query('.ab-filter, .ab-filter-button'), null);
  }
  function rightClickBell() {
    return bell().dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
  }
  function openMenu() {
    DOM.flushSync(() => assert.equal(rightClickBell(), false, 'the app handles right-click on the active bell'));
    assert.ok(isOpen());
    assert.ok(menu());
    assert.equal(bell().getAttribute('aria-expanded'), 'true');
  }
  function pressEscape(target = document) {
    DOM.flushSync(() => target.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  }
  function assertSelectedMode(index) {
    openMenu();
    assert.deepEqual(menuItems().map(item => item.getAttribute('data-selected')), modes.map((_, i) => String(i === index)));
    pressEscape(menuItems()[0]);
    assert.ok(isOpen(), 'Escape dismisses the menu first');
    assert.equal(document.activeElement, bell());
    assertMenuClosed();
  }
  function selectMode(index) {
    openMenu();
    DOM.flushSync(() => menuItems()[index].click());
    assert.equal(document.activeElement, bell());
    assertMenuClosed();
  }
  const rowIds = () => Array.from(document.querySelectorAll('.ab-row'), row => row.title);
  const storageKey = 'dsh-activity-bell.archived-filter';
  const header = query('.sectionHeader');
  const searchSlot = query('.searchSlot');
  const searchButton = searchSlot.querySelector('button');
  const filterButton = header.appendChild(document.createElement('button'));
  const addButton = header.appendChild(document.createElement('button'));
  assertMenuClosed();
  assert.equal(bell().getAttribute('aria-haspopup'), 'menu');
  DOM.flushSync(() => bell().dispatchEvent(new window.KeyboardEvent('keydown', {
    key: 'F10', shiftKey: true, bubbles: true, cancelable: true,
  })));
  assert.deepEqual(menuItems().map(item => item.textContent), ['filter.hide', 'filter.show', 'filter.only']);
  assert.equal(document.activeElement, menuItems()[0]);
  DOM.flushSync(() => filterButton.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true })));
  assertMenuClosed();
  assert.ok(isOpen(), 'outside pointerdown dismisses only the menu');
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
  bell().click();
  await pause();
  const textarea = searchSlot.appendChild(document.createElement('textarea'));
  sendInput(textarea, 'pasted text', { inputType: 'insertFromPaste' });
  await pause();
  assert.ok(!isOpen(), 'pasting search input closes the activity panel');
  sendInput(textarea, '');
  await pause();
  assert.ok(!isOpen(), 'clearing the search field leaves the panel closed');

  props.sessions.publish(archiveInputs.sessions);
  props.workspaces.publish(archiveInputs.workspaces);
  statuses.publish(new Map([['active-new', { completionUnread: true }], ['archived-new', { running: true }]]));
  bell().click();
  await pause();
  statuses.publish(new Map([['active-new', { completionUnread: true }]]));
  await pause();
  assert.deepEqual(rowIds(), orders.default, 'invalid storage falls back to default');
  DOM.flushSync(() => query('.ab-row[title="active-old"]').click());
  assert.ok(!query('.ab-row-current'), 'the committed view stays frozen during a session switch');
  listArea.scrollTop = 100;
  selectMode(1);
  assert.equal(window.localStorage.getItem(storageKey), 'show', 'selection persists in the click handler');
  assert.deepEqual(rowIds(), orders.show, 'a mode change replaces the frozen view');
  assert.equal(query('.ab-row-current').title, 'active-old');
  assert.equal(listArea.scrollTop, 0);

  for (const [i, mode] of modes.entries()) {
    selectMode(i);
    await pause();
    assert.deepEqual(rowIds(), orders[mode]);
    assertSelectedMode(i);
    assert.equal(query('.ab-badge').textContent, '1', 'the badge is mode-independent');
    assert.equal(window.localStorage.getItem(storageKey), mode);
  }
  const archivedRow = query('.ab-row-archived[title="archived-new"]');
  assert.ok(archivedRow.querySelector('.ab-sr-only'), 'background completion is unread');
  archivedRow.click();
  await pause();
  assert.equal(query('.ab-panel-notice').textContent, 'notice.archivedNotOpenable');
  assert.equal(selected, 'active-old');
  assert.ok(archivedRow.querySelector('.ab-sr-only'), 'clicking an archived session preserves unread');
  selectMode(1);
  await pause();
  query('.ab-row-archived button[aria-label="action.unarchive"]').click();
  await pause();
  assert.equal(query('.ab-panel-notice').textContent, 'action.unarchiveFailed');
  query('.ab-row-archived button[aria-label="action.unarchive"]').click();
  await pause();
  assert.deepEqual(unarchiveCalls, ['archived-new', 'archived-new']);
  assert.ok(query('.ab-row[title="archived-new"] button[aria-label="action.archive"]'));
  assert.ok(!query('.ab-row-archived[title="archived-new"]'), 'memoized row updates on unarchive');

  props.workspaces.publish({ ...archiveInputs.workspaces, archivedSessionIds: [] });
  selectMode(2);
  await pause();
  assert.equal(query('.ab-empty').textContent, 'panel.emptyArchived');
  assertMenuClosed();
  pressEscape();
  assert.ok(!isOpen());
  assert.equal(rightClickBell(), true, 'the closed bell does not open a filter menu');
  assertMenuClosed();
  root.render(React.createElement(instrumented.ActivityBell, { ...props, key: 'reloaded' }));
  await pause();
  bell().click();
  await pause();
  assertSelectedMode(2);
  selectMode(0);
  await pause();
  assert.deepEqual(rowIds(), orders.show);
  selectMode(1);
  await pause();
  assertSelectedMode(1);
  window.localStorage.removeItem(storageKey);
  window.localStorage.setItem('full', 'x'.repeat(124));
  selectMode(2);
  await pause();
  assertSelectedMode(0);
  bell().click();
  await pause();
  assert.ok(!isOpen());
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
