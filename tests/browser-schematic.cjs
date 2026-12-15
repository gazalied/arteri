const assert=require('node:assert/strict');
const {readFile,mkdir}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

const [out,feed='src/assets/demo.zip']=process.argv.slice(2);
const host=process.env.ARTERI_TEST_URL||'http://127.0.0.1:8133/arteri/';
const engine='arteri-default';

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

async function desktop(browser){
  const {page,context,errors}=await begin(browser);
  const before=await page.evaluate(()=>window.qaCompile.id);
  await page.locator('#baseInput').setInputFiles(feed);
  const compiled=await ready(page,200,before);
  assert.equal(compiled.routes,241);
  await page.screenshot({path:join(out,'desktop-overview.png')});
  await page.locator('#compactView').click();
  assert.equal(await page.locator('#compactView').getAttribute('aria-pressed'),'true');
  await page.locator('#detailedView').click();
  await page.locator('#search').fill('1B');
  await page.locator('#entries .route-main').first().click();
  await page.locator('#inspector').waitFor();
  assert.equal(await page.evaluate(()=>window.qaCompile.id),compiled.id);
  await page.evaluate(async()=>{
    const {GeographicView}=await import('./maps/geographic.mjs');
    const open=GeographicView.prototype.open;
    GeographicView.prototype.open=async function(){
      const result=await open.call(this);
      window.qaMap=this.map;
      return result;
    };
  });
  await page.locator('#geoTab').click();
  await page.waitForFunction(()=>Boolean(document.querySelector('#geographic canvas'))||!document.querySelector('#mapFallback').hidden);
  const geographic=await page.locator('#geographic').isVisible()?'MapLibre':'Canvas fallback';
  const station=await findStop(page,'Bundaran Senayan',/Bundaran Senayan\s*Station/);
  assert.match(station,/Station\s+Bundaran Senayan/i);
  assert.match(station,/A-B-C/);
  assert.match(station,/K-L-M/);
  assert.match(station,/spread of mapped boarding points/i);
  if(geographic==='MapLibre'){
    await page.waitForFunction(()=>{const m=window.qaMap;
      return m?.getLayer('arteri-station-extents')&&m.getZoom()>=17.49&&
        m.queryRenderedFeatures({layers:['arteri-station-extents']}).some(r=>r.properties.station==='H00023P');
    },undefined,{timeout:12000}).catch(async error=>{throw Error(error.message+' / '+JSON.stringify(await page.evaluate(()=>{
      const m=window.qaMap;return {layers:m?.getStyle()?.layers.map(x=>x.id),center:m?.getCenter(),zoom:m?.getZoom(),
        stations:m?.getSource('arteri-stations')?m.querySourceFeatures('arteri-stations').length:null};
    })));});
  }
  await page.screenshot({path:join(out,'senayan-geographic.png')});
  await page.locator('#diagramTab').click();
  assert.match(await page.locator('#inspector').innerText(),/Bundaran Senayan/);
  await page.screenshot({path:join(out,'senayan-schematic.png')});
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
  return {compiled,geographic};
}

async function touch(browser){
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
  assert.deepEqual(errors,[]);
  await context.close();
}

(async()=>{
  await mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.ARTERI_CHROMIUM,
    args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const result=await desktop(browser);
    await touch(browser);
    console.log('ARTERI_BROWSER '+JSON.stringify({desktop:result,touch:'390 × 844 · selection, pinch, duplicate-source import',export:'SVG and project checked'}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
