import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';

// Each file contains one manually confirmed switch. Keep the 600 ms attribution
// window identical across routes so time spent stopping the recorder is excluded.
// collectSwitch receives a caller-validated target and one interaction. The
// caller checks the target again after paint before accepting this sample.
export async function collectSwitch(page, interact) {
  const cdp = await page.createCDPSession();
  const events = [];
  cdp.on('Tracing.dataCollected', ({value}) => {
    for (const entry of value) events.push(entry);
  });
  try {
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,disabled-by-default-devtools.timeline',
      transferMode: 'ReportEvents',
    });
    try {
      await interact();
      await new Promise(resolve => setTimeout(resolve, 600));
    } finally {
      const finished = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end');
      await finished;
    }
    return attributeSwitch(events);
  } finally {
    await cdp.detach();
  }
}

export function attributeSwitch(events) {
  const complete = events.filter(e=>e.ph==='X' && Number.isFinite(e.ts) && Number.isFinite(e.dur));
  const releases = complete.filter(e=>e.name==='EventDispatch' && e.args?.data?.type==='pointerup');
  if(releases.length!==1) return {valid:false,reason:'expected exactly one pointerup',count:releases.length};
  const start=releases[0], end=start.ts+600000;
  const sameRenderer=events.filter(e=>e.pid===start.pid);
  const frames=sameRenderer.filter(e=>e.name==='DrawFrame' && e.ts>=start.ts && e.ts<=end);
  const draw=frames.reduce((min,e)=>Math.min(min,e.ts),Infinity);
  const weakDrawMs=Number.isFinite(draw)?(draw-start.ts)/1000:null;
  if(!sameRenderer.some(e=>e.ts+(e.dur??0)>=end))return {valid:false,reason:'incomplete 600ms window',weakDrawMs};
  const thread=complete.filter(e=>e.pid===start.pid && e.tid===start.tid && e.ts<end && e.ts+e.dur>start.ts);
  const calls=thread.filter(e=>e.name==='FunctionCall' && (e.args?.data?.url??'').includes('activity-bell'));
  if(!calls.length)return {valid:false,reason:'no identified plugin FunctionCall',weakDrawMs};
  const layout=thread.filter(e=>(e.name==='Layout'||e.name==='UpdateLayoutTree') &&
    calls.some(c=>e.ts<c.ts+c.dur && c.ts<e.ts+e.dur));
  const sumMs=list=>list.reduce((s,e)=>s+Math.min(end,e.ts+e.dur)-Math.max(start.ts,e.ts),0)/1000;
  const callMs=sumMs(calls), layoutMs=sumMs(layout);
  return {valid:true,calls:calls.length,callMs,layoutMs,pluginAttributableMs:callMs+layoutMs,weakDrawMs};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length<3)throw Error('node scripts/perf/trace.mjs <single-switch.json[.gz]> ...');
  for(const file of process.argv.slice(2)){
    const bytes=readFileSync(file);
    const doc=JSON.parse((bytes[0]===31 && bytes[1]===139?gunzipSync(bytes):bytes).toString('utf8').replace(/^\uFEFF/,''));
    const events=Array.isArray(doc)?doc:doc.traceEvents;
    if(!Array.isArray(events))throw Error('missing traceEvents');
    console.log(JSON.stringify({file,...attributeSwitch(events)}));
  }
}
