window.__ModuleLoader__.load({
  id: "dsh-activity-bell",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.ts
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/ActivityBell.tsx
var import_react3 = require("react");
var import_react_dom = require("react-dom");
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");

// src/activity-model.ts
var ACTIVITY_ROW_LIMIT = 200;
var MS_PER_DAY = 864e5;
function startOfLocalDay(at) {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
function pad2(value) {
  return value < 10 ? `0${value}` : String(value);
}
function dayBucket(now, at) {
  const elapsedDays = Math.round((startOfLocalDay(now) - startOfLocalDay(at)) / MS_PER_DAY);
  if (elapsedDays <= 0) return { key: "today", kind: "today" };
  if (elapsedDays === 1) return { key: "yesterday", kind: "yesterday" };
  const date = new Date(at);
  if (elapsedDays < 7) {
    const weekday = date.getDay();
    return { key: `weekday:${weekday}`, kind: "weekday", weekday };
  }
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return { key: `date:${year}-${pad2(month)}-${pad2(day)}`, kind: "date", year, month, day };
}
function pathBasename(path) {
  if (path === void 0) return void 0;
  const segments = path.split(/[\\/]+/).filter((segment) => segment !== "");
  return segments.length === 0 ? void 0 : segments[segments.length - 1];
}
function folderIndex(workspaces) {
  const index = /* @__PURE__ */ new Map();
  for (const workspace of workspaces) {
    for (const sessionId of workspace.sessionIds) {
      if (!index.has(sessionId)) index.set(sessionId, workspace.title);
    }
  }
  return index;
}
function pendingKind(kind) {
  switch (kind) {
    case "approval":
    case "plan-review":
    case "question":
      return kind;
    default:
      return void 0;
  }
}
function visible(session, archived, mode) {
  if (session.origin === "subagent") return false;
  if (session.blank) return false;
  if (mode === "only") return archived.has(session.id);
  if (mode === "default") return !archived.has(session.id);
  return true;
}
function buildActivityGroups(inputs, now, mode = "default", limit = ACTIVITY_ROW_LIMIT) {
  const archived = new Set(inputs.workspaces.archivedSessionIds);
  const pinned = new Set(inputs.workspaces.pinnedSessionIds ?? []);
  const completedSince = inputs.completedSince;
  const folders = folderIndex(inputs.workspaces.items);
  const candidates = [];
  for (const id of inputs.sessions.ids) {
    const session = inputs.sessions.byId[id];
    if (session === void 0 || !visible(session, archived, mode)) continue;
    const status = inputs.statuses.get(id);
    candidates.push({
      id,
      title: session.displayTitle,
      folder: folders.get(id) ?? pathBasename(session.cwd) ?? "",
      updatedAt: session.updatedAt,
      unread: status?.completionUnread === true || completedSince?.has(id) === true,
      running: status?.running ?? session.running,
      pending: pendingKind(status?.pendingInteraction?.kind),
      pinned: pinned.has(id),
      archived: archived.has(id),
      current: (session.retainedBy?.mainView ?? 0) > 0,
      bucket: dayBucket(now, session.updatedAt)
    });
  }
  candidates.sort((left, right) => right.updatedAt - left.updatedAt || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const groups = [];
  const byKey = /* @__PURE__ */ new Map();
  // The render cap applies after filtering and sorting.
  for (const row of candidates.slice(0, limit)) {
    const existing = byKey.get(row.bucket.key);
    if (existing !== void 0) {
      existing.rows.push(row);
      continue;
    }
    const group = { key: row.bucket.key, bucket: row.bucket, rows: [row] };
    byKey.set(row.bucket.key, group);
    groups.push(group);
  }
  return groups;
}
function countUnread(inputs) {
  const archived = new Set(inputs.workspaces.archivedSessionIds);
  const completedSince = inputs.completedSince;
  let count = 0;
  for (const id of inputs.sessions.ids) {
    const session = inputs.sessions.byId[id];
    // The global badge counts only unarchived completions in every panel mode.
    if (session === void 0 || !visible(session, archived, "default")) continue;
    if (inputs.statuses.get(id)?.completionUnread !== true && completedSince?.has(id) !== true) continue;
    count += 1;
  }
  return count;
}

// src/client/anchors.ts
var HEADER_SELECTOR = '[class*="sectionHeader"]';
var SEARCH_SLOT_SELECTOR = '[class*="searchSlot"]';
var ACTIONS_SELECTOR = '[class*="headerActions"]';
var LIST_AREA_SELECTOR = '[class*="listArea"]';
var SEARCH_CONTROL_SELECTOR = "button[aria-expanded]";
function findSidebarHeader(doc) {
  for (const candidate of doc.querySelectorAll(HEADER_SELECTOR)) {
    if (candidate.querySelector(SEARCH_SLOT_SELECTOR) === null) continue;
    if (candidate.querySelector(SEARCH_CONTROL_SELECTOR) === null) continue;
    return candidate;
  }
  return void 0;
}
function resolveSidebarAnchors(doc) {
  const header = findSidebarHeader(doc);
  if (header === void 0) return void 0;
  const root = header.parentElement;
  return {
    header,
    actions: header.querySelector(ACTIONS_SELECTOR),
    listArea: root?.querySelector(LIST_AREA_SELECTOR) ?? null
  };
}
function refreshSidebarAnchors(previous) {
  if (!previous.header.isConnected) return void 0;
  return {
    header: previous.header,
    actions: previous.header.querySelector(ACTIONS_SELECTOR),
    listArea: previous.header.parentElement?.querySelector(LIST_AREA_SELECTOR) ?? null
  };
}
function sameSidebarAnchors(left, right) {
  if (left === right) return true;
  if (left === void 0 || right === void 0) return false;
  return left.header === right.header && left.actions === right.actions && left.listArea === right.listArea;
}
function mountContainer(parent, before, className) {
  const container = parent.ownerDocument.createElement("div");
  container.className = className;
  container.dataset.activityBellHost = className;
  parent.insertBefore(container, before);
  return container;
}

// src/client/completions.ts
function sessionFacts(list, statuses) {
  const facts = /* @__PURE__ */ new Map();
  for (const id of list.ids) {
    const row = list.byId[id];
    facts.set(id, {
      running: statuses.get(id)?.running ?? row?.running ?? false,
      mainView: (row?.retainedBy?.mainView ?? 0) > 0
    });
  }
  return facts;
}
function nextPending(pending, previous, current) {
  let next;
  const edit = () => {
    next ?? (next = new Set(pending));
    return next;
  };
  for (const [id, facts] of current) {
    if (facts.running) {
      if (pending.has(id)) edit().delete(id);
      continue;
    }
    const before = previous?.get(id);
    if (before?.running === true) {
      // 正在看的会话跑完不算未读（与官方 UiSession.isMain 的豁免一致）。
      if (facts.mainView) edit().delete(id);
      else edit().add(id);
    } else if (before !== void 0 && !before.mainView && facts.mainView) edit().delete(id);
  }
  for (const id of pending) {
    if (!current.has(id)) edit().delete(id);
  }
  if (next === void 0) return pending;
  if (next.size === pending.size) {
    let same = true;
    for (const id of pending) {
      if (!next.has(id)) {
        same = false;
        break;
      }
    }
    if (same) return pending;
  }
  return next;
}

// src/client/icons.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function BellIcon({ size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M6.845 14a1.333 1.333 0 0 0 2.31 0" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M2.175 10.217A.667.667 0 0 0 2.667 11.333h10.666a.667.667 0 0 0 .493-1.115C12.94 9.304 12 8.333 12 5.333A4 4 0 0 0 4 5.333c0 3-.941 3.971-1.825 4.884" })
      ]
    }
  );
}

// src/client/marquee.ts
var import_react = require("react");
var MIN_TITLE_REVEAL_PX = 8;
var TITLE_MARQUEE_PX_PER_MS = 0.028;
function placeTitle(title, left, range) {
  if (typeof title.scrollTo === "function") title.scrollTo({ left, behavior: "instant" });
  else title.scrollLeft = left;
  if (left > 0) title.dataset.scrolled = "";
  else delete title.dataset.scrolled;
  if (left < range) title.dataset.clipped = "";
  else delete title.dataset.clipped;
}
function restTitle(title) {
  if (typeof title.scrollTo === "function") title.scrollTo({ left: 0, behavior: "instant" });
  else title.scrollLeft = 0;
  delete title.dataset.scrolled;
  delete title.dataset.clipped;
}
function useTitleMarquee(title) {
  const frame = (0, import_react.useRef)(0);
  (0, import_react.useEffect)(() => () => {
    cancelAnimationFrame(frame.current);
  }, []);
  return (0, import_react.useMemo)(() => ({
    enter: () => {
      const element = title.current;
      if (element === null) return;
      const range = element.scrollWidth - element.clientWidth;
      if (range <= MIN_TITLE_REVEAL_PX) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        placeTitle(element, range, range);
        return;
      }
      cancelAnimationFrame(frame.current);
      let previous;
      let position = 0;
      const step = (now) => {
        position += previous === void 0 ? 0 : (now - previous) * TITLE_MARQUEE_PX_PER_MS;
        previous = now;
        placeTitle(element, Math.min(position, range), range);
        if (position < range) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    leave: () => {
      cancelAnimationFrame(frame.current);
      const element = title.current;
      if (element === null) return;
      restTitle(element);
    }
  }), [title]);
}

// src/client/use-anchors.ts
var import_react2 = require("react");
function useSidebarAnchors() {
  const [anchors, setAnchors] = (0, import_react2.useState)(
    () => resolveSidebarAnchors(document)
  );
  (0, import_react2.useEffect)(() => {
    let frame = 0;
    const sync = () => {
      frame = 0;
      setAnchors((previous) => {
        if (previous !== void 0) {
          const refreshed = refreshSidebarAnchors(previous);
          if (sameSidebarAnchors(previous, refreshed)) return previous;
          return refreshed;
        }
        const next = resolveSidebarAnchors(document);
        return sameSidebarAnchors(previous, next) ? previous : next;
      });
    };
    const root = anchors?.header.parentElement;
    const touchesSidebar = ({ target }) => root.contains(target) || target.contains(root);
    const schedule = (records) => {
      // Chat updates outside the sidebar cannot change either selector inside its root.
      if (root?.isConnected && anchors.header.parentElement === root &&
          !records.some(touchesSidebar)) return;
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(sync);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [anchors]);
  return anchors;
}

// src/client/ActivityBell.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function dayLabel(bucket, t, now) {
  switch (bucket.kind) {
    case "today":
      return t("day.today");
    case "yesterday":
      return t("day.yesterday");
    case "weekday": {
      const weekdays = [
        "day.sun",
        "day.mon",
        "day.tue",
        "day.wed",
        "day.thu",
        "day.fri",
        "day.sat"
      ];
      return t(weekdays[bucket.weekday] ?? "day.sun");
    }
    case "date": {
      const currentYear = new Date(now).getFullYear();
      return bucket.year === currentYear ? t("day.date", { month: bucket.month, day: bucket.day }) : t("day.dateYear", { year: bucket.year, month: bucket.month, day: bucket.day });
    }
  }
}
function statusText(row, t) {
  if (row.unread) return t("row.unread");
  if (row.pending !== void 0) return t("row.attention");
  if (row.running) return t("row.running");
  return void 0;
}
function RowMark({ row }) {
  if (row.unread) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.StateDot, { state: "done", size: 10 });
  if (row.pending !== void 0) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.StateDot, { state: "warning", size: 8 });
  if (row.running) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.StateDot, { state: "ongoing", size: 10 });
  return null;
}
function ActivityRowItemView({
  row,
  t,
  onOpen,
  onTogglePin,
  onArchive,
  onRename
}) {
  const title = (0, import_react3.useRef)(null);
  const marquee = useTitleMarquee(title);
  const [draft, setDraft] = (0, import_react3.useState)(null);
  const skipCommit = (0, import_react3.useRef)(false);
  const startRename = () => {
    skipCommit.current = false;
    setDraft(row.title === "" ? t("row.untitled") : row.title);
  };
  const commitRename = () => {
    if (skipCommit.current) {
      skipCommit.current = false;
      return;
    }
    const value = (draft === null ? "" : draft).trim();
    setDraft(null);
    if (value === "" || value === row.title) return;
    onRename(row.id, value);
  };
  const status = statusText(row, t);
  const label = row.title === "" ? t("row.untitled") : row.title;
  const archiveLabel = t(row.archived ? "action.unarchive" : "action.archive");
  const ArchiveIcon = row.archived ? import_dsh_client_ui_primitives.IconArchiveOffOutlineRegular : import_dsh_client_ui_primitives.IconArchiveOutlineRegular;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "div",
    {
      className: "ab-row" + (row.current ? " ab-row-current" : "") + (row.archived ? " ab-row-archived" : ""),
      role: "button",
      tabIndex: 0,
      title: label,
      onPointerEnter: marquee.enter,
      onPointerLeave: marquee.leave,
      onClick: () => {
        onOpen(row);
      },
      onKeyDown: (event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen(row);
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ab-row-mark", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(RowMark, { row }) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "ab-row-body", children: [
          draft === null
            ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", {
              className: "ab-row-title",
              ref: title,
              onDoubleClick: (event) => {
                event.stopPropagation();
                startRename();
              },
              children: label
            })
            : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", {
              className: "ab-row-rename",
              value: draft,
              autoFocus: true,
              spellCheck: false,
              onClick: (event) => {
                event.stopPropagation();
              },
              onPointerDown: (event) => {
                event.stopPropagation();
              },
              onChange: (event) => {
                setDraft(event.target.value);
              },
              onBlur: () => {
                commitRename();
              },
              onKeyDown: (event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.stopPropagation();
                  commitRename();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  skipCommit.current = true;
                  setDraft(null);
                }
              }
            }),
          row.folder !== "" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "ab-row-folder", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.IconFolderOpenOutlineRegular, { size: 12 }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ab-row-folder-text", children: row.folder })
          ] }),
          status !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ab-sr-only", children: status })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "ab-row-tail", children: [
          row.pinned && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ab-pin-mark", role: "img", "aria-label": t("row.pinned"), title: t("row.pinned"), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.IconPinFillRegular, { size: 12 }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "ab-row-actions", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.Tooltip, { label: t(row.pinned ? "action.unpin" : "action.pin"), side: "bottom", align: "end", delayMs: 500, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "button",
              {
                type: "button",
                className: "ab-icon-button",
                "aria-label": t(row.pinned ? "action.unpin" : "action.pin"),
                onClick: (event) => {
                  event.stopPropagation();
                  onTogglePin(row);
                },
                children: row.pinned ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.IconPinFillRegular, { size: 14 }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.IconPinOutlineRegular, { size: 14 })
              }
            ) }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.Tooltip, { label: archiveLabel, side: "bottom", align: "end", delayMs: 500, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "button",
              {
                type: "button",
                className: "ab-icon-button",
                "aria-label": archiveLabel,
                onClick: (event) => {
                  event.stopPropagation();
                  onArchive(row);
                },
                children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ArchiveIcon, { size: 14 })
              }
            ) })
          ] })
        ] })
      ]
    }
  );
}
function sameRowProps(previous, next) {
  if (previous.t !== next.t) return false;
  if (previous.onOpen !== next.onOpen) return false;
  if (previous.onTogglePin !== next.onTogglePin) return false;
  if (previous.onArchive !== next.onArchive) return false;
  if (previous.onRename !== next.onRename) return false;
  const a = previous.row;
  const b = next.row;
  return a.id === b.id && a.title === b.title && a.folder === b.folder && a.updatedAt === b.updatedAt && a.unread === b.unread && a.running === b.running && a.pending === b.pending && a.pinned === b.pinned && a.archived === b.archived && a.current === b.current;
}
var ActivityRowItem = (0, import_react3.memo)(ActivityRowItemView, sameRowProps);
function useSnapshot(source) {
  const subscribe = (0, import_react3.useCallback)((listener) => source.subscribe(listener), [source]);
  const read = (0, import_react3.useCallback)(() => source.getSnapshot(), [source]);
  return (0, import_react3.useSyncExternalStore)(subscribe, read, read);
}
function useMinuteTick() {
  const [now, setNow] = (0, import_react3.useState)(() => startOfLocalDay(Date.now()));
  (0, import_react3.useEffect)(() => {
    const timer = window.setInterval(() => {
      setNow(startOfLocalDay(Date.now()));
    }, 6e4);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return now;
}
function useHosts(anchors, wide, active) {
  const [hosts, setHosts] = (0, import_react3.useState)({ bell: null, panel: null });
  (0, import_react3.useLayoutEffect)(() => {
    if (anchors === void 0 || !wide) {
      setHosts((current) => current.bell === null ? current : { bell: null, panel: current.panel });
      return;
    }
    const bell = mountContainer(anchors.header, anchors.actions, "ab-bell-host");
    setHosts((current) => ({ bell, panel: current.panel }));
    return () => {
      bell.remove();
    };
  }, [anchors, wide]);
  (0, import_react3.useLayoutEffect)(() => {
    if (anchors === void 0 || !wide || !active || anchors.listArea === null) {
      setHosts((current) => current.panel === null ? current : { bell: current.bell, panel: null });
      return;
    }
    const listArea = anchors.listArea;
    const outerScroller = listArea.closest('[class*="_scrollArea"]');
    const savedListTop = listArea.scrollTop;
    const savedOuterTop = outerScroller?.scrollTop ?? 0;
    const panel = mountContainer(listArea, null, "ab-panel-host");
    setHosts((current) => ({ bell: current.bell, panel }));
    return () => {
      panel.remove();
      if (listArea.isConnected) {
        listArea.classList.remove("ab-bell-panel-open");
        listArea.scrollTop = savedListTop;
      }
      if (outerScroller?.isConnected === true) outerScroller.scrollTop = savedOuterTop;
    };
  }, [anchors, wide, active]);
  return hosts;
}
/* The Workspace browser owns the archived filter: the client store engine keeps
   that view state in localStorage under its versioned persist key, writes it on
   every change and rehydrates from it on boot. Writes never cross documents, so
   no storage event reaches us — the panel samples the key while it is open. */
var WORKSPACE_VIEW_KEY = /^dsh\.workspace\.view\.v(\d+)$/;
function workspaceViewKey() {
  let key;
  let version = -1;
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const candidate = window.localStorage.key(index);
    const match = candidate === null ? null : WORKSPACE_VIEW_KEY.exec(candidate);
    if (match === null) continue;
    const candidateVersion = Number(match[1]);
    if (candidateVersion <= version) continue;
    key = candidate;
    version = candidateVersion;
  }
  return key;
}
/** Read the raw snapshot text; null when storage itself is unavailable. */
function readArchivedRaw() {
  try {
    const key = workspaceViewKey();
    const raw = key === void 0 ? "" : window.localStorage.getItem(key);
    return { raw: raw === null ? "" : raw };
  } catch {
    // Storage disabled or blocked: no reading, and no sampling this tick.
    return null;
  }
}
function parseArchivedMode(raw) {
  if (raw === "") return "default";
  try {
    const mode = JSON.parse(raw).archivedFilter;
    if (mode === "default" || mode === "show" || mode === "only") return mode;
  } catch {
    // Not our snapshot: a shape we cannot read reads as the shipped default.
  }
  return "default";
}
function ActivityBell({
  wide,
  t,
  openSession,
  pinSession,
  unpinSession,
  archiveSession,
  unarchiveSession,
  renameSession,
  sessions,
  statuses,
  workspaces
}) {
  const anchors = useSidebarAnchors();
  const list = useSnapshot(sessions);
  const statusMap = useSnapshot(statuses);
  const workspaceSnapshot = useSnapshot(workspaces);
  const archivedNow = (0, import_react3.useRef)(workspaceSnapshot.archivedSessionIds);
  archivedNow.current = workspaceSnapshot.archivedSessionIds;
  const now = useMinuteTick();
  const [opened, setOpened] = (0, import_react3.useState)(false);
  const active = wide && opened;
  const sampleRef = (0, import_react3.useRef)(null);
  const [mode, setMode] = (0, import_react3.useState)(() => {
    const sample = readArchivedRaw();
    const initial = sample === null ? { raw: "", mode: "default" } : { raw: sample.raw, mode: parseArchivedMode(sample.raw) };
    sampleRef.current = initial;
    return initial.mode;
  });
  const [pending, setPending] = (0, import_react3.useState)(() => /* @__PURE__ */ new Set());
  const facts = (0, import_react3.useRef)(void 0);
  const [toast, setToast] = (0, import_react3.useState)(null);
  const toastSeq = (0, import_react3.useRef)(0);
  const hosts = useHosts(anchors, wide, active);
  (0, import_react3.useEffect)(() => {
    const current = sessionFacts(list, statusMap);
    const previous = facts.current;
    facts.current = current;
    setPending((currentPending) => nextPending(currentPending, previous, current));
  }, [list, statusMap]);
  const acknowledge = (0, import_react3.useCallback)((sessionId) => {
    setPending((current) => {
      if (!current.has(sessionId)) return current;
      const next = new Set(current);
      next.delete(sessionId);
      return next;
    });
  }, []);
  const [frozenView, setFrozenView] = (0, import_react3.useState)(null);
  const thawTimer = (0, import_react3.useRef)(0);
  const view = (0, import_react3.useMemo)(() => {
    if (frozenView !== null) return frozenView;
    const inputs = {
      sessions: list,
      statuses: statusMap,
      workspaces: workspaceSnapshot,
      completedSince: pending
    };
    return { groups: active ? buildActivityGroups(inputs, now, mode) : [], unread: countUnread(inputs), now };
  }, [active, frozenView, list, statusMap, workspaceSnapshot, pending, now, mode]);
  const { groups, unread, now: groupsNow } = view;
  const committedView = (0, import_react3.useRef)(null);
  (0, import_react3.useLayoutEffect)(() => {
    committedView.current = view;
  }, [view]);
  (0, import_react3.useLayoutEffect)(() => {
    if (!active) setFrozenView(null);
    return () => {
      window.clearTimeout(thawTimer.current);
    };
  }, [active]);
  (0, import_react3.useEffect)(() => {
    if (!active) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpened(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [active]);
  const header = anchors?.header;
  (0, import_react3.useEffect)(() => {
    if (!active) return;
    if (header === void 0) return;
    const onInput = (event) => {
      const target = event.target;
      if ((target instanceof window.HTMLInputElement || target instanceof window.HTMLTextAreaElement) && target.value.trim() !== "") {
        setOpened(false);
      }
    };
    header.addEventListener("input", onInput, true);
    return () => {
      header.removeEventListener("input", onInput, true);
    };
  }, [active, header]);
  // Notices go through the shared Toast presentation the app itself uses, so a
  // refusal to open an archived session looks exactly like the shipped one.
  const notify = (0, import_react3.useCallback)((text) => {
    toastSeq.current += 1;
    setToast({ text, seq: toastSeq.current });
  }, []);
  // The host dismisses its Toast on its own timer; only the occurrence that owns
  // the current notice may clear it, so a late callback cannot swallow a newer one.
  const dismissToast = (0, import_react3.useCallback)((seq) => {
    setToast((current) => current !== null && current.seq === seq ? null : current);
  }, []);
  const actions = (0, import_react3.useRef)({ openSession, pinSession, unpinSession, archiveSession, unarchiveSession, renameSession, t });
  actions.current = { openSession, pinSession, unpinSession, archiveSession, unarchiveSession, renameSession, t };
  const togglePin = (0, import_react3.useCallback)((row) => {
    const call = row.pinned ? actions.current.unpinSession : actions.current.pinSession;
    call(row.id).catch(() => {
    });
  }, []);
  const toggleArchive = (0, import_react3.useCallback)((row) => {
    const call = row.archived ? actions.current.unarchiveSession : actions.current.archiveSession;
    call(row.id).catch(() => {
      notify(actions.current.t(row.archived ? "action.unarchiveFailed" : "action.archiveFailed"));
    });
  }, [notify]);
  const listArea = anchors?.listArea ?? null;
  const panelHost = hosts.panel;
  (0, import_react3.useEffect)(() => {
    if (!active) return;
    const poll = () => {
      const sample = readArchivedRaw();
      if (sample === null) return;
      const accepted = sampleRef.current;
      if (sample.raw === accepted.raw) return;
      const next = { raw: sample.raw, mode: parseArchivedMode(sample.raw) };
      sampleRef.current = next;
      if (next.mode === accepted.mode) return;
      window.clearTimeout(thawTimer.current);
      setFrozenView(null);
      setMode(next.mode);
    };
    poll();
    const timer = window.setInterval(poll, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [active]);
  (0, import_react3.useLayoutEffect)(() => {
    if (!active || listArea === null) return;
    listArea.scrollTop = 0;
  }, [mode, listArea]);
  const renameRow = (0, import_react3.useCallback)((sessionId, nextTitle) => {
    Promise.resolve(actions.current.renameSession(sessionId, nextTitle)).catch(() => {
      notify(actions.current.t("action.renameFailed"));
    });
  }, [notify]);
  const openRow = (0, import_react3.useCallback)((row) => {
    if (row.archived || archivedNow.current.includes(row.id)) {
      // Refuse whenever either the row on screen or the live registry says
      // archived: the two disagree for up to the freeze window, and opening a
      // row still labelled archived is worse than refreshing it.
      window.clearTimeout(thawTimer.current);
      setFrozenView(null);
      notify(actions.current.t("notice.archivedNotOpenable"));
      return;
    }
    const shown = committedView.current;
    if (shown !== null) setFrozenView(shown);
    window.clearTimeout(thawTimer.current);
    thawTimer.current = window.setTimeout(() => {
      setFrozenView(null);
    }, 180);
    actions.current.openSession(row.id);
    acknowledge(row.id);
  }, [acknowledge, notify]);
  (0, import_react3.useLayoutEffect)(() => {
    if (!active || listArea === null || panelHost === null) return;
    if (panelHost.parentElement !== listArea) return;
    listArea.classList.add("ab-bell-panel-open");
    listArea.scrollTop = 0;
    return () => {
      listArea.classList.remove("ab-bell-panel-open");
    };
  }, [active, listArea, panelHost]);
  const panel = (0, import_react3.useMemo)(() => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "ab-panel ab-panel-scroll", role: "region", "aria-label": t("panel.aria"), children: [
    groups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "ab-empty", children: t(mode === "only" ? "panel.emptyArchived" : "panel.empty") }) : groups.map((group) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "ab-group", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "ab-group-label", children: dayLabel(group.bucket, t, groupsNow) }),
      group.rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        ActivityRowItem,
        {
          row,
          t,
          onOpen: openRow,
          onTogglePin: togglePin,
          onArchive: toggleArchive,
          onRename: renameRow
        },
        row.id
      ))
    ] }, group.key))
  ] }), [mode, groups, groupsNow, t, openRow, togglePin, toggleArchive, renameRow]);
  const label = unread > 0 && !active ? t("bell.showUnread", { count: unread }) : active ? t("bell.hide") : t("bell.show");
  const bell = /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.Tooltip, { label: active ? t("bell.hide") : t("bell.show"), side: "bottom", delayMs: 400, align: "end", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "button",
    {
      type: "button",
      className: active ? "ab-bell ab-bell-active" : "ab-bell",
      "aria-label": label,
      "aria-pressed": active,
      onClick: () => {
        setOpened((value) => !value);
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(BellIcon, { size: 16 }),
        unread > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "ab-badge", "aria-hidden": "true", children: unread > 99 ? "99+" : String(unread) })
      ]
    }
  ) });
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    hosts.bell !== null ? (0, import_react_dom.createPortal)(bell, hosts.bell) : null,
    active && hosts.panel !== null ? (0, import_react_dom.createPortal)(panel, hosts.panel) : null,
    toast !== null ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.Toast, {
      key: toast.seq,
      text: toast.text,
      icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives.IconWarningOutlineRegular, {}),
      onDone: () => dismissToast(toast.seq)
    }) : null
  ] });
}

// src/client/locales.ts
var zh = {
  "bell.show": "\u67E5\u770B\u6D3B\u52A8",
  "bell.hide": "\u8FD4\u56DE\u5DE5\u4F5C\u533A\u5217\u8868",
  "bell.showUnread": "\u67E5\u770B\u6D3B\u52A8\uFF0C{count} \u4E2A\u4F1A\u8BDD\u5DF2\u5B8C\u6210\u672A\u67E5\u770B",
  "panel.aria": "\u6700\u8FD1\u6D3B\u52A8",
  "panel.empty": "\u8FD8\u6CA1\u6709\u4F1A\u8BDD\u6D3B\u52A8\u3002",
  "panel.emptyArchived": "\u6CA1\u6709\u5DF2\u5F52\u6863\u7684\u4F1A\u8BDD\u3002",
  "row.untitled": "\u672A\u547D\u540D\u4F1A\u8BDD",
  "row.unread": "\u5DF2\u5B8C\u6210\u672A\u67E5\u770B",
  "row.running": "\u8FD0\u884C\u4E2D",
  "row.attention": "\u7B49\u5F85\u4F60\u5904\u7406",
  "row.pinned": "\u5DF2\u7F6E\u9876",
  "action.pin": "\u7F6E\u9876",
  "action.unpin": "\u53D6\u6D88\u7F6E\u9876",
  "action.archive": "\u5F52\u6863",
  "action.unarchive": "\u53D6\u6D88\u5F52\u6863",
  "action.archiveFailed": "\u5F52\u6863\u5931\u8D25\uFF1A\u8BE5\u4F1A\u8BDD\u8FD8\u6709\u8FD0\u884C\u4E2D\u7684\u5DE5\u4F5C",
  "action.unarchiveFailed": "\u53D6\u6D88\u5F52\u6863\u5931\u8D25\u3002",
  "notice.archivedNotOpenable": "\u5DF2\u5F52\u6863\u5BF9\u8BDD\u6682\u65F6\u65E0\u6CD5\u67E5\u770B\uFF0C\u8BF7\u53D6\u6D88\u5F52\u6863\u540E\u67E5\u770B",
  "action.renameFailed": "\u91CD\u547D\u540D\u5931\u8D25",
  "day.today": "\u4ECA\u5929",
  "day.yesterday": "\u6628\u5929",
  "day.sun": "\u661F\u671F\u65E5",
  "day.mon": "\u661F\u671F\u4E00",
  "day.tue": "\u661F\u671F\u4E8C",
  "day.wed": "\u661F\u671F\u4E09",
  "day.thu": "\u661F\u671F\u56DB",
  "day.fri": "\u661F\u671F\u4E94",
  "day.sat": "\u661F\u671F\u516D",
  "day.date": "{month}\u6708{day}\u65E5",
  "day.dateYear": "{year}\u5E74{month}\u6708{day}\u65E5"
};
var en = {
  "bell.show": "View activity",
  "bell.hide": "Back to workspaces",
  "bell.showUnread": "View activity, {count} sessions finished unviewed",
  "panel.aria": "Recent activity",
  "panel.empty": "No session activity yet.",
  "panel.emptyArchived": "No archived sessions.",
  "row.untitled": "Untitled session",
  "row.unread": "Finished, unviewed",
  "row.running": "Running",
  "row.attention": "Waiting for you",
  "row.pinned": "Pinned",
  "action.pin": "Pin",
  "action.unpin": "Unpin",
  "action.archive": "Archive",
  "action.unarchive": "Unarchive",
  "action.archiveFailed": "Archive failed: this session still has running work",
  "action.unarchiveFailed": "Couldn't unarchive the session.",
  "notice.archivedNotOpenable": "Archived sessions cannot be opened. Unarchive it to view.",
  "action.renameFailed": "Rename failed",
  "day.today": "Today",
  "day.yesterday": "Yesterday",
  "day.sun": "Sunday",
  "day.mon": "Monday",
  "day.tue": "Tuesday",
  "day.wed": "Wednesday",
  "day.thu": "Thursday",
  "day.fri": "Friday",
  "day.sat": "Saturday",
  "day.date": "{month}/{day}",
  "day.dateYear": "{year}/{month}/{day}"
};

// src/client/styles.ts
var CSS = `
/* The bell's seat inside the section header row. */
.ab-bell-host {
  display: inline-flex;
  align-items: center;
  flex: none;
}

.ab-bell {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 50%;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background-color 120ms var(--ds-ease-in-out, ease-out), color 120ms var(--ds-ease-in-out, ease-out);
}

.ab-bell:hover { background: var(--dsw-alias-interactive-bg-hover); }

.ab-bell:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, currentColor);
  outline-offset: -2px;
}

/* Highlighted while the activity list replaces the workspace list. The ink
   stays label-primary: the sidebar's own selected nav rows pair their active
   fill with exactly that token, while the active-accent token is a fill (a
   pale blue in the light palette) and would all but vanish here. */
.ab-bell-active,
.ab-bell-active:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-specific-sidebar-nav-item-active, var(--dsw-alias-interactive-bg-active));
}

.ab-badge {
  position: absolute;
  top: -1px;
  inset-inline-end: -2px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 14px;
  height: 14px;
  padding: 0 3px;
  border-radius: 7px;
  corner-shape: round;
  border: 1.5px solid var(--dsw-specific-sidebar-fill, transparent);
  /* Business blue (the sidebar's own accent) instead of the error red. */
  background: var(--dsw-alias-state-business-primary, #4176e6);
  color: var(--dsw-alias-label-primary-inverted, #fff);
  font-size: 9px;
  font-weight: 620;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

/* The panel seat: the host joins the seat's normal flow, so the activity rows
   are the ones sized by the list container and the official scroller (the seat
   itself) owns the scrolling. The official tree is hidden by the class the
   component toggles (see .ab-bell-panel-open below), never by :has(), which
   would be re-evaluated on every sidebar mutation.

   Row geometry stays declared here: the seat already carries the official
   content insets, so the panel adds none of its own. */
.ab-panel-host {
  display: block;
  --ab-panel-pad-left: 0px;
  --ab-panel-pad-right: 0px;
  --ab-row-pad: 4px;
  --ab-mark: 12px;
  --ab-gap: 4px;
  pointer-events: auto;
}

.ab-panel {
  display: block;
  height: auto;
  box-sizing: border-box;
  /* Row insets measured from the shipped rows: the activity list is exactly as
     wide as the Workspace rows it replaces, in whatever theme or release. */
  padding-left: var(--ab-panel-pad-left);
  padding-right: var(--ab-panel-pad-right);
  background: var(--dsw-specific-sidebar-fill, Canvas);
  pointer-events: auto;
}

/* Hide the official tree only once the activity rows are committed; the class
   is added by the component after the portal content is on screen. */
.ab-bell-panel-open > [class*="_treeBody"] {
  display: none !important;
}


/* Scrolling belongs to the official seat, so this is a plain block again. */
.ab-panel-scroll {
  display: block;
  flex: none;
  height: auto;
  overflow: visible;
  overscroll-behavior: auto;
  padding-bottom: 12px;
}

.ab-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin-bottom: 10px;
}

.ab-group-label {
  position: sticky;
  top: 0;
  z-index: 1;
  /* Aligned with the row titles below: row pad + dot gutter + title gap. */
  padding: 4px 0 4px calc(var(--ab-row-pad) + var(--ab-mark) + var(--ab-gap));
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-specific-sidebar-fill, Canvas);
}

.ab-row {
  display: flex;
  align-items: flex-start;
  gap: var(--ab-gap);
  width: 100%;
  box-sizing: border-box;
  padding: 7px var(--ab-row-pad);
  border: none;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
}

.ab-row:hover { background: var(--dsw-specific-sidebar-nav-item-hover, var(--dsw-alias-interactive-bg-hover)); }

/* The Session the conversation column is showing keeps the shipped selected-row
   fill, so the activity list says where you are without a second look. */
.ab-row-current,
.ab-row-current:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}

.ab-row:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, currentColor);
  outline-offset: -2px;
}

.ab-row-mark {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--ab-mark);
  height: 18px;
}

/* A finished-but-unviewed Session keeps the shipped dot, recoloured from the
   success green to the same business blue as the badge. The dot paints its
   background from currentColor, so setting the colour is enough. */
/* Inline rename: the title becomes an input on double click. */
.ab-row-rename {
  display: block;
  width: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: none;
  border-bottom: 1px solid var(--dsw-alias-state-business-primary, #4176e6);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13.5px;
  line-height: 1.35;
  outline: none;
}

.ab-row-mark [data-state="done"] {
  color: var(--dsw-alias-state-business-primary, rgb(122, 170, 255));
}

.ab-row-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ab-row-title {
  display: block;
  font-size: 13.5px;
  line-height: 1.35;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* Marquee masks: the left fade appears once the title has left its start, the
   right one while text still remains beyond the cell (see ./marquee). */
.ab-row-title[data-scrolled] {
  mask-image: linear-gradient(to right, transparent, #000 12px);
}

.ab-row-title[data-clipped] {
  mask-image: linear-gradient(to left, transparent, #000 12px);
}

.ab-row-title[data-scrolled][data-clipped] {
  mask-image: linear-gradient(to right, transparent, #000 12px, #000 calc(100% - 12px), transparent);
}

/* The unclipped hover state drops the ellipsis, which would otherwise sit on
   top of the characters the marquee revealed. */
@media (hover: hover) {
  .ab-row:hover .ab-row-title,
  .ab-row:focus-within .ab-row-title {
    text-overflow: clip;
  }
}

.ab-row-folder {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
}

.ab-row-folder-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ab-row-archived .ab-row-title,
.ab-row-archived .ab-row-folder-text {
  color: var(--dsw-alias-label-caption);
}

.ab-empty {
  padding: 18px 8px;
  font-size: 12.5px;
  color: var(--dsw-alias-label-tertiary);
}

/* Trailing row cell: the pinned marker at rest, the pin/archive affordances on
   hover or keyboard focus. */
.ab-row-tail {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 18px;
}

.ab-pin-mark {
  display: inline-flex;
  align-items: center;
  color: var(--dsw-alias-label-tertiary);
}

.ab-row-actions {
  display: none;
  align-items: center;
  gap: 2px;
}

.ab-row:hover .ab-row-actions,
.ab-row:focus-within .ab-row-actions {
  display: inline-flex;
}

.ab-row:hover .ab-pin-mark,
.ab-row:focus-within .ab-pin-mark {
  display: none;
}

.ab-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.ab-icon-button:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.ab-icon-button:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, currentColor);
  outline-offset: -1px;
}

/* Status copy for assistive tech: the dots themselves are decorative. */
.ab-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: no-preference) {
  .ab-panel { animation: ab-panel-in 120ms var(--ds-ease-in-out, ease-out); }
}

@keyframes ab-panel-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
`;
var PLUGIN_ID = "dsh-activity-bell";
var installed;
function injectStyles() {
  if (installed !== void 0 && installed.isConnected) return installed;
  const style = document.createElement("style");
  style.setAttribute("data-plugin", PLUGIN_ID);
  style.textContent = CSS;
  document.head.appendChild(style);
  installed = style;
  return style;
}
function removeStyles() {
  if (installed === void 0) return;
  installed.remove();
  installed = void 0;
}

// src/client/index.ts
var NS = "activity-bell";
var inject = ["slots", "locale", "sessions", "workspaces", "uiSession", "uiWorkspace"];
function apply(ctx) {
  ctx.effect(() => {
    const style = injectStyles();
    return () => {
      style.remove();
      removeStyles();
    };
  }, "activity-bell: styles");
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "activity-bell: dictionaries");
  const sessionsService = ctx.get("sessions");
  const sessions = sessionsService.list;
  const statuses = ctx.uiSession.sessionStatus;
  const workspaces = ctx.get("workspaces").list;
  ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
    name: "sidebar.footer.action",
    id: "activity-bell",
    order: 900,
    locale: NS,
    inject: () => ({
      openSession: (sessionId) => {
        ctx.uiWorkspace.openSession(sessionId);
      },
      pinSession: (sessionId) => ctx.uiWorkspace.pinSession(sessionId),
      unpinSession: (sessionId) => ctx.uiWorkspace.unpinSession(sessionId),
      archiveSession: (sessionId) => ctx.uiWorkspace.archiveSession(sessionId),
      unarchiveSession: (sessionId) => ctx.uiWorkspace.unarchiveSession(sessionId),
      renameSession: async (sessionId, title2) => {
        const result = await sessionsService.using(sessionId, { source: "workspaceOperation" }, (reference) => reference.binding.session.rename(title2));
        if (!result.ok) throw new Error(result.error && result.error.message ? result.error.message : "rename failed");
        return result.value;
      },
      sessions,
      statuses,
      workspaces
    })
  }, ActivityBell));
}
//# sourceMappingURL=client.js.map
    return module.exports;
  }
});

//# sourceMappingURL=client.js.map