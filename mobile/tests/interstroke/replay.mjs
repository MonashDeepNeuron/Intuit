import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const tools = process.env.INTUIT_BENCH_TOOLS;
const load = createRequire(tools ? path.resolve(tools, "package.json") : import.meta.url);
const { chromium, webkit } = load("playwright-core");
const [buildFolder, resultPath, requested="chromium,webkit"] = process.argv.slice(2);
const bundle = path.resolve(buildFolder);
const origin = "http://localhost:42924";
const headlessChrome = process.env.INTUIT_BENCH_CHROME;
const mime = new Map([[".html","text/html"],[".js","text/javascript"],[".mjs","text/javascript"],[".css","text/css"],[".wasm","application/wasm"]]);

const cases = [
  { existing:0, gap:10, zoom:1, palm:false }, { existing:750, gap:10, zoom:1, palm:false },
  { existing:0, gap:20, zoom:.5, palm:true }, { existing:750, gap:20, zoom:.5, palm:true },
  { existing:0, gap:50, zoom:2.2, palm:false }, { existing:750, gap:50, zoom:2.2, palm:false },
  { existing:0, gap:100, zoom:1, palm:true }, { existing:750, gap:100, zoom:1, palm:true },
];

async function setup(page, item) {
  return page.evaluate(async ({ existing, zoom }) => {
    const svg = document.querySelector("svg:has(> [data-world])");
    const world = svg.querySelector("[data-world]");
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const paths = () => [...world.querySelectorAll('path[d]:not([d=""]):not([aria-hidden])')];
    svg.setPointerCapture = () => {}; // Constructed PointerEvents are not active hardware pointers.
    function emit(name,{id,pointerId=31,type="pen",x,y,pressure=.44,pack}) {
      const lift=name==="pointerup" || name==="pointercancel" || name==="lostpointercapture";
      const e = new PointerEvent(name, {pointerId,pointerType:type,clientX:x,clientY:y,pressure,button:name==="pointermove"?-1:0,buttons:lift?0:1,bubbles:true,cancelable:true});
      Object.defineProperty(e,"benchStroke",{value:id});
      if(pack)Object.defineProperty(e,"getCoalescedEvents",{value:()=>pack});
      svg.dispatchEvent(e);
    }
    const viewRect = svg.getBoundingClientRect();
    for(let i=0;i<existing;i++){
      const x=115+(i*73)%Math.floor(viewRect.width-230);
      const y=125+(i*97)%Math.floor(viewRect.height-260);
      emit("pointerdown",{x,y});
      for(let j=1;j<=5;j++)emit("pointermove",{x:x+j*3,y:y+Math.sin(j*.6)*6,pressure:.25+j*.06});
      emit("pointerup",{x:x+15,y});
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    await nextFrame();
    await nextFrame();
    const readScale=()=>Number(/scale\(([^)]+)\)/.exec(world.getAttribute("transform"))?.[1]);
    if(zoom!==1){
      svg.dispatchEvent(new WheelEvent("wheel",{ctrlKey:true,deltaY:-Math.log(zoom)/.01,clientX:viewRect.width/2,clientY:viewRect.height/2,bubbles:true,cancelable:true}));
      for(let frame=0;frame<30&&Math.abs(readScale()-zoom)>1e-6;frame++)await nextFrame();
    }
    await nextFrame();
    const actualZoom=readScale();
    if(Math.abs(actualZoom-zoom)>1e-6)throw Error("Expected zoom "+zoom+", saw "+actualZoom);
    if(paths().length!==existing)throw Error("Expected "+existing+" seed strokes, saw "+paths().length);
    window.__interstroke.surface={svg,world,paths,emit,nextFrame,existing};
    return actualZoom;
  },item);
}

async function replay(page,{gap,palm}) {
  return page.evaluate(async ({gap,palm})=>{
    const trace=window.__interstroke;
    const {world,paths,emit,nextFrame,existing}=trace.surface;
    const letters=[
      [[[8,8],[8,29]],[[8,1],[8.3,3]]],                           // i
      [[[9,1],[9,27]],[[2,9],[17,9]]],                             // t
      [[[0,28],[11,1]],[[11,1],[22,28]],[[5,17],[17,17]]],          // A
      [[[1,1],[1,28]],[[1,1],[19,1]],[[1,14],[15,14]],[[1,28],[19,28]]], // E
    ];
    const shapes=[];
    for(let row=0;row<5;row++){
      for(let letter=0;letter<letters.length;letter++){
        for(const [[x0,y0],[x1,y1]] of letters[letter]){
          const offsetX=185+letter*48+(row%2)*120;
          const offsetY=235+row*67;
          shapes.push([x0+offsetX,y0+offsetY,x1+offsetX,y1+offsetY]);
        }
      }
    }
    const records=shapes.map((s,i)=>({id:i,shape:s,dispatches:[],lateness:[]}));
    const firstInk=new Map(), waiting=[];
    let lastObserved=existing, active=null, frameId, lastFrame;
    const frames=[],longTasks=[];
    let observer;
    if (PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      observer=new PerformanceObserver(list=>{ for (const item of list.getEntries()) longTasks.push(item.duration); });
      observer.observe({entryTypes:["longtask"]});
    }
    const display=new MutationObserver(changes=>{
      const now=performance.now();
      if(active!==null && !firstInk.has(active) && changes.some(r=>r.type==="attributes" && r.target.hasAttribute("aria-hidden") && (r.target.getAttribute("d") || r.target.getAttribute("points")))) {
        firstInk.set(active,{at:now,kind:"preview"});
      }
      const count=paths().length;
      for(let i=lastObserved;i<count;i++){
        const finished=waiting.shift();
        if(finished!==undefined && !firstInk.has(finished)) firstInk.set(finished,{at:now,kind:"completed"});
      }
      lastObserved=count;
    });
    display.observe(world,{subtree:true,childList:true,attributes:true,attributeFilter:["d","points"]});
    const frame=(now)=>{
      if(lastFrame!==undefined)frames.push(now-lastFrame);
      lastFrame=now;
      frameId=requestAnimationFrame(frame);
    };
    frameId=requestAnimationFrame(frame);
    await nextFrame();
    trace.enabled=true;
    const originTime=performance.now();
    let target=0;
    const pending=[];
    const schedule=(delay, run)=>pending.push(new Promise((resolve,reject)=>{
      setTimeout(()=>{try{run();resolve();}catch(error){reject(error);}},Math.max(0,originTime+delay-performance.now()));
    }));
    for(const record of records){
      const [x0,y0,x1,y1]=record.shape;
      const id=record.id;
      const usePalm=palm && id%3===0;
      const send=(name,data,delay)=>{
        record.dispatches.push(name);
        record.lateness.push(Math.max(0,performance.now()-(originTime+delay)));
        emit(name,{id,...data});
      };
      const downAt=target;
      schedule(downAt,()=>{
        active=id;
        if(usePalm && id%2===0)send('pointerdown',{pointerId:32,type:'touch',x:x0+45,y:y0+44},downAt);
        send('pointerdown',{x:x0,y:y0,pressure:.24},downAt);
        record.immediateInk=!!world.querySelector('path[aria-hidden][d]:not([d=""])');
      });
      for(let step=1;step<=3;step++){
        const at=target+step*4;
        schedule(at,()=>{
          if(usePalm && step===1 && id%2!==0)send('pointerdown',{pointerId:32,type:'touch',x:x0+45,y:y0+44},at);
          const t=step/3;
          const coalesced=[t-1/9,t].map((p,i)=>({clientX:x0+(x1-x0)*p,clientY:y0+(y1-y0)*p,pressure:.27+(step*2+i)*.07}));
          const tip=coalesced.at(-1);
          send('pointermove',{x:tip.clientX,y:tip.clientY,pressure:tip.pressure,pack:coalesced},at);
        });
      }
      const upAt=target+15;
      schedule(upAt,()=>{
        trace.lastUp=id;
        waiting.push(id);
        send('pointerup',{x:x1,y:y1,pressure:0},upAt);
        if(usePalm)send('pointerup',{pointerId:32,type:'touch',x:x0+45,y:y0+44,pressure:0},upAt);
      });
      target=upAt+gap;
    }
    await Promise.all(pending);
    await nextFrame();
    await nextFrame();
    trace.enabled=false;
    cancelAnimationFrame(frameId);
    display.disconnect();
    observer?.disconnect();
    const rendered=paths();
    const complete=rendered.slice(existing);
    const pathsJson=complete.map(item=>item.getAttribute("d"));
    let lastUpStart;
    for(const record of records){
      const handlers=trace.handlers.filter(e=>e.id===record.id);
      const down=handlers.find(e=>e.action==="down"&&e.input==="pen");
      const up=handlers.find(e=>e.action==="up"&&e.input==="pen");
      const moves=handlers.filter(e=>e.action==="move"&&e.input==="pen");
      const commits=trace.commits.filter(e=>e.id===record.id);
      const renders=trace.renders.filter(e=>e.id===record.id);
      const visible=firstInk.get(record.id);
      const matches=(a,b)=>a&&b&&a.x===b.x&&a.y===b.y&&a.p===b.p;
      record.actualGap=down && lastUpStart!==undefined ? down.start-lastUpStart : null;
      lastUpStart=up?.start;
      record.down=down?down.end-down.start:null;
      record.up=up?up.end-up.start:null;
      record.firstInk=down&&visible?visible.at-down.start:null;
      record.inkSource=visible?.kind;
      record.reactCommit=commits.length?commits.reduce((sum,e)=>sum+e.duration,0):null;
      record.reactRender=renders.length?renders.reduce((sum,e)=>sum+e.duration,0):null;
      record.dropped=Number(!down)+Number(!up)+(3-moves.length);
      record.lostInitial=down?.points!==1 || !matches(up?.first,down?.first);
      record.samplesAtUp=up?.points;
      delete record.shape;
      delete record.dispatches;
    }
    return {records,frames,longTasks:observer?longTasks:null,completed:complete.length,pathsJson};
  },{gap,palm});
}

function distribution(list) {
  const sorted=list.filter(x=>x!==null && Number.isFinite(x)).sort((a,b)=>a-b);
  if(!sorted.length)return null;
  const p = q => +sorted[Math.min(sorted.length-1, Math.ceil(q*sorted.length)-1)].toFixed(3);
  return {n:sorted.length, p50:p(.5),p95:p(.95),max:p(1)};
}
(async()=>{
  const results=[];
  for(const engine of requested.split(",")){
    const browser=engine==="webkit"?await webkit.launch():await chromium.launch({headless:true,executablePath:headlessChrome});
    try{
      for(const item of cases){
        const context=await browser.newContext({viewport:{width:820,height:1180},deviceScaleFactor:2,isMobile:true,hasTouch:true});
        await context.addInitScript(()=>{
          window.__interstroke={
            enabled:false,lastUp:null,handlers:[],commits:[],renders:[],
            render(phase,duration,start,commit){if(this.enabled&&phase!=="mount")this.renders.push({id:this.lastUp,duration,start,commit});},
            commit(start,end){if(this.enabled)this.commits.push({id:this.lastUp,duration:end-start,start,end});}
          };
        });
        const outside=[];
        await context.route("**/*",route=>{
          const req=route.request(),url=new URL(req.url());
          if(url.origin!==origin || url.pathname.startsWith("/api/") || req.method()!=="GET"){outside.push(req.url());return route.abort();}
          const file=path.resolve(bundle,"."+(url.pathname==="/"?"/index.html":url.pathname));
          if(!file.startsWith(bundle+path.sep) || !fs.existsSync(file))return route.fulfill({status:404});
          return route.fulfill({path:file,contentType:mime.get(path.extname(file))??"application/octet-stream"});
        });
        const page=await context.newPage();
        const errors=[];
        page.on("pageerror",e=>errors.push(e.message));
        await page.goto(origin);
        await page.getByText("Offline Mock Tutor").waitFor();
        const actualZoom=await setup(page,item);
        // No throttling: use the same scheduler settings on Chrome and WebKit.
        const raw=await replay(page,item);
        assert.deepEqual(outside,[]);
        assert.deepEqual(errors,[]);
        assert.ok(raw.records.some(r=>r.reactCommit!==null),"Profiling build did not report React commit durations");
        const outcome={engine,version:browser.version(),...item,actualZoom,strokes:raw.records.length,completed:raw.completed,dropped:raw.records.reduce((sum,r)=>sum+r.dropped,0),lostInitial:raw.records.filter(r=>r.lostInitial).length,missingSamples:raw.records.filter(r=>r.samplesAtUp!==7).length,completedFirstInk:raw.records.filter(r=>r.inkSource==="completed").length,immediateInk:raw.records.filter(r=>r.immediateInk).length,metrics:{
          down:distribution(raw.records.map(r=>r.down)),
          up:distribution(raw.records.map(r=>r.up)),
          firstInk:distribution(raw.records.map(r=>r.firstInk)),
          reactRender:distribution(raw.records.map(r=>r.reactRender)),
          reactCommit:distribution(raw.records.map(r=>r.reactCommit)),
          actualGap:distribution(raw.records.map(r=>r.actualGap)),
          schedulerDelay:distribution(raw.records.flatMap(r=>r.lateness)),
          frame:distribution(raw.frames),
          longTask:raw.longTasks===null?null:distribution(raw.longTasks),
        }};
        const hash=createHash("sha256").update(JSON.stringify(raw.pathsJson)).digest("hex");
        if(process.env.INTUIT_VERIFY_STROKES==="1"){
          assert.equal(outcome.completed,outcome.strokes,"one completed mark per short stroke");
          assert.equal(outcome.dropped+outcome.lostInitial+outcome.missingSamples,0,"complete event and sample sequence");
          assert.equal(outcome.immediateInk,outcome.strokes,"each Pencil stroke should begin without waiting for a frame");
        }
        console.log(JSON.stringify({...outcome,hash}));
        results.push({...outcome,hash,records:raw.records});
        fs.writeFileSync(resultPath,JSON.stringify(results,null,2)+"\n");
        await context.close();
      }
    } finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
