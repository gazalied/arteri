const $=id=>document.getElementById(id);
const engine={name:'Freiburg LOOM',commit:'1e4757838104d1e4d22186c9b77d5fc4b98681a0',target:'WebAssembly',seed:1,solver:'heuristic / comb-no-ilp',layout:{localSearchIterations:30,edgeOrder:'num-lines'}};
const state={worker:null,source:null,info:null,selected:new Set(),view:'diagram',busy:false,results:{},logs:[],timer:null,started:0,job:0,svg:null,box:null,initialBox:null,project:null};
Object.assign(state,{ticker:null,stageStarted:0,latestAt:0,currentStage:null,peak:0,report:null,progressFields:{},logDropped:0});
const stepNames={gtfs2graph:'Read routes and stop sequences',topo:'Join shared route sections',loom:'Order parallel route lines',octi:'Simplify the network layout',transitmap:'Draw the SVG map'};
const clearMap=()=>{clearPreview();$('svgHost').replaceChildren();state.svg=null;$('emptyState').hidden=false;for(const id of ['zoomIn','zoomOut','fitButton','exportSvg'])$(id).disabled=true;};
function status(title,text='',kind=''){ $('activityTitle').textContent=title;$('activityDescription').textContent=text; $('statusTitle').textContent=title;$('statusText').textContent=text;$('statusDot').className='status-dot '+kind; }
function log(text){state.logs.push(text);if(state.logs.length>3000){state.logs.shift();state.logDropped++;}$('logOutput').textContent=state.logs.join('\n');$('logOutput').scrollTop=$('logOutput').scrollHeight;}
function setBusy(value){state.busy=value;$('profileSelect').disabled=value;$('timeLimit').disabled=value;$('emptyState').hidden=value||!!state.svg||!!previewData;$('cancelButton').hidden=!value;$('busyOverlay').hidden=!value;$('generateButton').disabled=value||!state.info||!state.selected.size;$('fileInput').disabled=value;$('demoButton').disabled=value;$('labelsCheck').disabled=value;for(const id of ['diagramTab','geographicTab','allRoutes','noRoutes'])$(id).disabled=value;$('routeList').querySelectorAll('input').forEach(i=>i.disabled=value);$('exportProject').disabled=value||!state.source;}
function makeWorker(){if(state.worker)state.worker.terminate();state.worker=new Worker('worker.js');state.worker.onmessage=({data})=>receive(data);state.worker.onerror=e=>fail(e.message||'The browser could not start the WebAssembly worker.');return state.worker;}
function finish(){if(previewData)$('previewCaption').textContent='Last network preview · '+(stepNames[previewData.name]||previewData.name);clearTimeout(state.timer);clearInterval(state.ticker);if(state.report){$('elapsedValue').textContent=((performance.now()-state.started)/1000).toFixed(1)+' s';$('stageTime').textContent=state.currentStage?((performance.now()-state.stageStarted)/1000).toFixed(1)+' s':'—';$('lastUpdate').textContent='Run no longer active. Stage results are listed below.';}setBusy(false);}
function fail(message,diagnostic){
  const lastWork=$('liveDetail').textContent;finish();status('Processing stopped',message,'error');log('ERROR: '+message);$('activityPanel').hidden=false;$('reportButton').hidden=false;
  const li=$('steps').querySelector('.current');if(li){li.className='failed';li.append(document.createTextNode(' · failed'));}
  if(state.report){state.report.status='failed';state.report.error={message,...diagnostic};state.report.elapsedMs=Math.round(performance.now()-state.started);}
  $('liveDetail').textContent=diagnostic?.code==='MEMORY_LIMIT'?'The engine could not allocate more memory. The last successful checkpoint can be reused.\n\nLast reported work:\n'+lastWork:message;
  if(diagnostic?.technical)log('Engine exception: '+diagnostic.technical);
  if(diagnostic?.logs)for(const line of diagnostic.logs.slice(-20))log(line);
  $('generateButton').innerHTML='Retry from checkpoint <span>↗</span>';
}
const stepDescriptions={gtfs2graph:'Read route shapes and the order of stops.',topo:'Find overlapping paths and join shared sections.',loom:'Choose an order for parallel route lines.',octi:'Place the network on a simplified diagram grid.',transitmap:'Draw route lines, stops, and labels into an SVG.'};
const phases={read:'Reading the intermediate network',snap_stops:'Attaching orphan stops to the network',component:'Preparing a connected network component',merge:'Comparing and merging shared path sections',sample:'Sampling a long route geometry',prepare_restrictions:'Preparing route-turn tracking',intersections:'Reconstructing junctions',restrictions:'Inferring route continuation constraints',place_stops:'Placing stops back on the merged network'};
function engineEvent(data){
  state.latestAt=performance.now();log(`[${((performance.now()-state.started)/1000).toFixed(1)} s] ${data.name}: ${data.text}`);
  const f=data.fields||{};
  if(f.component)state.componentInfo={component:f.component,total:f.components};
  if(f.phase){if(state.progressFields.phase!==f.phase)state.progressFields={};Object.assign(state.progressFields,f);const q=state.progressFields;
    const lines=[phases[q.phase]||q.phase];
    if(state.componentInfo)lines.push(`Component ${state.componentInfo.component} of ${state.componentInfo.total}`);
    if(q.iteration)lines.push(`Merge iteration ${q.iteration}${q.iteration_max?' / maximum '+q.iteration_max:''}`);
    if(q.edge)lines.push(`Route sections visited: ${q.edge.toLocaleString()} / ${q.edges.toLocaleString()} in this iteration`);
    if(q.sample)lines.push(`Points sampled on this section: ${q.sample.toLocaleString()} / ${q.samples.toLocaleString()}`);
    if(q.nodes!==undefined)lines.push(`Intermediate network points: ${q.nodes.toLocaleString()}`);
    if(q.spacing)lines.push(`Sampling spacing: ${q.spacing} m`);
    $('liveDetail').textContent=lines.join('\n');
    const bar=$('iterationProgress');bar.hidden=!q.edge;if(q.edge){bar.max=q.edges;bar.value=q.edge;bar.title='Route sections visited within this iteration; not overall completion.';}
  }else{$('liveDetail').textContent=data.text.replace(/^\[[^\]]+\]\s*(DEBUG|INFO|WARN|ERROR)\s*:\s*/, '');}
}
function selectedChanged(){state.results={};clearMap();$('mapTitle').textContent='Ready to generate';$('mapMeta').textContent=state.source?.name||'';updateSelection();}
function updateSelection(){const n=state.selected.size, total=state.info?.routes.length||0;$('routeCount').textContent=total?`${n} / ${total}`:'All';$('generateButton').disabled=state.busy||!n;$('largeNote').hidden=n<50;}
function renderRoutes(){
  const query=$('routeSearch').value.toLowerCase();const frag=document.createDocumentFragment();
  for(const r of state.info?.routes||[]){
    if(query&&!`${r.short} ${r.name} ${r.id}`.toLowerCase().includes(query))continue;
    const label=document.createElement('label');label.className='route-row';
    const input=document.createElement('input');input.type='checkbox';input.checked=state.selected.has(r.id);input.disabled=state.busy;input.setAttribute('aria-label',`${r.short} ${r.name}`);input.onchange=()=>{if(input.checked)state.selected.add(r.id);else state.selected.delete(r.id);selectedChanged();};
    const chip=document.createElement('span');chip.className='route-chip';chip.style.setProperty('--route-color',r.color);chip.textContent=r.short;
    const name=document.createElement('span');name.className='route-name';name.textContent=r.name;label.title=`${r.short} · ${r.name}`;label.append(input,chip,name);frag.append(label);
  }
  $('routeList').replaceChildren(frag);
}
async function openBytes(buffer,name,project=null){
  if(buffer.byteLength>25*1024*1024)throw Error('The compressed GTFS ZIP is over the 25 MB browser limit.');
  state.job++;state.source={buffer,name};state.info=null;state.results={};state.project=project;state.logs=[];state.report=null;$('activityPanel').hidden=true;clearMap();
  $('fileLabel').textContent=name;$('fileHint').textContent='Reading GTFS tables…';$('feedSummary').hidden=true;$('mapTitle').textContent='Opening your network';$('mapMeta').textContent='';
  status('Reading your feed','Unpacking and checking the GTFS tables.','busy');$('busyTitle').textContent='Opening your GTFS…';$('busySub').textContent='The file is being read on your device.';setBusy(true);
  const copy=buffer.slice(0);makeWorker().postMessage({type:'inspect',buffer:copy},[copy]);
}
function decodeBase64(text){const decoded=atob(text),bytes=new Uint8Array(decoded.length);for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);return bytes.buffer;}
function encodeBase64(buffer){const bytes=new Uint8Array(buffer);let str='';for(let i=0;i<bytes.length;i+=32768)str+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(str);}
async function openFile(file){
  if(!file)return;
  try{
    if(/\.transitfile$/i.test(file.name)){
      if(file.size>90*1024*1024)throw Error('This project is too large for this browser edition.');
      const project=JSON.parse(await file.text());
      if(!['loom-online','universal-schematic-loom'].includes(project.format)||project.version!==1||typeof project.source?.zipBase64!=='string')throw Error('This is not a compatible loom.online project.');
      if(project.source.zipBase64.length>35*1024*1024)throw Error('The saved GTFS ZIP is too large.');
      $('profileSelect').value=project.settings?.profile==='detailed'?'detailed':'balanced';
      state.view=project.settings?.view==='geographic'?'geographic':'diagram';$('labelsCheck').checked=project.settings?.labels!==false;updateMode();
      await openBytes(decodeBase64(project.source.zipBase64),project.source.name||'saved-gtfs.zip',project);
    }else{if(!/\.zip$/i.test(file.name))throw Error('Choose a complete GTFS ZIP or a saved .transitfile.');await openBytes(await file.arrayBuffer(),file.name);}
  }catch(e){fail(e.message);}
}
function receive(data){
  if(data.type==='inspected'){
    finish();state.info=data.info;const desired=state.project?.settings?.routeIds;
    state.selected=new Set(data.info.routes.filter(r=>!Array.isArray(desired)||desired.includes(r.id)).map(r=>r.id));
    $('feedSummary').replaceChildren();
    for(const text of [`${data.info.routes.length} routes`,`${data.info.stops.toLocaleString()} stops`,`${data.info.trips.toLocaleString()} trips`]){const el=document.createElement('span');el.textContent=text;$('feedSummary').append(el);}
    $('feedSummary').hidden=false;$('fileHint').textContent='Click to choose another file';$('mapTitle').textContent=state.source.name.replace(/\.zip$/i,'');$('mapMeta').textContent='Ready to compile';
    renderRoutes();updateSelection();setBusy(false);
    status('Feed ready',data.info.hasShapes?'All routes are selected. Choose a view, then generate.':'No shapes.txt: route geometry will join stops directly.','done');
    log(`Opened ${data.info.routes.length} routes, ${data.info.stops} stops. ${data.info.hasShapes?'Shapes available.':'No shape geometry.'}`);
    if(state.project?.results){
      for(const view of ['diagram','geographic']){const r=state.project.results[view];if(r&&typeof r.svg==='string'&&Array.isArray(r.routeIds)&&r.routeIds.every(id=>state.selected.has(id))&&r.routeIds.length===state.selected.size)state.results[view]=r;}
      if(state.results[state.view])showResult(state.results[state.view]);
    }
  }
  if(data.type==='networkPreview')drawNetworkPreview(data);
  if(data.type==='livePath')drawLivePath(data);
  if(data.type==='stage'){
    state.currentStage=data.name;state.stageStarted=performance.now();state.latestAt=0;state.progressFields={};state.componentInfo=null;$('liveDetail').textContent=stepDescriptions[data.name];$('iterationProgress').hidden=true;
    const title=stepNames[data.name];$('busyTitle').textContent=title+'…';$('busySub').textContent='LOOM is working in the background. You can cancel at any time.';status(title,'Processing on your device.','busy');
    for(const li of $('steps').children)li.classList.toggle('current',li.dataset.stage===data.name);
    if(state.report)state.report.commands.push({stage:data.name,args:data.args,inputBytes:data.inputBytes});
    log('> '+data.name+' '+data.args.join(' '));
  }
  if(data.type==='stageDone'){
    const li=$('steps').querySelector(`[data-stage="${data.name}"]`);if(li){li.className='done';li.textContent=stepNames[data.name]+` · ${(data.elapsed/1000).toFixed(1)} s`;}
    if(state.report)state.report.stages.push({name:data.name,elapsedMs:data.elapsed,peakReservedBytes:data.peak});$('memoryValue').textContent='Released';$('memoryNote').textContent=`Last stage peak: ${Math.round((data.peak||0)/1048576)} MiB. Its worker has been terminated to release the heap.`;
    log(`${data.name} finished in ${(data.elapsed/1000).toFixed(2)} s`);
  }
  if(data.type==='engineProgress')engineEvent(data);
  if(data.type==='memory'){state.peak=Math.max(state.peak,data.peak);$('memoryValue').textContent=`${Math.round(data.bytes/1048576)} / 1024 MiB`;$('memoryNote').textContent=`Reserved capacity of the current engine heap. Run peak: ${Math.round(state.peak/1048576)} MiB. Browser memory is additional.`;}
  if(data.type==='checkpoint'){$('checkpointInfo').textContent=`Checkpoint: ${stepNames[data.name]} · ${data.persisted?'saved on this device':'kept for this session'}`;if(state.report)state.report.checkpoint={stage:data.name,persisted:data.persisted};}
  if(data.type==='log')log(data.text);
  if(data.type==='cached'){log('Reused checkpoint: '+data.name);const li=$('steps').querySelector(`[data-stage="${data.name}"]`);if(li){li.className='done';li.textContent=stepNames[data.name]+' · reused checkpoint';}$('checkpointInfo').textContent='Reused: '+stepNames[data.name];}
  if(data.type==='result'){
    finish();state.results[data.result.view]=data.result;if(state.report){state.report.status='complete';state.report.elapsedMs=Math.round(performance.now()-state.started);state.report.stats=data.result.stats;}$('liveDetail').textContent='SVG map generated. All selected routes were passed to the engine.';
    try{showResult(data.result);status('Map ready',`Compiled in ${((performance.now()-state.started)/1000).toFixed(1)} s. Drag to pan; pinch or scroll to zoom.`,'done');}catch(e){fail(e.message);}
  }
  if(data.type==='error')fail(data.message,data.diagnostic);
}
function updateMode(){
  const diagram=state.view==='diagram';$('diagramTab').classList.toggle('active',diagram);$('geographicTab').classList.toggle('active',!diagram);$('diagramTab').setAttribute('aria-pressed',diagram);$('geographicTab').setAttribute('aria-pressed',!diagram);
  $('modeDescription').textContent=diagram?'Straightened routes and a simplified layout.':'Source route geometry. Skips shared-path merging and diagram optimization.';$('generateButton').innerHTML=(diagram?'Generate diagram':'Generate geographic map')+' <span>↗</span>';
}
async function mode(view){if(state.busy)return;state.view=view;updateMode();if(state.results[view]&&state.results[view].labels===$('labelsCheck').checked&&state.results[view].profile===$('profileSelect').value)showResult(state.results[view]);else if(state.info)generate();}
function generate(){
  if(state.busy||!state.info||!state.selected.size)return;
  updateMode();state.started=performance.now();state.peak=0;state.currentStage=null;state.latestAt=0;state.report={app:'loom.online',engine,startedAt:new Date().toISOString(),feed:{name:state.source.name,routes:state.info.routes.length,stops:state.info.stops,trips:state.info.trips},selection:[...state.selected],view:state.view,profile:$('profileSelect').value,status:'running',commands:[],stages:[]};$('activityPanel').hidden=false;$('reportButton').hidden=false;$('memoryValue').textContent='— / 1 GiB';
  clearInterval(state.ticker);state.ticker=setInterval(()=>{$('elapsedValue').textContent=((performance.now()-state.started)/1000).toFixed(1)+' s';$('stageTime').textContent=state.currentStage?((performance.now()-state.stageStarted)/1000).toFixed(1)+' s':'—';$('lastUpdate').textContent=state.latestAt?`Last engine event ${((performance.now()-state.latestAt)/1000).toFixed(1)} s ago. Counters are local to each operation.`:'Waiting for an internal engine event.';},250);
  state.logs=[];state.logDropped=0;$('logOutput').textContent='';
  $('steps').replaceChildren();for(const [key,title] of Object.entries(stepNames)){if(state.view==='geographic'&&!['gtfs2graph','transitmap'].includes(key))continue;const li=document.createElement('li');li.dataset.stage=key;li.textContent=title;const small=document.createElement('small');small.textContent=stepDescriptions[key];li.append(small);$('steps').append(li);}
  setBusy(true);status('Starting LOOM','Loading the WebAssembly modules.','busy');$('busyTitle').textContent='Starting LOOM…';$('busySub').textContent='The first run downloads about 5 MB of engine files.';
  const limit=Number($('timeLimit').value)*1000;state.timer=setTimeout(()=>{log('Job time limit reached.');cancel('Time limit reached','Completed checkpoints are kept. Increase the time limit or change the processing profile.','error');},limit);
  state.worker.postMessage({type:'compile',routeIds:[...state.selected],view:state.view,labels:$('labelsCheck').checked,profile:$('profileSelect').value});
}
function cancel(title='Processing cancelled',text='Your ZIP and route selection are kept.',kind=''){
  if(!state.busy)return;clearTimeout(state.timer);clearInterval(state.ticker);if(state.report){state.report.status='cancelled';state.report.elapsedMs=Math.round(performance.now()-state.started);}state.worker?.terminate();state.worker=null;setBusy(false);status(title,text,kind);
  // Restore parser state in a fresh worker without losing current results or settings.
  if(state.source&&state.info){setBusy(true);$('busyTitle').textContent='Resetting the worker…';const copy=state.source.buffer.slice(0);const worker=makeWorker();worker.onmessage=({data})=>{if(data.type==='inspected'){worker.onmessage=({data})=>receive(data);finish();status(title,text,kind);}else if(data.type==='error')fail(data.message,data.diagnostic);};worker.postMessage({type:'inspect',buffer:copy},[copy]);}
  else {state.source=null;$('fileLabel').textContent='Choose GTFS ZIP';$('fileHint').textContent='or drop it here · up to 25 MB';}
}
function sanitizeSvg(text){
  const doc=new DOMParser().parseFromString(text,'image/svg+xml');const svg=doc.documentElement;
  if(doc.querySelector('parsererror')||svg.localName!=='svg')throw Error('The SVG map could not be read.');
  for(const el of [...svg.querySelectorAll('*')]){
    if(['script','foreignObject','iframe','object','embed','image','style','a','animate','set','animateTransform'].includes(el.localName)){el.remove();continue;}
    for(const attr of [...el.attributes])if(/^on/i.test(attr.name)||/href$/i.test(attr.name)&&!attr.value.startsWith('#')||/url\(\s*["']?(?!#)/i.test(attr.value))el.removeAttribute(attr.name);
    if(el.localName==='text')el.setAttribute('font-family','PT Sans, sans-serif');
  }
  for(const attr of [...svg.attributes])if(/^on/i.test(attr.name))svg.removeAttribute(attr.name);
  return document.importNode(svg,true);
}
function showResult(result){
  clearPreview();
  const svg=sanitizeSvg(result.svg);let box=(svg.getAttribute('viewBox')||'').trim().split(/[ ,]+/).map(Number);
  if(box.length!==4||box.some(v=>!Number.isFinite(v))||box[2]<=0||box[3]<=0)throw Error('The generated map has invalid dimensions.');
  state.initialBox=box;state.box=[...box];state.svg=svg;svg.removeAttribute('height');svg.removeAttribute('width');svg.setAttribute('role','img');svg.setAttribute('aria-label',result.view==='diagram'?'Generated schematic transit map':'Generated geographic transit map');
  $('svgHost').replaceChildren(svg);$('emptyState').hidden=true;for(const id of ['zoomIn','zoomOut','fitButton','exportSvg','exportProject'])$(id).disabled=false;
  $('mapTitle').textContent=state.source.name.replace(/\.zip$/i,'');$('mapMeta').textContent=result.view==='diagram'?'Diagrammatic · distances not to scale':'Geographic · source route shapes';
  $('resultSummary').textContent=`${result.stats?.routes||result.routeIds.length} routes · ${result.stats?.nodes||'—'} graph nodes · LOOM`;
}
function updateBox(){state.svg?.setAttribute('viewBox',state.box.join(' '));}
function mapPoint(clientX,clientY){const p=new DOMPoint(clientX,clientY);return p.matrixTransform(state.svg.getScreenCTM().inverse());}
function zoom(factor,point){if(!state.svg)return;point ||= {x:state.box[0]+state.box[2]/2,y:state.box[1]+state.box[3]/2};const [x,y,w,h]=state.box;const next=w*factor;if(next<state.initialBox[2]/150||next>state.initialBox[2]*5)return;state.box=[point.x-(point.x-x)*factor,point.y-(point.y-y)*factor,w*factor,h*factor];updateBox();}
const pointers=new Map();let gesture=null;
const pointerBase=()=>{const p=[...pointers.values()];gesture=p.length===2?{kind:'pinch',distance:Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y)}:p.length===1?{kind:'pan',x:p[0].x,y:p[0].y}:null;};
$('mapStage').addEventListener('pointerdown',e=>{if(e.target.closest('.activity-panel')||!state.svg||state.busy||e.button>0)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});$('mapStage').setPointerCapture(e.pointerId);state.svg.classList.add('dragging');pointerBase();});
$('mapStage').addEventListener('pointermove',e=>{
  if(!state.svg||!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const p=[...pointers.values()];
  if(p.length===1&&gesture?.kind==='pan'){const m=state.svg.getScreenCTM();state.box[0]-=(e.clientX-gesture.x)/m.a;state.box[1]-=(e.clientY-gesture.y)/m.d;updateBox();}
  if(p.length===2&&gesture?.kind==='pinch'){const distance=Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y);if(distance>0)zoom(gesture.distance/distance,mapPoint((p[0].x+p[1].x)/2,(p[0].y+p[1].y)/2));}
  pointerBase();
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('mapStage').addEventListener(event,e=>{pointers.delete(e.pointerId);state.svg?.classList.remove('dragging');pointerBase();});
$('mapStage').addEventListener('wheel',e=>{if(e.target.closest('.activity-panel')||!state.svg||state.busy)return;e.preventDefault();zoom(Math.exp(Math.max(-.5,Math.min(.5,e.deltaY*.001))),mapPoint(e.clientX,e.clientY));},{passive:false});
function download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function basename(){return (state.source?.name||'network').replace(/\.zip$/i,'').replace(/[^\w. -]/g,'_');}
$('exportSvg').onclick=async()=>{
  try{
    const result=state.results[state.view];if(!result)return;const svg=sanitizeSvg(result.svg);
    const font=await fetch('fonts/PT_Sans-Web-Regular.ttf').then(r=>{if(!r.ok)throw Error('Could not load the export font.');return r.arrayBuffer();});
    const style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=`@font-face{font-family:'PT Sans';src:url(data:font/ttf;base64,${encodeBase64(font)})}text{font-family:'PT Sans',sans-serif}`;svg.prepend(style);
    download(new XMLSerializer().serializeToString(svg),`${basename()}-${state.view}.svg`,'image/svg+xml');status('SVG downloaded','The PT Sans font is embedded in the file.','done');
  }catch(e){status('Could not export SVG',e.message,'error');}
};
$('exportProject').onclick=()=>{
  if(!state.source)return;
  const project={format:'loom-online',version:1,savedAt:new Date().toISOString(),engine,source:{type:'gtfs-zip',name:state.source.name,zipBase64:encodeBase64(state.source.buffer)},settings:{view:state.view,profile:$('profileSelect').value,labels:$('labelsCheck').checked,routeIds:[...state.selected]},results:state.results};
  download(JSON.stringify(project),`${basename()}.transitfile`,'application/json');status('Project downloaded','Original GTFS, settings and generated maps are included.','done');
};
$('fileInput').onchange=e=>{if(!state.busy)openFile(e.target.files[0]);e.target.value='';};
for(const event of ['dragenter','dragover'])$('dropzone').addEventListener(event,e=>{e.preventDefault();if(!state.busy)$('dropzone').classList.add('drag-over');});
for(const event of ['dragleave','drop'])$('dropzone').addEventListener(event,e=>{e.preventDefault();$('dropzone').classList.remove('drag-over');if(event==='drop'&&!state.busy)openFile(e.dataTransfer.files[0]);});
$('routeSearch').oninput=renderRoutes;
$('allRoutes').onclick=()=>{state.selected=new Set(state.info?.routes.map(r=>r.id)||[]);selectedChanged();renderRoutes();};
$('noRoutes').onclick=()=>{state.selected.clear();selectedChanged();renderRoutes();};
$('diagramTab').onclick=()=>mode('diagram');$('geographicTab').onclick=()=>mode('geographic');
$('labelsCheck').onchange=()=>{state.results={};if(state.info)generate();};
$('generateButton').onclick=generate;$('cancelButton').onclick=()=>cancel();
$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);$('fitButton').onclick=()=>{state.box=[...state.initialBox];updateBox();};
$('aboutButton').onclick=()=>$('aboutDialog').showModal();
$('demoButton').onclick=async()=>{try{const response=await fetch('sample-gtfs.zip');if(!response.ok)throw Error('The sample ZIP could not be opened.');await openBytes(await response.arrayBuffer(),'Sample network (synthetic).zip');}catch(e){fail(e.message);}};
updateMode();

$('profileSelect').onchange=()=>{state.results={};clearMap();status('Processing profile changed','Generate to reuse compatible checkpoints.');};
$('collapseMonitor').onclick=()=>{const small=$('activityPanel').classList.toggle('minimized');$('collapseMonitor').textContent=small?'Expand':'Minimize';$('collapseMonitor').setAttribute('aria-expanded',!small);};
$('reportButton').onclick=()=>download(JSON.stringify({...state.report,log:state.logs,earlierLogEventsOmitted:state.logDropped},null,2),`${basename()}-loom-run-report.json`,'application/json');

// Display-only geometry is thinned in the worker; the compiler's data is intact.
let previewData=null,previewBounds=null,previewTransform=null,previewBase=null,previewLastPath=null;
function clearPreview(){previewData=null;previewLastPath=null;$('networkPreview').hidden=true;$('previewCaption').hidden=true;}
function mercator(point){const lat=Math.max(-85,Math.min(85,point[1]));return [point[0]*20037508.342789244/180,6378137*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))];}
function drawNetworkPreview(data){
  previewData={...data,paths:data.paths.map(p=>({...p,points:p.points.map(mercator)}))};previewLastPath=null;
  $('svgHost').replaceChildren();state.svg=null;$('emptyState').hidden=true;renderPreview();
}
function renderPreview(){
  if(!previewData)return;const canvas=$('networkPreview');canvas.hidden=false;
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const path of previewData.paths)for(const [x,y] of path.points){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  if(!Number.isFinite(minX))return;const scale=Math.min((w-60)/Math.max(1,maxX-minX),(h-60)/Math.max(1,maxY-minY));
  const ox=(w-(maxX-minX)*scale)/2,oy=(h-(maxY-minY)*scale)/2;previewTransform=([x,y])=>[ox+(x-minX)*scale,h-oy-(y-minY)*scale];
  ctx.lineWidth=1.2;ctx.globalAlpha=.55;ctx.lineJoin='round';ctx.lineCap='round';
  for(const path of previewData.paths){ctx.strokeStyle=/^[0-9a-f]{6}$/i.test(path.color)?'#'+path.color:'#087e82';ctx.beginPath();path.points.forEach((point,i)=>{const [x,y]=previewTransform(point);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();}
  ctx.globalAlpha=1;previewBase=ctx.getImageData(0,0,canvas.width,canvas.height);
  $('previewCaption').hidden=false;$('previewCaption').textContent='Network preview · '+(stepNames[previewData.name]||previewData.name)+' completed';
  if(previewLastPath)drawLivePath(previewLastPath);
}
function drawLivePath(data){
  previewLastPath=data;if(!previewData||!previewTransform||!previewBase)return;
  const canvas=$('networkPreview'),ctx=canvas.getContext('2d'),dpr=Math.min(devicePixelRatio||1,2);ctx.putImageData(previewBase,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.strokeStyle='#ed6a27';ctx.lineWidth=4;ctx.shadowColor='#ed6a27';ctx.shadowBlur=6;ctx.beginPath();
  for(let i=0;i<data.points.length;i+=2){const [x,y]=previewTransform([data.points[i],data.points[i+1]]);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}ctx.stroke();ctx.shadowBlur=0;
  $('previewCaption').textContent=`Live · orange = route section being merged · iteration ${data.iteration}`;
}
new ResizeObserver(()=>{if(previewData)renderPreview();}).observe($('mapStage'));
