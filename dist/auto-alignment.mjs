import {matchShape,eligible} from './osm-match.mjs';
import {transitMode} from './transit-mode.mjs';
export const VERSION='osm-match-v5';
export const metres=(a,b)=>Math.hypot((a[0]-b[0])*111320*Math.cos((a[1]+b[1])*Math.PI/360),(a[1]-b[1])*111320);
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<85;
// Route and stop identities never change. Each shape's ordered GTFS calls are
// kept separately; nearby platforms are not substituted.
export function jobsFor(feed){
 const calls=new Map(),stops=new Map(feed.stops.map(s=>[s.id,s.xy])),routes=new Map(feed.routes.map(r=>[r.id,r]));
 for(const p of feed.patterns)for(const k of p.shapeKeys||[]){
  const row=calls.get(k)||[];row.push(p.stops.map(id=>stops.get(id)).filter(valid));calls.set(k,row);
 }
 return feed.geometry.map((g,i)=>({i,coords:g.coords,profile:transitMode(routes.get(g.route)?.type),sequences:calls.get(g.key)||[],source:g.source}))
 .filter(j=>j.source&&j.profile.mode&&j.sequences.length&&j.coords.length>=2&&j.coords.every(valid));
}
// Use cumulative positions in the original ordered polyline to assign stops
// to a matching interval, never merely the closest stop ID.
function locate(seq,line){
 let cursor=0;
 return seq.map(p=>{
  let best={at:cursor,error:Infinity};const k=111320*Math.cos(p[1]*Math.PI/180);
  for(let i=Math.min(Math.floor(cursor),line.length-2);i<line.length-1;i++){
   const a=line[i],b=line[i+1],dx=(b[0]-a[0])*k,dy=(b[1]-a[1])*111320;
   const x=(p[0]-a[0])*k,y=(p[1]-a[1])*111320,d=dx*dx+dy*dy;
   const t=Math.max(i===Math.floor(cursor)?cursor-i:0,Math.min(1,d?(x*dx+y*dy)/d:0));
   const error=Math.hypot(x-dx*t,y-dy*t);
   if(error<best.error-1e-6)best={at:i+t,error};
  }
  cursor=best.at;return {...best,p};
 });
}
function boardingOK(seqs,before,after,mode){
 const cap=mode==='rail'?75:45;
 return seqs.every(s=>{
  const a=locate(s,before),b=locate(s,after);
  return b.every((v,i)=>v.error<=Math.min(cap,a[i].error+10));
 });
}
// Prefer connected large windows. On uncertain geometry, recursively retry
// smaller windows, never match a gap without observations. Partial windows
// must meet the original endpoints, so unmatched sections remain unchanged.
export async function matchJob(job,graphFor,{maxWindows=220,minLength=45}={}){
 const raw=job.coords,profile=job.profile;
 if(!profile.mode||!job.source||!raw.every(valid))return {patches:[],reason:'unsupported'};
 const locations=job.sequences.map(s=>locate(s,raw)),patches=[];let tries=0;
 const lengths=[0];for(let i=1;i<raw.length;i++)lengths.push(lengths[i-1]+metres(raw[i-1],raw[i]));

 async function span(start,last){
  if(++tries>maxWindows||last<=start)return;
  const len=lengths[last]-lengths[start];if(len<22)return;
  const section=raw.slice(start,last+1);
  const seqs=locations.map(s=>s.filter(v=>v.at>=start&&v.at<=last).map(v=>v.p)).sort((a,b)=>b.length-a.length);
  if(len<=3200){
   const graph=await graphFor(section,profile);
   if(graph?.elements?.length){
    const result=matchShape(section,seqs[0]||[],graph,{...profile,maxGap:profile.mode==='rail'?350:250});
    if(result.status==='matched'&&(len>=100||result.diagnostics.maxOffsetM<=12&&result.diagnostics.meanOffsetM<=6)){
     const coords=result.coords.map(p=>p.map(v=>Math.round(v*1e7)/1e7));
     // A bounded correction permits GPS displacement yet rejects distant joins.
     if(metres(section[0],coords[0])<=12&&metres(section.at(-1),coords.at(-1))<=12&&boardingOK(seqs,section,coords,profile.mode)){
      patches.push({start,end:last+1,coordinates:coords});return;
     }
    }
   }
  }
  if(len<minLength||last-start<2)return;
  const target=(lengths[start]+lengths[last])/2;
  let mid=start+1;while(mid<last-1&&lengths[mid]<target)mid++;
  // Half-open disjoint windows share a source edge left raw; avoid double
  // replacement of a join. Adjacent windows can instead share one anchor.
  await span(start,mid);await span(mid,last);
 }
 await span(0,raw.length-1);
 // Complete ordered boarding sequences are checked again after
 // assembly. Remove uncertain windows around newly worsened calls,
 // not a whole route solely because one local section was doubtful.
 let kept=patches;
 for(let pass=0;pass<4;pass++){
  const combined=composePatches(raw,kept,12);if(!combined)break;
  const bad=[];
  job.sequences.forEach((seq,k)=>{
   const prior=locations[k],after=locate(seq,combined);
   after.forEach((v,i)=>{if(v.error>prior[i].error+10)bad.push(prior[i].at);});
  });
  if(!bad.length)return {patches:kept,acceptedM:kept.reduce((n,p)=>n+lengths[p.end-1]-lengths[p.start],0),totalM:lengths.at(-1),tries};
  const filtered=kept.filter(p=>!bad.some(at=>at>=p.start-1&&at<=p.end));
  if(filtered.length===kept.length)break;
  kept=filtered;
 }
 return {patches:[],acceptedM:0,totalM:lengths.at(-1),tries,reason:'global-boarding-order'};
}
// Corrections are raw-index ranges, not edits to the feed. Allow adjacent
// windows sharing one anchor only when their snapped endpoints agree;
// otherwise keep that original anchor as a short safe connector.
export function composePatches(raw,patches,maxJoin=5){
 const sorted=[...patches].sort((a,b)=>a.start-b.start||b.end-a.end),out=[];let pos=0,last=null;
 for(const p of sorted){
  if(!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<Math.max(0,pos-1)||p.end>raw.length||p.end-p.start<2||!Array.isArray(p.coordinates)||p.coordinates.length<2||!p.coordinates.every(valid)||metres(raw[p.start],p.coordinates[0])>maxJoin||metres(raw[p.end-1],p.coordinates.at(-1))>maxJoin)continue;
  if(p.start===pos-1&&last){
   if(metres(out.at(-1),p.coordinates[0])>1)out.push(raw[p.start]);
   out.push(...p.coordinates);
  }else{out.push(...raw.slice(pos,p.start),...p.coordinates);}
  pos=p.end;last=p;
 }
 if(!last)return null;
 out.push(...raw.slice(pos));return out;
}
// Index real OSM way segments before matching. Keys retain original OSM node
// ids, so geometric crossings do not become junctions.
export const CELL=.01;
export const cellKey=(x,y)=>Math.floor(x/CELL)+','+Math.floor(y/CELL);
export function cellsFor(coords,pad=.00065){
 const out=new Set();
 for(let i=1;i<coords.length;i++){
  const a=coords[i-1],b=coords[i];if(Math.abs(a[0]-b[0])>180)continue;
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))/(CELL*.5)));
  // Do not interpolate huge unsupported gaps.
  if(n>256)continue;
  for(let j=0;j<=n;j++){const x=a[0]+(b[0]-a[0])*j/n,y=a[1]+(b[1]-a[1])*j/n;
   for(let u=Math.floor((x-pad)/CELL);u<=Math.floor((x+pad)/CELL);u++)for(let v=Math.floor((y-pad)/CELL);v<=Math.floor((y+pad)/CELL);v++)out.add(u+','+v);
  }
 }
 return out;
}
export function indexGraph(osm){
 const cells=new Map();
 for(const w of osm?.elements||[]){
  if(w.type!=='way'||!Array.isArray(w.nodes)||!Array.isArray(w.geometry)||w.nodes.length!==w.geometry.length)continue;
  if(!eligible(w.tags||{},'bus',[])&&!eligible(w.tags||{},'rail',['rail','narrow_gauge','subway','light_rail','tram','monorail']))continue;
  for(let i=1;i<w.nodes.length;i++){
   const a=w.geometry[i-1],b=w.geometry[i];if(!a||!b||!valid([a.lon,a.lat])||!valid([b.lon,b.lat]))continue;
   const s={type:'way',id:w.id,tags:w.tags,nodes:[w.nodes[i-1],w.nodes[i]],geometry:[a,b]};
   for(const k of cellsFor([[a.lon,a.lat],[b.lon,b.lat]],0)){
    let list=cells.get(k);if(!list)cells.set(k,list=[]);list.push(s);
   }
  }
 }
 return cells;
}
export function selectGraph(index,coords,profile){
 const segments=new Map();
 for(const key of cellsFor(coords))for(const w of index.get(key)||[]){
  if(eligible(w.tags||{},profile.mode,profile.railTypes||[]))segments.set(w.id+'/'+w.nodes.join('/'),w);
 }
 return {elements:[...segments.values()]};
}
