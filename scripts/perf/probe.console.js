/*
 * probe.console.js —— 活动铃铛性能采样片段（路线 C′，人工点击 + 控制台采集）
 *
 * 用法：在已登录的桌面窗口里打开 DevTools Console，整段粘贴回车，按右下角提示点 30 次。
 * 结束时会打印 JSON 并把同一份文本放进一个可选中的 textarea，贴回给编码 agent 即可。
 *
 * 边界：不读应用内部状态、不发网络请求、不写 storage、不改应用数据；
 *       只读 DOM 与 Performance API，点击行为与用户手点完全一致。
 */
(() => {
  if (window.__bellPerfProbe) { console.warn('[bell-perf] 已有一份在跑，先执行 window.__bellPerfProbe.stop()'); return; }

  const TOTAL = 30;          // 有效样本目标
  const SETTLE_MS = 3000;    // 单次点击后等待 current 行迁移的上限
  const SPREAD = 6;          // 在活动列表前 N 行之间轮流点，保证是真的「切换」

  const samples = [];
  const discards = [];
  const longtasks = [];
  const heapAt = {};
  const domAt = {};
  let attempts = 0;
  let step = -1;
  let pending = null;
  let stopped = false;
  let startedAt = Date.now();

  const panel = () => document.querySelector('.ab-panel');
  const rows = () => Array.from(document.querySelectorAll('.ab-panel .ab-row'));
  const currentIndex = () => rows().findIndex((r) => r.classList.contains('ab-row-current'));
  const spread = () => Math.min(SPREAD, Math.max(2, rows().length));
  // 永远下一步点「不是当前会话」的那一行，否则等于没切换。
  function nextStep(from) {
    const n = spread();
    const cur = currentIndex();
    for (let i = 1; i <= n; i++) {
      const k = (((from + i) % n) + n) % n;
      if (k !== cur) return k;
    }
    return from;
  }
  const domNodes = () => document.querySelectorAll('[data-activity-bell-host], [data-activity-bell-host] *').length;
  const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : null);

  function rowTitle(i) {
    const r = rows()[i];
    if (!r) return '(空)';
    const t = r.querySelector('.ab-row-title');
    return t ? t.textContent.trim().slice(0, 24) : '(无标题)';
  }

  // ---- HUD ----------------------------------------------------------------
  const hud = document.createElement('div');
  hud.style.cssText = [
    'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483000', 'max-width:320px',
    'padding:10px 12px', 'border-radius:10px', 'background:#141416', 'border:1px solid #353638',
    'color:#ebebf5', 'font:12px/1.5 ui-monospace,Consolas,monospace', 'box-shadow:0 8px 24px rgba(0,0,0,.4)',
  ].join(';');
  document.body.appendChild(hud);

  function render(sub) {
    const open = panel() !== null;
    const cur = currentIndex();
    hud.innerHTML = '';
    const line = (text, color) => {
      const d = document.createElement('div');
      d.textContent = text;
      if (color) d.style.color = color;
      hud.appendChild(d);
      return d;
    };
    const head = document.createElement('div');
    head.textContent = '活动铃铛采样 · ' + samples.length + '/' + TOTAL;
    head.style.cssText = 'font-weight:600;margin-bottom:6px'
    hud.appendChild(head);
    if (!open) line('① 先点铃铛，打开活动列表', '#f5a524');
    else line('应点第 ' + (step + 1) + ' 行：' + rowTitle(step), '#7aafff');
    line('当前高亮行 = ' + (cur < 0 ? '无' : '#' + (cur + 1)) + '　已丢弃 ' + discards.length);
    if (sub) line(sub.text, sub.ok ? '#4ade80' : '#f87171');
    line('DOM ' + domNodes() + '　heap ' + (heap() === null ? 'n/a' : Math.round(heap() / 1048576) + 'MB'), '#979da6');
    const btn = document.createElement('button');
    btn.textContent = '结束并导出 JSON';
    btn.style.cssText = 'margin-top:8px;padding:4px 8px;border-radius:6px;border:1px solid #353638;background:#232324;color:#ebebf5;cursor:pointer';
    btn.onclick = () => stop('manual');
    hud.appendChild(btn);
  }

  // ---- 采集 ---------------------------------------------------------------
  const events = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.name !== 'pointerup' && e.name !== 'click') continue;
      events.push({
        name: e.name,
        at: Math.round(e.startTime),
        inputDelay: +(e.processingStart - e.startTime).toFixed(2),
        handler: +(e.processingEnd - e.processingStart).toFixed(2),
        presentation: +(typeof e.presentationDelay === 'number'
          ? e.presentationDelay
          : e.duration - (e.processingEnd - e.startTime)).toFixed(2),
      });
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: false });

  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longtasks.push({ at: Math.round(e.startTime), dur: Math.round(e.duration) });
  }).observe({ type: 'longtask', buffered: false });

  function onDown(ev) {
    if (stopped || panel() === null) return;
    const row = ev.target instanceof Element ? ev.target.closest('.ab-panel .ab-row') : null;
    if (row === null) return;
    const index = rows().indexOf(row);
    if (index !== step) {
      discards.push({ reason: 'clicked-wrong-row', expected: step, clicked: index, at: Date.now() - startedAt });
      render({ ok: false, text: '✗ 点错行：应点第 ' + (step + 1) + ' 行' });
      pending = null;
      return;
    }
    attempts += 1;
    pending = { index, startedAt: performance.now(), before: currentIndex(), eventsFrom: events.length };
    pollForSwitch();
  }

  // 轮询到高亮真的迁移为止：switchObservedMs 必须是观测值，不是固定等待。
  let poller = 0;
  function pollForSwitch() {
    cancelAnimationFrame(poller);
    const tick = () => {
      if (pending === null) return;
      if (currentIndex() === pending.index) { settle(true); return; }
      if (performance.now() - pending.startedAt > SETTLE_MS) { settle(false); return; }
      poller = requestAnimationFrame(tick);
    };
    poller = requestAnimationFrame(tick);
  }

  function settle(observed) {
    if (pending === null) return;
    const job = pending;
    pending = null;
    cancelAnimationFrame(poller);
    const after = currentIndex();
    const switched = observed === true && after === job.index && after !== job.before;
    const slice = events.slice(job.eventsFrom);
    if (!switched) {
      if (job.before === job.index) {
        step = nextStep(job.index);
        discards.push({ reason: 'clicked-current-row', index: job.index, at: Date.now() - startedAt });
        render({ ok: false, text: '这一行已经是当前会话，改点第 ' + (step + 1) + ' 行' });
      } else {
        discards.push({ reason: 'no-switch-observed', index: job.index, after, at: Date.now() - startedAt });
        render({ ok: false, text: '✗ 未观察到切换，重做这一步' });
      }
      return;
    }
    const ev = slice.find((e) => e.name === 'click') ?? slice[0] ?? null;
    samples.push({
      n: samples.length + 1,
      row: job.index,
      title: rowTitle(job.index),
      inputDelay: ev ? ev.inputDelay : null,
      handler: ev ? ev.handler : null,
      presentation: ev ? ev.presentation : null,
      switchObservedMs: +(performance.now() - job.startedAt).toFixed(1),
      dom: domNodes(),
      heap: heap(),
    });
    step = nextStep(job.index);
    render({ ok: true, text: '✓ ' + samples.length + '/' + TOTAL });
    if (samples.length === TOTAL) stop('complete');
  }

  function stop(reason) {
    if (stopped) return;
    stopped = true;
    clearInterval(pulse);
    cancelAnimationFrame(poller);
    pending = null;
    document.removeEventListener('pointerdown', onDown, true);
    const report = {
      version: 1,
      reason,
      startedAt: new Date(startedAt).toISOString(),
      durationMs: Date.now() - startedAt,
      viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
      attempts,
      valid: samples.length,
      discards,
      samples,
      dom: domAt,
      heap: heapAt,
      longtasks,
    };
    const text = JSON.stringify(report, null, 2);
    console.log('[bell-perf] ' + text);
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;left:16px;bottom:16px;width:420px;height:200px;z-index:2147483000;background:#141416;color:#ebebf5;border:1px solid #353638;border-radius:8px;font:11px/1.4 ui-monospace,monospace;padding:8px';
    document.body.appendChild(box);
    box.focus();
    box.select();
    hud.remove();
    window.__bellPerfProbe = null;
  }

  // ---- 启动 ---------------------------------------------------------------
  domAt.start = domNodes();
  heapAt.start = heap();
  document.addEventListener('pointerdown', onDown, true);
  const pulse = setInterval(() => {
    if (stopped) return;
    domAt.last = domNodes();
    heapAt.last = heap();
  }, 5000);
  window.__bellPerfProbe = { stop, get samples() { return samples; }, get discards() { return discards; }, get step() { return step; } };
  step = nextStep(-1);
  render(null);
  console.log('[bell-perf] 已就绪：先点铃铛打开活动列表，然后按右下角提示点 ' + TOTAL + ' 次（每次等 ✓ 再点下一次）。');
})();
