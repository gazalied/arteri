const assert=require('node:assert/strict');
const {readFile,mkdir}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');

const [out,feed='dist/demo.zip']=process.argv.slice(2);
const host='http://127.0.0.1:8133';
const ui='?schematic=bundle-v2';
async function begin(browser,{mobile,experimental}){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    hasTouch:!!mobile,isMobile:!!mobile,deviceScaleFactor:1,acceptDownloads:true});
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',res=>{if(res.status()>=400&&res.url().startsWith(host))errors.push(res.status()+' '+res.url());});
  await page.addInitScript(()=>{
    const Native=window.Worker;
    window.Worker=class extends Native{
      constructor(...args){
        super(...args);
        if(String(args[0]).includes('/compile-worker.mjs'))this.addEventListener('message',({data})=>{
          if(data.type==='layout')window.qaCompile={engine:data.layout.engine??'legacy',routes:data.layout.stats.routes,ms:data.ms};
        });
      }
    };
  });
  await page.goto(host+'/'+(experimental?ui:''));
  // The normal Arteri startup already opens a demo in a fresh profile.
  // Import only after that read and worker have settled.
  await page.waitForFunction(()=>window.qaCompile?.routes>0,undefined,{timeout:35000});
  return {page,context,errors};
}
async function fixture(page,f,engine,routeMinimum){
  await page.locator('#baseInput').setInputFiles(f);
  await page.waitForFunction(({engine,routeMinimum})=>window.qaCompile?.engine===engine&&window.qaCompile.routes>=routeMinimum&&
    document.querySelector('#phaseText').textContent.startsWith('Map ready'),{engine,routeMinimum},{timeout:85000})
    .catch(async error=>{throw Error(String(error)+' / '+JSON.stringify(await page.evaluate(()=>[
      document.querySelector('#phaseText').textContent,window.qaCompile])));});
  await page.waitForFunction(()=>document.querySelector('#emptyMap').hidden);
  return page.evaluate(()=>window.qaCompile);
}
async function desktop(browser){
  const {page,context,errors}=await begin(browser,{experimental:false});
  const a=await fixture(page,feed,'legacy',200);
  await page.screenshot({path:join(out,'arteri-desktop-baseline.png')});
  await page.getByRole('combobox',{name:'Renderer'}).selectOption('bundle-v2');
  await page.waitForFunction(()=>window.qaCompile?.engine==='bundle-v2',undefined,{timeout:85000});
  const b=await page.evaluate(()=>window.qaCompile);
  assert.equal(a.routes,b.routes);
  const desktopJpeg=await page.screenshot({type:'jpeg',quality:55,path:join(out,'arteri-desktop-v2.jpg')});
  console.log('ARTERI_APP desktop-v2 '+desktopJpeg.toString('base64'));
  await page.locator('#compactView').click();
  assert.equal(await page.locator('#compactView').getAttribute('aria-pressed'),'true');
  await page.locator('#detailedView').click();
  await page.locator('#search').fill('1B');
  await page.locator('#entries .route-main').first().click();
  await page.locator('#inspector').waitFor();
  await page.locator('#geoTab').click();
  await page.waitForFunction(()=>Boolean(document.querySelector('#geographic canvas'))||!document.querySelector('#mapFallback').hidden);
  await page.locator('#diagramTab').click();
  await page.locator('#inspector').waitFor();
  await page.locator('#stopsTab').click();
  await page.locator('#search').fill('Tosari');
  await page.locator('#entries .stop-row').first().click();
  assert.match(await page.locator('#inspector').innerText(),/Tosari/i);
  await page.locator('#settingsToggle').click();
  const exportMenu=page.locator('#exportMenu');
  if(!await exportMenu.evaluate(e=>e.open))await exportMenu.locator('summary').click();
  const download=page.waitForEvent('download');
  await page.locator('#saveSvg').click();
  const svg=await readFile(await (await download).path(),'utf8');
  assert.ok(svg.startsWith('<svg')&&svg.includes('data-routes')&&svg.includes('data-stop'));
  assert.deepEqual(errors,[]);
  await context.close();
  return {a,b};
}
async function touch(browser){
  const {page,context,errors}=await begin(browser,{mobile:true,experimental:true});
  await fixture(page,'dist/demo.zip','bundle-v2',6);
  const renderer=page.getByRole('combobox',{name:'Renderer'});
  assert.equal(await renderer.inputValue(),'bundle-v2');
  await page.locator('#fieldSearch').tap();
  await page.locator('#entries .route-main').first().tap();
  await page.locator('#inspector').waitFor();
  const canvas=page.locator('#schematic'), size=await canvas.boundingBox();
  const cdp=await context.newCDPSession(page);
  const center={x:size.x+size.width/2,y:size.y+100};
  const pinch=(type,left,right)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:
    [{id:0,x:center.x-left,y:center.y},{id:1,x:center.x+right,y:center.y}]});
  await pinch('touchStart',30,30);
  for(const n of [40,56,74,86])await pinch('touchMove',n,n);
  await pinch('touchEnd',0,0);
  const mobileJpeg=await page.screenshot({type:'jpeg',quality:55,path:join(out,'arteri-mobile-v2.jpg')});
  console.log('ARTERI_APP mobile-v2 '+mobileJpeg.toString('base64'));
  await renderer.selectOption('classic');
  await page.waitForFunction(()=>window.qaCompile?.engine==='legacy');
  assert.equal(new URL(page.url()).searchParams.has('schematic'),false);
  assert.ok(await page.locator('#inspector').isVisible());
  await renderer.selectOption('bundle-v2');
  await page.waitForFunction(()=>window.qaCompile?.engine==='bundle-v2');
  assert.equal(new URL(page.url()).searchParams.get('schematic'),'bundle-v2');
  assert.ok(await page.locator('#inspector').isVisible());
  await page.locator('#fileInput').setInputFiles('dist/demo.zip');
  await page.waitForFunction(()=>window.qaCompile?.routes>=14,undefined,{timeout:60000});
  assert.deepEqual(errors,[]);
  await context.close();
}
(async()=>{
  await mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.ARTERI_CHROMIUM,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const result=await desktop(browser);
    await touch(browser);
    console.log('ARTERI_BROWSER '+JSON.stringify({desktop:result,touch:'390 × 844, route selection, pinch, duplicate-source import',export:'SVG checked'}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
