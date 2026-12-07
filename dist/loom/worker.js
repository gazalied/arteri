/* GTFS parsing + the real LOOM modules, isolated from the page. GPL-3.0-or-later. */
importScripts('vendor/fflate.js');
let feed = null;
let cache = null;
let activeTask=null;
let feedHash="";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const maxExpanded = 80 * 1024 * 1024;
const allowedTables = new Set(['agency','routes','stops','trips','stop_times','shapes','calendar','calendar_dates','frequencies','transfers','pathways','levels','feed_info']);
const required = {agency:['agency_name','agency_url','agency_timezone'],routes:['route_id','route_type'],stops:['stop_id','stop_name','stop_lat','stop_lon'],trips:['route_id','service_id','trip_id'],stop_times:['trip_id','stop_id','stop_sequence']};

function csv(text) {
  const rows=[]; let row=[], field='', quoted=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;}
    else if(c==='"'&&field==='')quoted=true;
    else if(c===','){row.push(field);field='';}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(v=>v!==''))rows.push(row);row=[];field='';}
    else field+=c;
  }
  if(quoted)throw Error('A CSV table has an unclosed quote.');
  if(field!==''||row.length){row.push(field);rows.push(row);}
  return rows;
}
const encodeCsv = rows => encoder.encode(rows.map(r=>r.map(v=>/[",\r\n]/.test(String(v))?'"'+String(v).replaceAll('"','""')+'"':v).join(',')).join('\n')+'\n');
const column = (table,key) => table[0].indexOf(key);

async function inspect(bytes){
  if(self.crypto?.subtle)feedHash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
  else {let a=2166136261,b=3339675911;for(const v of bytes){a=Math.imul(a^v,16777619)>>>0;b=Math.imul(b^v,2246822519)>>>0;}feedHash='local-'+bytes.length+'-'+a+'-'+b;}
  let expanded=0;
  const entries=fflate.unzipSync(bytes,{filter(file){
    const base=file.name.replaceAll('\\','/').split('/').pop();
    if(!/\.txt$/i.test(base)||!allowedTables.has(base.slice(0,-4).toLowerCase()))return false;
    expanded+=file.originalSize;
    if(expanded>maxExpanded)throw Error('This feed expands beyond the 80 MB browser limit. Try a smaller feed.');
    return true;
  }});
  const tables={};
  for(const [path, data] of Object.entries(entries)){
    const name=path.replaceAll('\\','/').split('/').pop().slice(0,-4).toLowerCase();
    if(tables[name])throw Error('This ZIP contains multiple '+name+'.txt files. Open one GTFS feed at a time.');
    tables[name]=csv(decoder.decode(data));
  }
  for(const [name,headers] of Object.entries(required)){
    const t=tables[name];
    if(!t||t.length<2)throw Error('Missing or empty '+name+'.txt. Upload the complete GTFS ZIP, not one individual table.');
    for(const header of headers)if(!t[0].includes(header))throw Error(name+'.txt is missing the '+header+' column.');
  }
  if(!tables.calendar&&!tables.calendar_dates)throw Error('Missing calendar.txt or calendar_dates.txt. The ZIP needs a service calendar.');
  const routes=tables.routes;
  const id=column(routes,'route_id'), short=column(routes,'route_short_name'), long=column(routes,'route_long_name'), color=column(routes,'route_color'), type=column(routes,'route_type');
  const ids=new Set();
  const info=routes.slice(1).map(r=>{
    if(!r[id]||ids.has(r[id]))throw Error('routes.txt contains an empty or duplicate route_id.');ids.add(r[id]);
    const c=r[color]||'';
    return {id:r[id],short:r[short]||r[id],name:r[long]||'',type:r[type],color:/^[0-9a-f]{6}$/i.test(c)?'#'+c:'#087e82'};
  });
  const stops=tables.stops;
  const lat=column(stops,'stop_lat'),lon=column(stops,'stop_lon'),loc=column(stops,'location_type');
  for(const r of stops.slice(1)){
    if(['3','4'].includes(r[loc]))continue;
    if(r[lat]===''||r[lon]===''||!Number.isFinite(+r[lat])||!Number.isFinite(+r[lon])||Math.abs(+r[lat])>90||Math.abs(+r[lon])>180)throw Error('stops.txt contains a stop without valid latitude/longitude.');
  }
  feed={tables,info};cache=null;
  return {routes:info,stops:stops.length-1,trips:tables.trips.length-1,hasShapes:!!tables.shapes,expanded};
}

function selectedFeed(routeIds){
  const selected=new Set(routeIds);
  if(!selected.size)throw Error('Select at least one route.');
  const t=feed.tables;
  const ti=column(t.trips,'trip_id'),ri=column(t.trips,'route_id'),si=column(t.trips,'shape_id');
  const trips=[t.trips[0],...t.trips.slice(1).filter(r=>selected.has(r[ri]))];
  if(trips.length<2)throw Error('The selected routes have no trips.');
  const tids=new Set(trips.slice(1).map(r=>r[ti]));
  const shapes=new Set(trips.slice(1).map(r=>r[si]).filter(Boolean));
  const out={};
  for(const [name,table] of Object.entries(t)){
    let rows=table;
    if(name==='routes'){const ix=column(table,'route_id');rows=[table[0],...table.slice(1).filter(r=>selected.has(r[ix]))];}
    if(name==='trips')rows=trips;
    if(['stop_times','frequencies'].includes(name)){const ix=column(table,'trip_id');rows=[table[0],...table.slice(1).filter(r=>tids.has(r[ix]))];}
    if(name==='shapes'){const ix=column(table,'shape_id');rows=[table[0],...table.slice(1).filter(r=>shapes.has(r[ix]))];}
    out[name+'.txt']=encodeCsv(rows);
  }
  return out;
}

async function stage(name,input,args,files){
  postMessage({type:'stage',name,args,inputBytes:input?encoder.encode(input).byteLength:0});
  return new Promise((resolve,reject)=>{
    const task=activeTask=new Worker('engine-task.js');
    task.onmessage=({data})=>{
      if(data.type==='output'){
        task.terminate();activeTask=null;
        postMessage({type:'stageDone',name,elapsed:data.elapsed,peak:data.peak});if(['topo','loom','octi'].includes(name))previewNetwork(data.output,name);resolve(data);
      }else if(data.type==='engineError'){
        task.terminate();activeTask=null;reject(Object.assign(Error(data.message),{diagnostic:data}));
      }else postMessage(data);
    };
    task.onerror=event=>{task.terminate();activeTask=null;reject(Object.assign(Error(event.message||'Engine worker failed.'),{diagnostic:{name,code:'WORKER_ERROR'}}));};
    task.postMessage({name,input,args,files});
  });
}
async function checkpointStore(value){
  try{
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('loom-online',1);q.onupgradeneeded=()=>q.result.createObjectStore('checkpoints');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
    const result=await new Promise((resolve,reject)=>{const tx=db.transaction('checkpoints',value?'readwrite':'readonly');const q=value?tx.objectStore('checkpoints').put(value,'latest'):tx.objectStore('checkpoints').get('latest');let result;q.onsuccess=()=>result=q.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);});db.close();return result;
  }catch{return null;}
}
async function saveCheckpoint(name){const saved=await checkpointStore(cache);postMessage({type:'checkpoint',name,persisted:saved!==null});}
function previewNetwork(text,name){
  const graph=JSON.parse(text);const edges=graph.features.filter(f=>f.geometry?.type==='LineString');
  const maxPoints=Math.max(2,Math.floor(100000/Math.max(1,edges.length)));
  const paths=edges.map(f=>{
    const line=f.geometry.coordinates;const stride=Math.max(1,Math.ceil(line.length/maxPoints));const points=[];
    for(let i=0;i<line.length;i+=stride)points.push(line[i]);
    if(line.length)points.push(line[line.length-1]);
    return {points,color:f.properties?.lines?.[0]?.color||'087e82'};
  });
  postMessage({type:'networkPreview',name,paths});
}
async function compile({routeIds,view,labels,profile='balanced'}){
  if(!feed)throw Error('Open a GTFS ZIP first.');
  const key=JSON.stringify([feedHash,[...routeIds].sort(),profile,'engine-r2']);
  const timings={};let text;
  if(!cache||cache.key!==key){const saved=await checkpointStore();cache=saved?.key===key?saved:{key,raw:null,ordered:null,diagram:null};}
  if(!cache.raw){
    const r=await stage('gtfs2graph','',['/feed'],selectedFeed(routeIds));timings.gtfs2graph=r.elapsed;
    const parsed=JSON.parse(r.output);
    if(!parsed.features?.some(f=>f.geometry?.type==='LineString'))throw Error('The selected routes produced no line geometry. Check trips, stop times and shapes.');
    cache.raw=r.output;await saveCheckpoint('gtfs2graph');
  }else postMessage({type:'cached',name:'gtfs2graph'});
  previewNetwork(cache.raw,'gtfs2graph');
  if(view==='geographic')text=cache.raw;
  else{
    if(!cache.topology){const r=await stage('topo',cache.raw,profile==='balanced'?['--sample-dist','25']:['--sample-dist','5']);timings.topo=r.elapsed;cache.topology=r.output;await saveCheckpoint('topo');}else postMessage({type:'cached',name:'topo'});
    if(!cache.ordered){const r=await stage('loom',cache.topology,[]);timings.loom=r.elapsed;cache.ordered=r.output;await saveCheckpoint('loom');}else postMessage({type:'cached',name:'loom'});
    if(!cache.diagram){const r=await stage('octi',cache.ordered,['--loc-search-max-iters','30','--edge-order','num-lines']);timings.octi=r.elapsed;cache.diagram=r.output;await saveCheckpoint('octi');}else postMessage({type:'cached',name:'octi'});
    text=cache.diagram;
  }
  const rendered=await stage('transitmap',text,labels?['-l']:[]);timings.transitmap=rendered.elapsed;
  if(!rendered.output.includes('<svg'))throw Error('The renderer did not return an SVG map.');
  const graph=JSON.parse(text);
  const nodes=graph.features.filter(f=>f.geometry?.type==='Point');
  const edges=graph.features.filter(f=>f.geometry?.type==='LineString');
  return {view,profile,labels,svg:rendered.output,graph,timings,routeIds,stats:{nodes:nodes.length,edges:edges.length,routes:routeIds.length}};
}
self.onmessage=async event=>{
  try{
    const msg=event.data;
    if(msg.type==='inspect')postMessage({type:'inspected',info:await inspect(new Uint8Array(msg.buffer))});
    if(msg.type==='compile')postMessage({type:'result',result:await compile(msg)});
  }catch(e){postMessage({type:'error',message:e.message||String(e),diagnostic:e.diagnostic});}
};
