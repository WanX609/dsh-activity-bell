# dsh-activity-bell（个人 fork）

> **这是 [minivv/dsh-activity-bell](https://github.com/minivv/dsh-activity-bell)（MIT）的个人修改版，不是上游项目本身。**
> 上游原版请点上面的链接。本仓库的差异集中在观感与侧栏集成方式，逐条记录在 [PATCHES.md](./PATCHES.md)，
> git 历史里也能逐次回看（含中途改错又回退的那次）。

## 相对上游的改动

1. **角标配色与尺寸**：错误红 → 业务蓝 `--dsw-alias-state-business-primary`（暗色主题下 `rgb(122,170,255)`），
   圆点整体缩小一档（16px → 14px，字号 10 → 9px，描边环 2 → 1.5px）。
2. **列表替换方式**：不再用绝对定位覆盖层，改为 portal 宿主进入官方 `listArea` 的正常流，
   用 JS 类名隐藏官方 `treeBody`；滚动统一交给官方的内侧滚动容器（`data-sidebar-list-area`），
   打开/关闭时保存并恢复 `listArea` 与外层 `scrollTop`。这样不会被侧栏滚动带走、也不会出现两层列表交叠。
3. **切换会话的手感**：点行后**留在活动列表**（不自动收起）；切换瞬间冻结已提交的快照（180ms），
   面板 JSX 用 `useMemo` 复用，避免 store 抖动时整份列表反复重绘。
4. **未读完成点**：官方绿改为同一业务蓝，尺寸 8px → 10px（标记列 12px 内仍居中）。
5. **正在看的会话跑完不记未读**：`nextPending` 收到「运行中 → 结束」时先看 `mainView`（就是官方 `UiSession.isMain` 用的同一个字段），
   你正打开着它就不入未读集合，已有标记也顺手删掉；官方 `sessionStatus.completionUnread` 本来就有这条豁免，插件这份记账补齐后两边一致。
6. **渲染开销**：行组件 `React.memo` + 字段级比较；注入回调（`openSession`/`pinSession`/…）放进 ref 保持稳定，
   否则 slot 的 `inject()` 每次渲染都新建回调，memo 永远不命中。
7. **跟随官方的归档筛选**。活动列表面板内没有额外的筛选控件：它读的是工作区列表自己那份设置（`localStorage` 里带版本号的 `dsh.workspace.view.v*` 快照），所以官方那个"筛选会话"菜单选了什么，活动列表就显示什么。归档行的标题和文件夹名用淡色显示，点击会弹出和原版完全一样的告警 toast（共享 Toast 组件与原版文案），悬停行尾可取消归档。铃铛角标始终统计所有未归档的未读完成会话，与筛选无关。

## 已知行为

- 提示复用宿主的 `Toast` 组件，中英文文案由插件本地维护：宿主升级后需要核对文案与 `IconWarningOutlineRegular` 导出。
- 活动列表跟随官方的归档筛选，但官方写的是本地存储快照，同一文档内的写入不会触发事件，因此活动列表在面板打开期间每 500ms 采样一次：官方菜单改完之后最多 500ms 才反映过来。活动列表自身从不会写这份快照。
- 搜索、筛选和添加工作区按钮照常打开各自的界面，活动列表仍保留。再次点击铃铛、按 `Esc` 或在搜索框输入非空白内容会关闭活动列表，清空搜索框后列表保持关闭。
- 官方会在展开搜索时隐藏头部操作区和铃铛，此时可按 `Esc` 或输入内容退出活动列表。

## 安装（本地路径，非 npm 发布版）

本 fork 以 `link:` 依赖装进 profile，不发布到 npm：

```bash
dsh plugin --profile desktop add "link:/path/to/dsh-activity-bell"
```

注意：`desktop` profile 由 Electron 应用独占管理，`dsh plugin --profile desktop` 会被 CLI 直接拒绝；
实际要走桌面端自己的 CLI 通道（`ELECTRON_RUN_AS_NODE=1` + `resources/app/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js`）。
其他 profile（如 `web`）可直接用上面的命令。

---

<details>
<summary>以下是上游 README 原文（描述的是官方版行为，配色/交互以本 fork 的改动为准）</summary>

# dsh-activity-bell

[![npm](https://img.shields.io/npm/v/dsh-activity-bell)](https://www.npmjs.com/package/dsh-activity-bell)
[![npm downloads](https://img.shields.io/npm/dm/dsh-activity-bell)](https://www.npmjs.com/package/dsh-activity-bell)
[![license](https://img.shields.io/npm/l/dsh-activity-bell)](./LICENSE)
[![DeepSeek Harness plugin](https://img.shields.io/badge/DSH-plugin-4f46e5)](https://github.com/deepseek-ai/deepseek-harness)
<!-- dsh-recommend 的「精选认证」徽章是人工精选才发放的，等 zp-home/dsh-recommend 收录
     出 data/badges/minivv__dsh-activity-bell.certified.json 后启用这一行：
[![dsh-recommend](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fzp-home%2Fdsh-recommend%2Fmain%2Fdata%2Fbadges%2Fminivv__dsh-activity-bell.certified.json)](https://github.com/zp-home/dsh-recommend)
-->

**给 DSH 侧边栏加一个「活动」铃铛：哪个会话跑完了，铃铛上就有红色数字；点一下，就把左边的列表从「按文件夹分组」换成「按最近结束排序」。**

同时开好几个会话、又跑去干别的的时候，你没法盯着每一个。这个铃铛就负责告诉你：**哪个跑完了、还有几个没看过。**

![活动列表](assets/activity-list.png)

## 它做了什么

- **角标**：有会话跑完、你还没看过时，铃铛右上角出现红色数字（就是没看的个数）。
- **点铃铛**：铃铛亮起来，侧边栏列表换成「最近活动」—— 按天分组（今天 / 昨天 / 星期几 / 具体日期），最近结束的排最上面，每行是会话标题 + 所属文件夹；跑完还没看的，行首带**绿点**。
- **再点一次**（或按 `Esc`）：回到原来的工作区 / 会话列表。
- **点某一行**：直接打开那个会话；打开后它的绿点和角标数字就减掉。
- **当前打开的会话**：在活动列表里带灰色底，一眼看出自己在哪。
- **鼠标移到某一行**：和官方列表一样出现「置顶 / 归档」按钮；标题太长会慢慢滚动显示完整内容。

![铃铛与角标](assets/bell-badge.png)

深色主题下同样可用：

![深色主题](assets/dark-theme.png)

## 安装

### npm（推荐）

```bash
dsh plugin --profile web add dsh-activity-bell
```

装完重启 `web` profile；页面开着的话刷新一下即可。

> 兼容性：dsh `0.1.x`（含 0.1.7-rc）与 `0.2.0-rc.1` 起的 0.2.x 都可以用。

### DSH 插件市场

在「设置 → 插件市场」里搜索 **activity bell**，或者看 [DSH 插件市场](https://github.com/dsh-market/dsh-market) / [1024 Store](https://deepseek1024.com/)（条目 `minivv/dsh-activity-bell`）。

### GitHub

```bash
dsh plugin --profile web add github:minivv/dsh-activity-bell
```

仓库里带了构建产物（`lib/`），Git 安装不需要额外跑构建脚本。

### 本地目录

```bash
dsh plugin --profile web add /path/to/dsh-activity-bell
```

## 怎么用

1. 照常干活：在某个会话里发任务，然后切去看别的会话。
2. 任务跑完，铃铛上出现红色数字。
3. 点铃铛看是哪些跑完了（绿点 = 还没看过），点那一行就打开它。
4. 想回去按文件夹找会话，再点一次铃铛（或按 `Esc`）。

## 什么时候算「没看过」，什么时候清掉

- **算没看过**：会话从「运行中」变成「结束」，而它**不是你正打开着的那条**，就记一次。
- **不算**：你正看着的那条会话跑完了不记未读——铃铛不亮、行首也不点蓝点（和官方 `sessionStatus` 的 `isMain` 豁免一致）。
- **清掉**：你打开了这个会话（在哪个列表点开都算）、它又开始跑、或者它从列表里消失了。

## 和官方列表保持一致的地方

活动列表接管的是同一个位置，所以这些行为都和官方列表一样：

- 行宽、圆角、鼠标移上去的灰底。行宽是**打开时实测官方行的盒子**得来的，换主题、换皮肤、官方调整内边距都会自动跟上。
- 标题过长的滚动显示、行尾的「置顶 / 归档」按钮、置顶行末尾的图钉标记。
- 可见范围：空白「新会话」占位、子代理来源的会话、已归档会话都不显示。

## 已知限制

- **侧边栏折叠成 56px 轨道时看不到铃铛**：那个位置的角标已被官方的「桌面更新提示」占用，插件抢不过来，所以轨道模式下没有未读数。
- **未读不跨刷新保存**：和官方一样，刷新页面后重新开始计数。
- 活动列表里提供置顶、归档、打开会话。重命名 / 分叉仍在原来的工作区列表里 —— 官方没有把这两个操作开放给其它插件。

## 开发

```sh
npm install
npm run verify   # typecheck + build + 35 个测试
```

源码结构：

- `src/activity-model.ts` —— 纯函数：从会话、会话状态、工作区三个快照算出「按天分组的活动列表」。
- `src/client/anchors.ts` —— 找到侧边栏列表的位置并挂载界面（官方没有在搜索按钮旁留扩展位，所以铃铛是挂到 DOM 上的）。
- `src/client/ActivityBell.tsx` —— 铃铛按钮 + 活动列表，以及未读的记账。
- `src/client/completions.ts` —— 监听「运行中 → 结束」，维护未读集合。

## English

A sidebar activity bell for the DeepSeek Harness Web UI:

- **Badge** — a session that finishes raises a red count on the bell.
- **Click** — the sidebar list switches from workspace grouping to a day-grouped activity list, newest first, with a green dot on completions you have not opened yet.
- **Click again** (or `Esc`) — back to the workspace list. Rows keep the shipped affordances (pin, archive, hover title reveal), and the session you have open shows the shipped selected fill.

```sh
dsh plugin --profile web add dsh-activity-bell
```

## 相关插件

- **[dsh-agent-skills](https://github.com/minivv/dsh-agent-skills)** —— 在 DSH 设置页里浏览、启停和管理本地 Agent Skills（Claude Code / Codex / Gemini CLI 等技能目录）。

## 链接

- [GitHub](https://github.com/minivv/dsh-activity-bell)
- [npm](https://www.npmjs.com/package/dsh-activity-bell)
- [WeiSpot](https://weispot.vercel.app/projects/dsh-activity-bell)
- [DSH 插件市场](https://github.com/dsh-market/dsh-market)
</details>
