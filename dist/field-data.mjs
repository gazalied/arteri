import {makeNetwork} from './feed.mjs';
import {ground,legProjection,closestAlong,pathMeasure,validXY} from './ride-geometry.mjs';

const cache=new WeakMap();
// Preserve raw IDs in the primary feed for backwards compatibility. Each
// other feed has its own ID space, including parent stations and trips.
export function combineNetworks(layers){
  let active=layers.filter(l=>l.enabled!==false&&l.feed);
  if(!active.length)return null;
  if(active.length===1&&active[0].id==='base')return active[0].feed;
  const primary=active.find(l=>l.id==='base'),held=new Set();
  for(const l of layers)for(const field of ['routes','stops','groups','patterns','geometry'])for(const row of l.feed?.[field]||[]){
    if(row.id)held.add(row.id);if(row.key)held.add(row.key);
  }
  const merged={name:active.length>1?'Layered network':active[0].feed.name,file:active.length+' active '+(active.length===1?'layer':'layers'),
    routes:[],stops:[],groups:[],patterns:[],geometry:[],warnings:[],hasFallback:false,counts:{trips:0}};
  for(const lyr of active){
    const {id,feed}=lyr;
    let prefix='layer:'+id+'/';
    while([...held].some(k=>k.startsWith(prefix)))prefix='@'+prefix;
    const tagged=(v)=>!v?v:lyr===primary?v:prefix+String(v);
    const label=lyr.label||feed.name;
    const model=taggedModel(lyr,tagged,prefix,label);
    for(const [i,r] of model.routes.entries())merged.routes.push({...r,rank:merged.routes.length,sourceLabel:r.sourceLabel||label});
    merged.stops.push(...model.stops);merged.groups.push(...model.groups);merged.patterns.push(...model.patterns);merged.geometry.push(...model.geometry);
    for(const warning of feed.warnings||[])if(!merged.warnings.includes(warning))merged.warnings.push(warning);
    merged.hasFallback||=feed.hasFallback;
    merged.counts.trips+=feed.counts.trips||0;
  }
  for(const field of ['routes','stops','patterns'])merged.counts[field]=merged[field].length;
  return merged;
}
function taggedModel(l,t,prefix,label){
  const f=l.feed;
  let memo=cache.get(f);
  const key=t('test')+'|'+prefix+'|'+label;
  if(memo?.key===key)return memo.model;
  const model={
    routes:f.routes.map(r=>({...r,id:t(r.id),sourceLabel:r.sourceLabel||label})),
    stops:f.stops.map(s=>({...s,id:t(s.id),parent:t(s.parent),routes:s.routes.map(t),transfers:s.transfers.map(t),...(s.stationTransfers?.length?{stationTransfers:s.stationTransfers.map(t)}:{}),sourceLabel:s.sourceLabel||label})),
    groups:f.groups.map(g=>({...g,id:t(g.id),...(g.stationTransfers?.length?{stationTransfers:g.stationTransfers.map(t)}:{})})),
    patterns:f.patterns.map(p=>({...p,key:t(p.key),route:t(p.route),stops:p.stops.map(t),shapeKeys:(p.shapeKeys||[]).map(t)})),
    geometry:f.geometry.map(g=>({...g,key:t(g.key),route:t(g.route),pattern:t(g.pattern)}))
  };
  cache.set(f,{key,model});return model;
}

let connection;
function db(){
  if(connection)return connection;
  connection=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(Error('Device storage is unavailable.'));return;}
    const req=indexedDB.open('arteri-field-project',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('local');
    req.onsuccess=()=>{const d=req.result;d.onversionchange=()=>{d.close();connection=null;};resolve(d);};
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Close other Arteri tabs to open device storage.'));
  }).catch(e=>{connection=null;throw e;});
  return connection;
}
async function stored(key,record,write){
  const d=await db();
  return new Promise((resolve,reject)=>{
    const tx=d.transaction('local',write?'readwrite':'readonly'),store=tx.objectStore('local');
    const req=write?store.put(record,key):store.get(key);
    tx.oncomplete=()=>resolve(req.result);
    tx.onerror=tx.onabort=()=>reject(tx.error||req.error||Error('Could not save on this device.'));
  });
}
export const restoreLocal=key=>stored(key,undefined,false);
export const saveLocal=(key,value)=>stored(key,value,true);

const dateText=(ts,zone)=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone}).format(ts);
const clock=(ts,zone)=>new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:zone}).format(ts);
const seconds=str=>str.split(':').reduce((n,p)=>60*n+Number(p),0);
const stamp=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
export function makeDraft(id=globalThis.crypto.randomUUID(),now=Date.now(),zone='Asia/Jakarta'){
  return {id,code:'',name:'',color:'D65A36',points:[],stops:[],date:dateText(now,zone),time:clock(now,zone).slice(0,5),zone,
    mode:'manual',savedAt:null,issues:0};
}
export function recordFix(draft,fix,memory){
  if(!validXY(fix?.xy)||!Number.isFinite(fix.ts)||!Number.isFinite(fix.accuracy)||fix.accuracy>65)return false;
  const last=draft.points.at(-1),dt=last?(fix.ts-last.ts)/1000:Infinity,dist=last?ground(last.xy,fix.xy):0;
  if(last&&(dt<=0||dt<=20&&dist>dt*42+35))return false;
  if(last&&dt>55&&dist>180)draft.issues++;
  let changed=false;
  if(!last||dist>Math.max(7,Math.min(20,fix.accuracy*.36))||dt>=12){
    if(draft.points.length>=25000)return false;
    draft.points.push({xy:fix.xy,ts:fix.ts,accuracy:fix.accuracy});
    memory.distance=(memory.distance||0)+dist;
    changed=true;
  }
  const still=fix.accuracy<=37&&(fix.speed==null||fix.speed<2.1);
  const dwell=memory.dwell;
  if(!still||!dwell||ground(fix.xy,dwell.xy)>Math.max(19,Math.min(35,fix.accuracy*.95))){
    memory.dwell=still?{at:fix.ts,xy:fix.xy,done:false}:null;
  }else if(!dwell.done&&fix.ts-dwell.at>=18000&&draft.points.length>=3){
    dwell.done=true;
    if(!draft.stops.some(s=>ground(s.xy,fix.xy)<36&&Math.abs((s.ts||0)-fix.ts)<100000)){
      addDraftStop(draft,dwell.xy,dwell.at,true,memory.distance);
      changed=true;
    }
  }
  return changed;
}
export function addDraftStop(draft,xy,ts=null,suggested=false,hint=null){
  if(!validXY(xy))return null;
  const next={id:globalThis.crypto.randomUUID(),name:suggested?'Possible stop':'Stop '+(draft.stops.length+1),xy,ts,suggested,hint};
  draft.stops.push(next);return next;
}
export function cleanTrace(points,tolerance=11){
  const coords=[];
  for(const {xy} of points)if(validXY(xy)&&(!coords.length||ground(coords.at(-1),xy)>1.5))coords.push(xy);
  if(coords.length<=2)return coords;
  const chosen=new Set([0,coords.length-1]),stack=[[0,coords.length-1]];
  while(stack.length){
    const [a,b]=stack.pop();let worst=tolerance,k=-1;
    for(let i=a+1;i<b;i++){
      const d=legProjection(coords[i],coords[a],coords[b]).d;
      if(d>worst){k=i;worst=d;}
    }
    if(k>=0){chosen.add(k);stack.push([a,k],[k,b]);}
  }
  return coords.filter((_,i)=>chosen.has(i));
}
export function placeDraftStops(draft,path,includeSuggested=false){
  return draft.stops.filter(s=>(includeSuggested||!s.suggested)&&validXY(s.xy)).map(s=>{
    // A time-linked marker on a recorded shape retains the right visit
    // when the route loops back through a previous stop.
    const hit=closestAlong(path,s.xy,s.hint);
    return {...s,at:hit?.at||0,off:hit?.d||0};
  }).sort((a,b)=>a.at-b.at||(a.ts??0)-(b.ts??0));
}
const table=(fields,rows)=>[fields,...rows].map(row=>row.map(val=>{
  const s=String(val??'');return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}).join(',')).join('\r\n')+'\r\n';
export function draftTables(draft,url){
  const code=draft.code.trim(),name=draft.name.trim();
  if(!code||!name)throw Error('Add a route code and name.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)||!Number.isFinite(Date.parse(draft.date))||
     new Date(Date.parse(draft.date)).toISOString().slice(0,10)!==draft.date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time))
    throw Error('Enter a valid service date and start time.');
  try{clock(0,draft.zone);}catch{throw Error('Enter a valid time zone, such as Asia/Jakarta.');}
  if(!/^[0-9a-f]{6}$/i.test(draft.color))throw Error('Choose a valid route color.');
  const coords=cleanTrace(draft.points,draft.mode==='manual'?1.5:11);
  if(coords.length<2)throw Error('Draw or record at least two different points.');
  const path=pathMeasure(coords),stops=placeDraftStops(draft,path);
  if(stops.length<2)throw Error('Confirm at least two stops.');
  if(stops.some(s=>s.off>110))throw Error('A confirmed stop is more than 110 m from the line. Move it closer to the route.');
  if(stops.some(s=>!s.name.trim()))throw Error('Give each confirmed stop a name.');
  if(path.total<25||stops.at(-1).at-stops[0].at<12)throw Error('Place the stops at different points along the route.');
  const start=seconds(draft.time)*60,first=stops[0].at;
  const observedBase=draft.mode==='gps'?draft.points.find(p=>p.ts)?.ts:null;
  const output={},trip='recorded-1',service='observed-day',route='draft-route',shape='recorded-shape';
  let previous=0,previousStop=null;
  output.agency=table(['agency_id','agency_name','agency_url','agency_timezone'],[['local','Arteri · local route draft',url,draft.zone]]);
  output.routes=table(['route_id','agency_id','route_short_name','route_long_name','route_desc','route_type','route_color'],[
    [route,'local',code,name,'User route draft. Only the recorded or entered service day is included.',3,draft.color.toUpperCase()]]);
  output.trips=table(['route_id','service_id','trip_id','trip_headsign','direction_id','shape_id'],
    [[route,service,trip,stops.at(-1).name,0,shape]]);
  output.calendar_dates=table(['service_id','date','exception_type'],[[service,draft.date.replaceAll('-',''),1]]);
  output.stops=table(['stop_id','stop_name','stop_lat','stop_lon'],
    stops.map((s,i)=>['s'+(i+1),s.name,s.xy[1].toFixed(7),s.xy[0].toFixed(7)]));
  output.stop_times=table(['trip_id','arrival_time','departure_time','stop_id','stop_sequence','shape_dist_traveled','timepoint'],stops.map((s,i)=>{
    const estimate=previousStop?Math.max(1,Math.round((s.at-previousStop.at)/5)):Math.round(Math.max(0,s.at-first)/5);
    const dt=observedBase&&s.ts&&s.ts>=observedBase?Math.round((s.ts-observedBase)/1000):null;
    const seconds=Math.max(i?previous+1:0,Math.min(40*3600,dt??previous+estimate));
    previous=seconds;previousStop=s;
    const time=stamp(start+seconds);
    return [trip,time,time,'s'+(i+1),i+1,s.at.toFixed(1),0];
  }));
  output.shapes=table(['shape_id','shape_pt_lat','shape_pt_lon','shape_pt_sequence','shape_dist_traveled'],
    coords.map((p,i)=>[shape,p[1].toFixed(7),p[0].toFixed(7),i+1,path.marks[i].toFixed(1)]));
  return output;
}
export function draftNetwork(draft,url){
  return makeNetwork(draftTables(draft,url),draft.code.trim()+'.zip');
}
export function isDraft(v){
  return v&&typeof v.id==='string'&&typeof v.code==='string'&&typeof v.name==='string'&&
    typeof v.date==='string'&&typeof v.time==='string'&&typeof v.zone==='string'&&typeof v.color==='string'&&
    ['manual','gps'].includes(v.mode)&&Array.isArray(v.points)&&v.points.length<=25000&&v.points.every(p=>validXY(p?.xy))&&
    Array.isArray(v.stops)&&v.stops.length<=500&&v.stops.every(s=>typeof s?.id==='string'&&typeof s.name==='string'&&validXY(s.xy));
}
