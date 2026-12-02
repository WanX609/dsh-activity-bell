# 本 fork 相对上游 dsh-activity-bell 的改动

上游：https://github.com/minivv/dsh-activity-bell （npm `dsh-activity-bell@0.1.2`）
本目录：`D:\dsh_newli\plugins\dsh-activity-bell`，以 `file:` 依赖装进 desktop profile，
所以改动不会被 `pnpm`/`dsh plugin` 的更新覆盖，但升级上游后需要重新打下面的补丁。

## 补丁（只改 `lib/client.js` 里的 `.ab-badge` 规则）

1. 角标底色由「错误红」改为「业务蓝」，即暗色主题下侧边栏选中项的那个蓝色
   （`--dsw-alias-state-business-primary` → `--dsw-static-deepseek-400` = rgb(122,170,255)）：
   ```diff
   -  background: var(--dsw-alias-state-error-primary, #e5484d);
   +  background: var(--dsw-alias-state-business-primary, #4176e6);
   ```
2. 圆点整体缩小约 12%（16px → 14px），圆角、内边距、字号、描边、偏移同步收一档：
   ```diff
   -  top: -2px;
   -  inset-inline-end: -3px;
   -  min-width: 16px;
   -  height: 16px;
   -  padding: 0 4px;
   -  border-radius: 8px;
   -  border: 2px solid var(--dsw-specific-sidebar-fill, transparent);
   -  font-size: 10px;
   +  top: -1px;
   +  inset-inline-end: -2px;
   +  min-width: 14px;
   +  height: 14px;
   +  padding: 0 3px;
   +  border-radius: 7px;
   +  border: 1.5px solid var(--dsw-specific-sidebar-fill, transparent);
   +  font-size: 9px;
   ```

数字颜色沿用 `--dsw-alias-label-primary-inverted`（暗色主题下是深墨，配亮蓝底可读；
亮色主题下是白字配深蓝底 `#4176e6`，同样可读）。

## 重新打补丁

解包上游新版本后，用 `grep -n "ab-badge" lib/client.js` 找到 `.ab-badge { ... }` 规则，
把上面两处按同样方式改掉即可；其余文件保持上游原样，便于用 `diff -r` 对账。
## 补丁 3：架构切换——不再用定位覆盖层，改成「替换 listArea 里的内容」

背景：`GAkraW_listArea`（带 `data-sidebar-list-area`）是 DSH 官方注册的内侧滚动容器，
而 `wtg9ga_scrollArea` 是外层滚动容器；官方还有一套 `scroll-handoff` 逻辑，会在 wheel 时用 JS
直接写两者的 `scrollTop`。原来插件用 `position:absolute; inset:0` 的覆盖层，没有处理
`listArea.scrollTop`，于是列表滚到中段时覆盖层内容跟着内容一起偏、面板底部被外层裁掉；
同时覆盖层自带第三个滚动容器，与官方的两根滚动条叠在一起。

改法（三处，全部不依赖任何量测）：

1. `useHosts` 的挂载 effect：宿主进入正常流，并保存/恢复两个滚动位置
```js
const listArea = anchors.listArea;
const outerScroller = listArea.closest('[class*="_scrollArea"]');
const savedListTop = listArea.scrollTop;
const savedOuterTop = outerScroller?.scrollTop ?? 0;
const panel = mountContainer(listArea, null, "ab-panel-host");
// cleanup：panel.remove(); 之后恢复 listArea.scrollTop / outerScroller.scrollTop
```

2. 打开时把官方的内侧滚动容器复位到顶部（活动内容已提交后）
```js
if (!active || !listArea || panelHost?.parentElement !== listArea) return;
listArea.scrollTop = 0;
```

3. 内容提交后才隐藏官方树（用 JS 切类名，不用 `:has()`），宿主回到正常流，滚动统一交给 `listArea`
```js
// 活动内容已提交（panelHost 已在 listArea 内）后：
listArea.classList.add("ab-bell-panel-open");
listArea.scrollTop = 0;
// 清理时（且要在恢复 scrollTop 之前）：
listArea.classList.remove("ab-bell-panel-open");
```
```css
.ab-bell-panel-open > [class*="_treeBody"] { display: none !important; }
[data-sidebar-list-area] > .ab-panel-host { position: static; inset: auto; z-index: auto; display: block; height: auto;
  pointer-events: auto; --ab-panel-pad-left: 0px; --ab-panel-pad-right: 0px; }
[data-sidebar-list-area] > .ab-panel-host > .ab-panel { display: block; height: auto; }
[data-sidebar-list-area] .ab-panel-scroll { display: block; flex: none; height: auto; overflow: visible; overscroll-behavior: auto; }
```

同时回退掉的旧做法（都已删除，别再捡回来）：
- 面板高度 clamp（`getBoundingClientRect` + `scale = rect.height/offsetHeight` + 祖先裁剪求交 + scroll/resize/ResizeObserver）；
- 右侧 gutter 补偿 `panel.style.right = -gutter`；
- 对被覆盖兄弟节点写 `inert` / `visibility: hidden`；
- 外层滚动锁 `ab-bell-scroll-locked`（`overflow-y:hidden !important` + `scrollbar-width:none !important`）；
- 挂载时的 `applyRowInset(panel, measureRowInset(listArea))`（正常流已在官方内容区里，行内边距由活动行 CSS 负责）。

保留：铃铛、`createPortal`、活动行 JSX、分组标题 `sticky`、`anchors?.listArea?.contains(target)` 的点击范围修复。

验收（puppeteer，zoom 1.1，窗口 700）：打开后宿主 `position: static`、高度 1866（自然高度）、
`treeBody` 为 `display: none`、`listArea.scrollTop` 归零、`scrollHeight 1696 / clientHeight 401`、
`.ab-panel-scroll` 为 `overflow: visible`（不再有第三个滚动区）、首分组「今天」、26 行；
把 `listArea.scrollTop` 设到 max=1295 时最后一行仍在座位框内；关闭后宿主移除、`treeBody` 恢复 `flex`、
`listArea.scrollTop` 回到打开前的 120、无 JS 报错。
### 为什么不用 `:has()`

最初写成 `[data-sidebar-list-area]:has(> .ab-panel-host > .ab-panel) > [class*="_treeBody"]`。实测不是卡顿主因
（热点击 22ms vs 类名 23ms），但 `:has()` 里带后代组合器会让侧栏每次 DOM 变动都要重新求值，属于纯损失，
所以改成 JS 切类名（O(1)）。

### 顺序坑（已修）

关闭时必须先 `panel.remove()` + 移除 `ab-bell-panel-open`（官方树回到布局），**再**写回 `listArea.scrollTop`；
否则树还是 `display:none`、滚动范围为空，还原值会被浏览器夹成 0。这条修复放在 `useHosts` 的 cleanup 里，
因为它的 cleanup 比 `ActivityBell` 自己的 effect cleanup 先执行。

### 实测（puppeteer，zoom 1.1，无头 Chrome）

- 打开：`ab-bell-panel-open` 在、官方树 `display:none`、`listArea.scrollTop` 归零、26 行、首分组「今天」；
- 关闭：类名移除、官方树 `flex`、`listArea.scrollTop` 还原到 90（打开前的值）、宿主移除；
- 点活动行切换会话：**冷会话**首次约 330–700ms 长任务（对话内容挂载，与应用官方列表点击同源，与选择器写法无关）；
  同一行再点（热）约 22–23ms。
## 补丁 6：点击行切换会话的渲染开销

三处改动（都不改行为，只降开销）：

1. 活动行 memo 化。`ActivityRowItemMemo = React.memo(ActivityRowItem, sameRowProps)`，比较 `t`、三个回调，
   以及 row 的 `id/title/folder/updatedAt/unread/running/pending/pinned/current`。
2. 回调必须真正稳定，否则 memo 永远不命中：slot 的 `inject()` 每次渲染都会新建 `openSession`/`pinSession`/
   `unpinSession`/`archiveSession`，所以把这些动作和 `t` 放进 `actions` ref，`togglePin`/`archive` 的依赖数组清空
   （`archive` 只依赖 `showNotice`），`openRow` 只依赖 `acknowledge`。
3. 点行时先 `openSession`（紧急更新），再把 `acknowledge`（清未读点，纯外观）包进 `React.startTransition`，
   避免整份列表的重渲染挡住会话切换那一帧。

实测（puppeteer，zoom 1.1，无头 Chrome，窗口 1100x700）：

- 同一行连点（会话已热、无对话挂载）：约 20ms，与官方列表点击同量级；
- 真正在两个会话间切换：200–350ms，长任务集中在对话挂载，两条路径都如此；
- 「活动列表 vs 官方列表」的差值在多轮里落在 40–100ms 区间，但样本噪声大（有一批官方侧点击根本没触发切换，
  测得 32ms 为无效数据），因此不把这 40–100ms 当作定论。插件自身可归因的开销是 10–20ms 量级。

如果要求「和官方列表完全一致」，唯一的结构性办法是点行后关闭活动列表（`setActive(false)`），
让侧栏立刻回到官方列表、我们的子树卸载——这是行为变更，未实施。
## 补丁 7：点行留在活动列表 + 冻结已提交快照（替代 useDeferredValue）

需求：点另一个会话要**留在活动列表这个层级**连续跳转，不能自动收起面板；同时点击手感要和官方列表一致。

诊断（Event Timing，真实鼠标点击，每种列表 6 次，zoom 1.1，1100x700）：

| | duration 中位 | inputDelay | 事件处理 | 事件处理最大值 | presentationDelay |
|---|---|---|---|---|---|
| 活动列表（改前，useDeferredValue） | 264ms | 3.2ms | 0.4ms | 79.6ms | 260ms |
| 官方列表基线 | 352ms | 3.1ms | 0.4ms | 0.3ms | 349ms |
| 活动列表（改后，冻结快照） | 232ms | 2.2ms | 0.2ms | 46.8ms | 229.6ms |
| 官方列表基线（同日复测） | 224ms | 1.9ms | 0.2ms | 0.3ms | 222ms |

结论：点击链路里插件的事件处理只有 0.2–0.4ms，真正的等待是 presentationDelay（对话内容挂载，两条路径一致）；
唯一异常是「打开面板后第一次点击」的处理耗时（79.6ms → 46.8ms）。

改法：
1. 用「冻结已提交快照」替换 `useDeferredValue(groups)`：
   - 新增 `frozenView` 状态与 `thawTimer`；`view` 的 `useMemo` 第一行 `if (frozenView !== null) return frozenView;`；
   - `view` 里同时带上 `now`（分组标题要用），解构为 `groupsNow`；
   - `committedView` ref 在 layout effect 里保存上一份已提交的 view；
   - 面板 inert（!active）时清空冻结。
2. `openRow`：先 `setFrozenView(committedView.current)` 冻结列表，再 `openSession(sessionId)` + `acknowledge(sessionId)`，
   180ms 后 `setFrozenView(null)` 解冻一次读取最新数据。这样切换期间列表完全不动（current 标记、未读点都不闪），
   解冻时一次更新到位。
3. 面板 JSX 提前到 `if (hosts.bell === null) return null;` 之前，并用 `useMemo` 包住（依赖 `notice/groups/groupsNow/t/openRow/togglePin/archive`），
   冻结期间同一份元素树被复用，不再重建 26 行 + 12 个分组标题。

功能验证：点击后 60ms 时 current 标记尚未移动（冻结生效），1.2s 后目标行变成 current、面板仍打开、aria-pressed 仍为 true；
关闭后面板卸载、类名移除、官方树回到 flex、listArea.scrollTop 还原；无 JS 报错。

代价：解冻前的 180ms 内新状态不显示（点完立刻再看列表，排序/未读点最多晚 180ms 到位）。
> 版本管理：本目录已初始化 git 仓库（remote `upstream` = https://github.com/minivv/dsh-activity-bell.git）。
> 初始提交是「0.1.2 + 本地补丁」的当前状态；之后每次改这里都提交一次，升级上游时先 `git fetch upstream`，
> 再用 `git diff upstream/main -- lib/client.js` 对账。

## 补丁 8：会话完成后的未读点改蓝色（运行中转圈保持原样）

需求：会话跑完、还没看过时行首的那个绿点，要改成和铃铛角标一致的业务蓝；「运行中」的灰色转圈不动。

原实现：`RowMark` 里 `row.unread` → `StateDot state="done"`，官方 CSS 是
`._dot_[data-state=done]{color:var(--dsw-alias-state-success-primary)}`，点本身 `background: currentColor`，所以是绿点。

改法（只加一条 CSS；上一轮误改的运行中转圈已回退）：
```css
/* The dot paints its background from currentColor. */
.ab-row-mark [data-state="done"] {
  color: var(--dsw-alias-state-business-primary, rgb(122, 170, 255));
}
```

用属性选择器而不是官方哈希类名（`_dot_1i3xo_2`），官方换版本时哈希会变、属性不会。

验证：运行中转圈 computed color 回到 `rgb(173,178,184)`（回退成功）；当前没有未读行，用同结构的合成节点验证规则命中——
`[data-state="done"]` 的 computed color 为 `rgb(122, 170, 255)`。等下次有会话跑完即可看到蓝点。
## 补丁 9：点上方导航不再收起活动列表

症状：活动列表打开时，点侧栏上方的「插件 / Skill MCP / 上下文洞察 / Purge / 使用统计 / 记忆系统 / 更多」，
活动列表会立刻收起、跳回按工作区分组的列表，很突兀。

原因：原来的「点侧栏其它地方就把区域交还」规则，作用域是整个侧栏（`regionArea` 的父节点），
把上方这些**不会换掉列表**的导航按钮也算了进去。

改法（只动判定作用域）：只有区域自己的 header 才交还区域——那里的搜索框和视图选项确实会替换列表内容；
上方全局导航与活动列表无关，不再触发收起。
```js
if (bellHost?.contains(target) === true) return;
if (!header.contains(target)) return;   // 原来是 if (!sidebar.contains(target)) return;
setActive(false);
```

验证（真实实例）：打开面板 → 点「插件」→ 面板仍打开（aria-pressed 仍 true）；点 header 搜索框 → 面板收起（false）。无 JS 报错。
## 补丁 10：双击标题内联重命名

需求：官方列表里双击会话标题可以改名，活动列表里也要能改。

底层 API 与官方一致（这是关键）：官方对话框最终执行
`sessions.using(sessionId, { source: 'workspaceOperation' }, ref => ref.binding.session.rename(title))`，
我们调用的是同一条路径，因此 store 更新、官方侧栏同步、持久化都与官方一致。
差别只在 UI：官方弹 `workspace.session-rename` 对话框，我们做的是行内编辑（那个对话框由官方模块私有闭包持有，插件拿不到入口）。

实现（`lib/client.js`）：
1. `apply()` 里补 `renameSession` 注入：`ctx.get('sessions').using(id, { source: 'workspaceOperation' }, ref => ref.binding.session.rename(title))`，
   失败时抛出并落到面板的 notice（`action.renameFailed`）。
2. 行组件：标题 span 加 `onDoubleClick` → 切成 `<input class="ab-row-rename">`，自动聚焦并全选；
   回车提交、Esc 取消（用 `skipCommit` ref 防止 blur 重复提交）、失焦提交；空值或与原值相同则不提交。
3. 回调走 `actions` ref 保持引用稳定，行 memo 比较里补上 `onRename`。
4. 样式：输入框继承标题字体，下划线用业务蓝。

验证（真实鼠标事件，先移除首启浮层）：先 `clickCount:1` 再 `clickCount:2` 才会产生真双击；
输入框出现并带原标题 → 输入「改名验证AB」→ 回车：我们列表里标题变为新值、官方侧栏行同步出现新标题、
编辑器消失、面板仍打开、无 JS 报错；另一行双击后按 Esc：编辑器消失、标题不变。

## 补丁 11：正在看的会话跑完不记未读

症状：人就停在这个会话里，它一跑完铃铛照样亮「1」，行首也点出蓝点；打开铃铛再回到会话，
灯并不灭——看上去像未读没被清掉。实际是这条记录从一开始就不该产生。

根因：官方 `UiSession.observeRunning` 有主视图豁免——
`if (running) completionUnread.delete(id); else if (... && !this.isMain(sessionId)) completionUnread.add(id)`，
`isMain(id) = (retainedBy.mainView ?? 0) > 0`；`reconcileStatus` 里也把 main 的 id 从 `completionUnread` 删掉。
插件自己那份未读集合（`nextPending` 的 pending）只看「运行中 → 结束」，没有这条豁免，
于是 `buildActivityGroups` 里的 `unread = status?.completionUnread || completedSince.has(id)`
被插件这半边点亮，徽标由 `countUnread` 同样计入。

改法（只动 `lib/client.js` 的 `nextPending`）：
```diff
-    if (before?.running === true) edit().add(id);
+    if (before?.running === true) {
+      // 正在看的会话跑完不算未读（与官方 UiSession.isMain 的豁免一致）。
+      if (facts.mainView) edit().delete(id);
+      else edit().add(id);
+    }
```
`facts.mainView` 就是 `sessionFacts` 里算好的 `retainedBy.mainView > 0`，与官方 `isMain` 同一个字段；
顺手 `delete` 是为了清掉切换瞬间残留的旧标记。状态没变时 `nextPending` 末尾的等值判断会返回原集合，不触发重渲染。

验证（抽出 `nextPending` 原函数跑 7 个用例，全部通过）：
正在看着跑完→不记；后台跑完→记；跑完瞬间切进来→不记；已记后打开→清；重新开跑→清；
正在看着且有残留标记→清；会话消失→清。

## 补丁 12：减少侧栏外更新与关闭面板时的计算

**症状和根因。** 观察 document.body 可发现侧栏重建，也会接收无关聊天区的插入；同日分钟 tick 和关闭态状态更新会重建无需显示的分组。面板还有一个可合并的布局包装元素。

**改法。** 保留全页观察。具名谓词 touchesSidebar 判定变动目标是否位于侧栏内或包含侧栏；只有在原根仍连接且 header 仍属于它时才过滤无关记录。effect 依赖 [anchors]，因为回调捕获本轮 header 与 root；锚点变化后需要清理旧 observer、取消待执行 rAF 并按新根订阅。按本地日界更新日期，关闭面板时跳过分组，继续计算未读；合并面板包装元素。

**离线验证。** 侧栏外插入的 sync 由 1 降至 0，listArea 内插入仍是 1 → 1；替换 header 能重挂唯一铃铛。关闭态运行结束分组 2 → 0，同日分钟更新分组 1 → 0；打开时夹具 DOM 370 → 369，20 次开关后关闭均为 5。打开面板的 sync 为 1 → 1。两版补丁 11 均为 7/7，关闭态后台会话结束后 DOM 角标均显示 1。发布文件净增 5 行。未测端到端与真实堆。

## 补丁 13　归档筛选与面板关闭规则

**问题。** 搜索、筛选和添加工作区的头部点击都会收起面板。活动列表始终隐藏归档会话。

**改法。** 面板只在再次点击铃铛、按 Esc 或头部输入非空白内容时关闭。面板顶部始终提供独立三态归档筛选，选择存入本机。归档行淡化标题与文件夹名，点击保留未读并提示先取消归档，行尾操作可取消归档。三态共用更新时间排序和 200 行渲染上限，角标始终统计未归档完成未读。

**官方状态。** 任务书记录的 rc.3 检查显示，`ctx.slots.entries()` 只返回句柄，解析活动 store 实例的 `resolveStore` 是私有方法，插件也无法加载 store 引擎。官方 `archivedFilter` 因此没有公开读口。面板与官方工作区列表各自持有筛选偏好，选择和默认值互不同步。

**验证。** 两个发布 JS 文件均通过 `node --check`。L1 通过三态顺序与截断、归档交互、徽标口径和结构验收，数据见 [PERF.md](./PERF.md)。本补丁净增 322 行，其中源码和声明净增 110 行，L1 净增 181 行。真实桌面交互、首帧、长任务和真实堆未测。

## 补丁 14　把归档筛选移入铃铛菜单

移除活动面板顶部的三个常驻图标。右键点击已打开活动列表的铃铛，或聚焦铃铛后按 `Shift+F10`，可打开三态归档菜单。菜单复用 DSH 的 `Menu` 并锚定到原铃铛，左键仍开关活动列表。菜单打开时先用 `Esc` 关闭菜单，第二次 `Esc` 关闭活动列表。

两份发布 JS 均通过语法检查。离线夹具验证菜单按需渲染、右键和键盘入口、三态切换及角标口径，常态节点恢复为 5／369。实际桌面交互留待人工验收。

## 补丁 15　改为读取官方的归档筛选快照

**问题。** 补丁 14 把三态归档筛选藏进铃铛的右键菜单，但那仍是插件自己的一份状态：官方那个"筛选会话"菜单怎么点，活动列表都不动。用户要的是"同一个按钮管两个视图"，不是"两个视图各有一个按钮"。

**改法。** 删掉插件自有的存储键、三态常量表、右键菜单与五个 `filter.*` 文案。活动列表改为读官方工作区视图的持久化快照：真源是 `localStorage` 里键名匹配 `^dsh\.workspace\.view\.v(\d+)$` 的项，取版本号最大的那个，读其中的 `archivedFilter`。面板打开期间每 500ms 采样一次：先只取原始字符串，与本轮已接受的样本比较，相同就直接返回（不解析、不 setState）；变了才解析，解析出的模式再变才更新列表，关闭即停。存储本身不可读（被策略或沙箱挡住）时不采样、保留上次的模式，下一轮再试。版本不认识、键不存在、JSON 不合法、值不合法一律按 `'default'`。面板不再有任何归档控件。滚动复位放到模式提交之后，避免新列表还没落地就先跳动。

提示改为复用宿主共享的 `Toast`（告警图标 + 原版文案），替掉面板里那行红字：归档行被拒时看到的，和正常视图里点归档会话完全一致；归档/取消归档/重命名失败也走同一个渠道，`.ab-panel-notice` 及其样式随之删除。

**依据。** 运行时 store 引擎的 `defineStore(spec).create()` 在 root scope 下把 `spec.persist` 原样当键（无前后缀），状态变化时 `subscribe` 里 `localStorage.setItem(key, JSON.stringify(state))`，启动时 `getItem` 回灌；键名来自官方包的 `persist: 'dsh.workspace.view.v5'`。同一文档内的写入不触发 `storage` 事件，官方也没有暴露变更通知，所以只能采样——这是不碰私有字段、不反推 DOM 的唯一路子。插件只读不写这份快照。

**验证。** 两个发布 JS 均通过 `node --check`。L1 改为直接写官方快照驱动：三态顺序与截断、非法值回落默认、存储读取抛错时保留上次模式并在恢复后跟上、归档行拒绝打开与取消归档、徽标与筛选无关、对官方键的 `setItem` 计数为 0；等待方式改为轮询目标行而非固定 sleep。节点回落到 5／369，结构指标与补丁 12/13 断言一致。真实桌面交互与真实堆未测。

**替代关系。** 补丁 13、14 的相关设计已被本补丁取代，原文保留作历史。

提示文案由插件本地维护（与官方当前措辞一致），宿主升级后需核对文案与图标导出；`Toast` 的关闭回调按 seq 绑定，旧提示到期不会清掉新提示。

点击守卫改为"屏幕上这一行说已归档，或实时归档集合里还有它"任一成立就拒绝打开，并同时解除冻结让行刷新——冻结窗口内两者可能不一致，宁可刷新也不要在"已归档"标签下跳进会话。归档按钮仍只按行上的状态决定动作，保证图标与点击同源。
