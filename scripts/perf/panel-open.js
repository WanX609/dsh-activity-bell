/* 从关闭状态启动，按 Console 提示亲手点击铃铛。window.bellPanelRun.stop() 可随时停止。 */
(() => {
  const bell = () => document.querySelector('.ab-bell');
  const open = () => bell()?.getAttribute('aria-pressed') === 'true';
  const panel = () => document.querySelector('[data-sidebar-list-area].ab-bell-panel-open');
  if (window.bellPanelRun || !bell() || open() || panel() || document.hidden) {
    throw Error('请保持页面可见、活动面板关闭，并先停止已有采样。');
  }
  const rows = [];
  const longtasks = [];
  const discards = [];
  const memory = {};
  let phase = 'idle', release = null, timer = 0, raf = 0, observer;
  const say = message => console.log('[bell-panel] ' + message);
  function snapshot() {
    return {t:performance.now(), heapBytes:performance.memory?.usedJSHeapSize ?? null,
      nodes:document.querySelectorAll('[data-activity-bell-host], [data-activity-bell-host] *').length,
      hosts:document.querySelectorAll('[data-activity-bell-host]').length,
      scrollTop:document.querySelector('[data-sidebar-list-area]')?.scrollTop ?? null};
  }
  function idle(expected, next) {
    phase='idle';
    const first=snapshot();
    timer=setTimeout(()=>{
      if(open()!==expected || !!panel()!==expected || document.hidden) return stop('静置状态变化');
      const second=snapshot();
      if(first.scrollTop!==second.scrollTop) return stop('静置时滚动位置变化');
      next({first,second,heapBytes:first.heapBytes===null || second.heapBytes===null ? null : Math.min(first.heapBytes,second.heapBytes)});
    },60000);
  }
  function pointerup(e) {
    if (!e.isTrusted) return;
    if (!bell()?.contains(e.target) || phase!=='ready' || e.button!==0 || !e.isPrimary) return stop('混入其他输入或提前点击');
    release={t:e.timeStamp,wasOpen:open(),pointerId:e.pointerId};
    phase='click';
    timer=setTimeout(()=>stop('未观察到对应 click'),2000);
  }
  function click(e) {
    if(!e.isTrusted) return;
    if(phase!=='click' || !bell()?.contains(e.target) || (e.pointerId>0 && e.pointerId!==release.pointerId)) return stop('点击不匹配');
    clearTimeout(timer);
    phase='paint';
    raf=requestAnimationFrame(()=>{raf=requestAnimationFrame(()=>{
      const end=performance.now(), expected=!release.wasOpen;
      if (document.hidden || !bell() || open()!==expected || !!panel()!==expected ||
          (expected && document.querySelectorAll('.ab-panel .ab-row').length<6)) return stop('状态断言失败');
      rows.push({action:expected?'open':'close',t:release.t,end,ms:end-release.t});
      if(rows.length===1) {
        say('首次打开已确认，请保持 60 秒。');
        idle(true,m=>{memory.open=m;ready();});
      } else if(rows.length===40) {
        memory.afterClicks=snapshot();say('20 轮已完成，请保持关闭 60 秒。');
        idle(false,m=>{memory.end=m;stop('complete');});
      } else ready();
    });});
  }
  function ready(){phase='ready';say('已记录 '+rows.length+'/40，请点铃铛'+(open()?'关闭':'打开')+'。');}
  function visibility(){if(document.hidden) stop('页面被隐藏');}
  function stop(reason='manual'){
    if(phase==='done')return;
    phase='done';clearTimeout(timer);cancelAnimationFrame(raf);
    document.removeEventListener('pointerup',pointerup,true);
    document.removeEventListener('click',click,true);
    document.removeEventListener('visibilitychange',visibility);
    if(observer){longtasks.push(...observer.takeRecords().map(e=>({t:e.startTime,ms:e.duration})));observer.disconnect();}
    if(reason!=='complete')discards.push({reason});
    function summary(action){
      const v=rows.filter(r=>r.action===action).map(r=>r.ms).sort((a,b)=>a-b);
      return {n:v.length,p50:v.length?v[Math.ceil(v.length*.5)-1]:null,p95:v.length?v[Math.ceil(v.length*.95)-1]:null};
    }
    const delta=(a,b)=>a==null || b==null?null:a-b;
    const report={reason,rows,discards,memory,open:summary('open'),close:summary('close'),
      heapGrowthBytes:delta(memory.end?.heapBytes,memory.start?.heapBytes),
      openMinusClosedBytes:delta(memory.open?.heapBytes,memory.start?.heapBytes),
      domDelta:delta(memory.end?.second.nodes,memory.start?.second.nodes),
      sameScroll:memory.end?.second.scrollTop===memory.start?.second.scrollTop,
      pageLongTasks:observer?longtasks.filter(e=>rows.some(r=>e.t<r.end && e.t+e.ms>r.t)):null};
    delete window.bellPanelRun;console.log('[bell-panel] '+JSON.stringify(report));
  }
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
    observer=new PerformanceObserver(list=>{longtasks.push(...list.getEntries().map(e=>({t:e.startTime,ms:e.duration})));});
    observer.observe({type:'longtask'});
  }
  document.addEventListener('pointerup',pointerup,true);document.addEventListener('click',click,true);
  document.addEventListener('visibilitychange',visibility);
  window.bellPanelRun={stop};
  say('开始基线静置，请等待 60 秒，看到点击提示后再操作。');
  idle(false,m=>{memory.start=m;ready();});
})();
