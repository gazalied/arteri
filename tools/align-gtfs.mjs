// Offline tool. Input files and comparison exports stay on this computer.
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {makeNetwork,unzipTables} from '../dist/feed.mjs';
import {transitMode} from '../dist/transit-mode.mjs';
import {shapeIdentity} from '../dist/road-alignment.mjs';
import {matchShape} from './osm-alignment.mjs';

const [gtfs,osm,out,...args]=process.argv.slice(2);
if(!gtfs||!osm||!out||args.length%2||args.some((x,i)=>i%2===0&&!['--route','--shape','--slice','--comparison'].includes(x))){
  console.error('Usage: node tools/align-gtfs.mjs feed.zip osm.json output.json [--route CODE] [--shape ID] [--slice START:END] [--comparison raw-and-proposed.geojson]');
  process.exit(2);
}
const opts=new Map();for(let i=0;i<args.length;i+=2)opts.set(args[i],args[i+1]);
if(opts.has('--slice')&&(!opts.has('--route')||!opts.has('--shape')||!/^\d+:\d+$/.test(opts.get('--slice'))))
  throw Error('--slice requires an exact --route and --shape; use zero-based start:end (end exclusive).');
const fflate=createRequire(import.meta.url)('../dist/loom/vendor/fflate.js');
const feed=makeNetwork(unzipTables(await readFile(gtfs),fflate),gtfs);
const map=JSON.parse(await readFile(osm,'utf8'));
if(!Array.isArray(map.elements))throw Error('Expected an Overpass JSON export with ways, node IDs and geometry (out geom).');
const routes=new Map(feed.routes.map(r=>[r.id,r])),stops=new Map(feed.stops.map(s=>[s.id,s.xy]));
const calls=new Map();
for(const p of feed.patterns)for(const key of p.shapeKeys||[]){
  const list=calls.get(key)||[];list.push(p.stops.map(id=>stops.get(id)).filter(Boolean));calls.set(key,list);
}
const metres=(a,b)=>Math.hypot((a[0]-b[0])*111320*Math.cos(a[1]*Math.PI/180),(a[1]-b[1])*111320);
const nearest=(p,raw,start=0)=>{
  let best={index:start,distance:Infinity};
  const scale=111320*Math.cos(p[1]*Math.PI/180);
  for(let i=Math.min(start,raw.length-2);i<raw.length-1;i++){
    const a=raw[i],b=raw[i+1],dx=(b[0]-a[0])*scale,dy=(b[1]-a[1])*111320,len=dx*dx+dy*dy;
    const x=(p[0]-a[0])*scale,y=(p[1]-a[1])*111320;
    const t=len?Math.max(0,Math.min(1,(x*dx+y*dy)/len)):0,d=Math.hypot(x-dx*t,y-dy*t);
    if(d<best.distance-1e-7)best={index:i,distance:d,offset:i+t};
  }
  return best;
};
const tagged=(stops,raw)=>{
  let last=0;
  return stops.map(xy=>{const v=nearest(xy,raw,last);last=v.index;return {xy,...v};});
};
const shapeIds=g=>{try{return JSON.parse(g.key);}catch{return [];}};
const registry=[],comparison=[],log={matched:0,unmatched:0,skipped:0,reasons:{}};
const reject=reason=>{log.unmatched++;log.reasons[reason]=(log.reasons[reason]||0)+1;};
for(const g of feed.geometry){
  const id=shapeIds(g)[1],route=routes.get(g.route);
  if(opts.has('--route')&&opts.get('--route')!==route?.code||opts.has('--shape')&&opts.get('--shape')!==id)continue;
  const profile=transitMode(route?.type);
  if(!g.source||!profile.mode||!calls.has(g.key)){log.skipped++;continue;}
  const original=g.coords,[start,end]=opts.has('--slice')?opts.get('--slice').split(':').map(Number):[0,original.length];
  if(start<0||end>original.length||end-start<2){reject('invalid-slice');continue;}
  const raw=original.slice(start,end),sequences=calls.get(g.key).map(seq=>opts.has('--slice')
    ?tagged(seq,original).filter(s=>s.offset>=start&&s.offset<=end-1).map(s=>s.xy):seq).sort((a,b)=>b.length-a.length);
  const result=matchShape(raw,sequences[0],map,profile);
  if(result.status!=='matched'){reject(result.reason);continue;}
  const coords=result.coords.map(p=>p.map(x=>Number(x.toFixed(7))));
  if(metres(raw[0],coords[0])>5||metres(raw.at(-1),coords.at(-1))>5){reject('endpoint-offset');continue;}
  if(sequences.some(s=>{
    const before=tagged(s,raw),after=tagged(s,coords);
    return after.some((p,i)=>p.distance>Math.min(profile.mode==='rail'?75:45,before[i].distance+10));
  })){reject('other-boarding-pattern');continue;}
  log.matched++;
  const properties={routeCode:route.code,sourceShape:id,mode:profile.mode,osmWays:result.wayIds,...result.diagnostics};
  for(const [variant,coordinates] of [['raw',raw],['proposed',coords]])comparison.push({type:'Feature',
    properties:{...properties,variant},geometry:{type:'LineString',coordinates}});
  registry.push({routeCode:route.code,mode:profile.mode,pointCount:original.length,
    shapeDigest:createHash('sha256').update(shapeIdentity(original)).digest('hex'),start,end,osmWays:result.wayIds,coordinates:coords});
}
await writeFile(out,JSON.stringify(registry,null,2)+'\n');
if(opts.has('--comparison'))await writeFile(opts.get('--comparison'),JSON.stringify({type:'FeatureCollection',features:comparison},null,2)+'\n');
console.error(JSON.stringify(log));
