const assert=require('node:assert/strict');
const {readFile,mkdir}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

const [out,feed='src/assets/demo.zip']=process.argv.slice(2);
const host=process.env.ARTERI_TEST_URL||'http://127.0.0.1:8133/arteri/';
const engine=process.env.ARTERI_TEST_ENGINE||'arteri-default';

async function begin(browser,mobile=false){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,acceptDownloads:true});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{if(response.status()>=400&&response.url().startsWith(host))errors.push(response.status()+' '+response.url());});
  await page.addInitScript(()=>{
    const Native=window.Worker;
    window.Worker=class extends Native{
      constructor(...args){
        super(...args);
        if(String(args[0]).includes('/compile-worker.mjs'))this.addEventListener('message',({data})=>{
          if(data.type==='layout')window.qaCompile={engine:data.layout.engine,routes:data.layout.stats.routes,ms:data.ms,id:data.id};
        });
      }
    };
  });
  await page.goto(host);
  await ready(page,7);
  assert.equal(await page.title(),'ARTERI Pre-Beta 1');
  assert.equal(await page.locator('#rendererSelect').count(),0);
  return {page,context,errors};
}

async function ready(page,routes,after=0){
  try{
    await page.waitForFunction(({engine,routes,after})=>window.qaCompile?.engine===engine&&window.qaCompile.routes>=routes&&
      window.qaCompile.id>after&&document.querySelector('#phaseText').textContent.startsWith('Map ready'),
    {engine,routes,after},{timeout:85000});
  }catch(error){
    throw Error(error.message+' / '+JSON.stringify(await page.evaluate(()=>[document.querySelector('#phaseText').textContent,window.qaCompile])));
  }
  assert.equal(await page.locator('#emptyMap').isHidden(),true);
  return page.evaluate(()=>window.qaCompile);
}

async function findStop(page,query,choice){
  if(!await page.locator('#stopsTab').isVisible())await page.locator('#fieldSearch').click();
  await page.locator('#stopsTab').click();
  await page.locator('#search').fill(query);
  await page.locator('#entries .stop-row').filter({hasText:choice}).first().click();
  return page.locator('#inspector').innerText();
}

async function openExport(page){
  if(!await page.locator('#exportMenu').isVisible())await page.locator('#settingsToggle').click();
  if(!await page.locator('#exportMenu').evaluate(e=>e.open))await page.locator('#exportMenu summary').click();
}

async function exposeViews(page){
  await page.evaluate(async()=>{
    const [{GeographicView},{DiagramView}]=await Promise.all([import('./maps/geographic.mjs'),import('./maps/diagram.mjs')]);
    const open=GeographicView.prototype.open,draw=DiagramView.prototype.draw;
    GeographicView.prototype.open=async function(){
      const result=await open.call(this);
      window.qaMap=this.map;window.qaGeo=this;
      return result;
    };
    DiagramView.prototype.draw=function(){
      if(this.canvas.id==='schematic')window.qaDiagram=this;
      return draw.call(this);
    };
  });
}

async function desktop(browser){
  const {page,context,errors}=await begin(browser);
  await exposeViews(page);
  const before=await page.evaluate(()=>window.qaCompile.id);
  const started=performance.now();
  await page.locator('#baseInput').setInputFiles(feed);
  const compiled=await ready(page,200,before);
  assert.equal(compiled.routes,241);
  await page.waitForFunction(()=>window.qaDiagram?.layout?.stats.routes===241&&window.qaDiagram?.scene?.lines.length>100);
  const importToUsableMs=performance.now()-started;
  await page.screenshot({path:join(out,'desktop-overview.png')});
  await page.locator('#compactView').click();
  assert.equal(await page.locator('#compactView').getAttribute('aria-pressed'),'true');
  await page.locator('#detailedView').click();
  const locality=await page.evaluate(async()=>{
    const map=window.qaDiagram;
    const anchor=map.layout.stops.find(s=>s.stopIds.includes('G00012'))?.pos;
    const center=map.layout.movementScene&&anchor?{x:map.width/2-anchor[0]*53.333333,y:map.height/2-anchor[1]*53.333333,k:53.333333}:
      {x:5581.963205749719+(map.width-1200)/2,y:3214.5204385755087+(map.height-840)/2,k:53.333333333333336};
    window.qaCswCamera=center;
    const measure=async cam=>{
      if(map.frame)await new Promise(resolve=>requestAnimationFrame(resolve));
      map.cam=cam;
      return new Promise(resolve=>{
        const request=window.requestAnimationFrame;
        window.requestAnimationFrame=fn=>request.call(window,now=>{
          const start=performance.now();fn(now);resolve(performance.now()-start);
        });
        try{map.draw();}finally{window.requestAnimationFrame=request;}
      });
    };
    const firstCanvasWorkMs=await measure(center),pan=[];
    for(let i=0;i<20;i++)pan.push(await measure({...center,x:center.x+(i*13%41)-20,y:center.y+(i*7%29)-14}));
    await measure(center);
    pan.sort((a,b)=>a-b);
    return {viewport:[map.width,map.height],firstCanvasWorkMs,pan:{samples:pan.length,median:pan[9],p95:pan[18]}};
  });
  await page.screenshot({path:join(out,'csw-browser.png')});
  await page.locator('#search').fill('1B');
  await page.locator('#entries .route-main').first().click();
  await page.locator('#inspector').waitFor();
  assert.equal(await page.evaluate(()=>window.qaCompile.id),compiled.id);
  await page.route('https://tiles.openfreemap.org/**',route=>route.abort());
  await page.locator('#geoTab').click();
  await page.waitForFunction(()=>Boolean(document.querySelector('#geographic canvas'))||!document.querySelector('#mapFallback').hidden);
  const geographic=await page.locator('#geographic').isVisible()?'MapLibre':'Canvas fallback';
  const station=await findStop(page,'Bundaran Senayan',/Bundaran Senayan\s*Station/);
  assert.match(station,/Station\s+Bundaran Senayan/i);
  assert.match(station,/A-B-C/);
  assert.match(station,/K-L-M/);
  assert.match(station,/spread of mapped boarding points/i);
  if(geographic==='MapLibre'){
    await page.waitForFunction(()=>window.qaMap?.getZoom()>=17.49&&window.qaGeo?.symbols.some(r=>r.id==='H00023P'),
      undefined,{timeout:12000});
    const symbol=await page.evaluate(()=>window.qaGeo.symbols.find(s=>s.id==='H00023P'));
    assert.deepEqual([...symbol.stopIds].sort(),['G00693','G00694','G00695','G00696']);
    assert.equal(symbol.dots.length+symbol.overflow,new Set(symbol.services).size);
    assert.ok(symbol.dots.length>0);
    assert.deepEqual(await page.evaluate(({at})=>window.qaGeo.stationHit({x:at[0],y:at[1]},false).id,symbol),'H00023P');
    await page.locator('#inspector .detail-list button').filter({hasText:'A-B-C'}).click();
    assert.match(await page.locator('#inspector').innerText(),/Platform A-B-C/);
    await findStop(page,'Bundaran Senayan',/Bundaran Senayan\s*Station/);
    await page.waitForFunction(()=>window.qaGeo?.symbols.some(r=>r.id==='H00023P'));
  }
  await page.screenshot({path:join(out,'senayan-geographic.png')});
  if(geographic==='MapLibre'){
    await page.locator('#themeToggle').click();
    await page.waitForFunction(()=>window.qaGeo?.symbols.find(r=>r.id==='H00023P')?.style.fill==='#e9eff6');
    await page.waitForFunction(()=>window.qaMap?.getLayer('arteri-focus')&&
      window.qaMap.isSourceLoaded('arteri-shapes')&&window.qaMap.queryRenderedFeatures({layers:['arteri-focus']}).length>0);
    await page.screenshot({path:join(out,'senayan-geographic-dark.png')});
    await page.locator('#themeToggle').click();
  }
  await page.locator('#diagramTab').click();
  assert.match(await page.locator('#inspector').innerText(),/Bundaran Senayan/);
  await page.waitForFunction(()=>window.qaDiagram?.scene?.stations.some(r=>r.id==='H00023P'),undefined,{timeout:6000}).catch(async error=>{
    throw Error(error.message+' / '+JSON.stringify(await page.evaluate(()=>{
      const d=window.qaDiagram;
      return {selection:d?.opt.station,cam:d?.cam,mode:d?.scene?.level,count:d?.scene?.lines.length,marks:d?.scene?.stops.filter(s=>s.node.stopIds.some(id=>/^G0069[3-6]$/.test(id))).map(s=>({p:s.p,ids:s.node.stopIds,selected:s.selected})),station:d?.scene?.stations.map(s=>s.id)};
    })));
  });
  await page.screenshot({path:join(out,'senayan-schematic.png')});
  await openExport(page);
  const pendingStationSvg=page.waitForEvent('download');
  await page.locator('#saveSvg').click();
  const stationSvg=await readFile(await (await pendingStationSvg).path(),'utf8');
  assert.ok(stationSvg.includes('data-station="H00023P" data-services='),'Selected station is in the exported view');
  if(await page.locator('#exportMenu').isVisible())await page.locator('#settingsToggle').click();
  assert.match(await findStop(page,'Puri Beta',/Pre Beta 2/),/Pre Beta 2/);
  assert.match(await findStop(page,'Pre Beta',/Pre Beta 2/),/Puri Beta 2/);
  await openExport(page);
  const pendingSvg=page.waitForEvent('download');
  await page.locator('#saveSvg').click();
  const svg=await readFile(await (await pendingSvg).path(),'utf8');
  assert.ok(svg.startsWith('<svg')&&svg.includes('data-routes')&&svg.includes('data-stop'));
  await openExport(page);
  const pendingProject=page.waitForEvent('download');
  await page.locator('#saveMap').click();
  const project=await (await pendingProject).path();
  assert.equal(JSON.parse(await readFile(project,'utf8')).engine,'arteri-pre-beta-1');
  const saved=JSON.parse(await readFile(project,'utf8'));
  await page.locator('#baseInput').setInputFiles({name:'snapshot.arteri.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
  await page.waitForFunction(()=>document.querySelector('#phaseText').textContent.startsWith('Compiled map opened'));
  saved.engine='arteri-0.0.14';
  delete saved.layout.laneSlots;
  const opened=await page.evaluate(()=>window.qaCompile.id);
  await page.locator('#baseInput').setInputFiles({name:'older.arteri.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
  await ready(page,241,opened);
  for(const tool of ['ride','lens','record']){
    await page.locator('[data-field="'+tool+'"]').click();
    assert.ok(await page.locator('#fieldSheet').isVisible());
  }
  assert.deepEqual(errors,[]);
  await context.close();
  return {compiled,importToUsableMs,locality,geographic};
}

async function touch(browser,realFeed){
  const {page,context,errors}=await begin(browser,true);
  const first=await page.evaluate(()=>window.qaCompile.id);
  await page.locator('#baseInput').setInputFiles('src/assets/demo.zip');
  await ready(page,7,first);
  await page.locator('#fieldSearch').tap();
  await page.locator('#entries .route-main').first().tap();
  await page.locator('#inspector').waitFor();
  const canvas=page.locator('#schematic'),size=await canvas.boundingBox();
  const cdp=await context.newCDPSession(page);
  const center={x:size.x+size.width/2,y:size.y+215};
  const pinch=(type,left,right)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[
    {id:0,x:center.x-left,y:center.y},{id:1,x:center.x+right,y:center.y}]});
  await pinch('touchStart',30,30);
  for(const n of [40,56,74,86])await pinch('touchMove',n,n);
  await pinch('touchEnd',0,0);
  await page.screenshot({path:join(out,'mobile-schematic.png')});
  const before=await page.evaluate(()=>window.qaCompile.id);
  await page.locator('#fileInput').setInputFiles('src/assets/demo.zip');
  await ready(page,14,before);
  const next=await page.evaluate(()=>window.qaCompile.id);
  await page.locator('#baseInput').setInputFiles(realFeed);
  await ready(page,241,next);
  await exposeViews(page);
  await page.route('https://tiles.openfreemap.org/**',route=>route.abort());
  await page.locator('#geoTab').tap();
  await findStop(page,'Bundaran Senayan',/Bundaran Senayan\s*Station/);
  await page.waitForFunction(()=>window.qaGeo?.symbols.some(r=>r.id==='H00023P'));
  await page.screenshot({path:join(out,'mobile-senayan-geographic.png')});
  const target=await page.evaluate(()=>{
    const box=document.querySelector('#geographic').getBoundingClientRect();
    const {at}=window.qaGeo.symbols.find(r=>r.id==='H00023P');
    return [box.left+at[0],box.top+at[1]];
  });
  await page.locator('#inspector .close-inspect').tap();
  await page.waitForFunction(()=>window.qaGeo?.symbols.some(r=>r.id==='H00023P'));
  await page.screenshot({path:join(out,'mobile-senayan-map.png')});
  await page.touchscreen.tap(...target);
  assert.match(await page.locator('#inspector').innerText(),/Station\s+Bundaran Senayan/);
  assert.deepEqual(errors,[]);
  await context.close();
}

(async()=>{
  await mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.ARTERI_CHROMIUM,
    args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const result=await desktop(browser);
    await touch(browser,feed);
    console.log('ARTERI_BROWSER '+JSON.stringify({desktop:result,touch:'390 × 844 · selection, pinch, duplicate-source import, TransJakarta station tap',export:'SVG and project checked'}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
