const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]), lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const coordsOK=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<85;
const roads=new Set('motorway trunk primary secondary tertiary unclassified residential living_street service motorway_link trunk_link primary_link secondary_link tertiary_link busway bus_guideway'.split(' '));
const no=new Set(['no','private','agricultural','customers','forestry','destination','delivery']);
const yes=new Set(['yes','designated','permissive','official']);
export function eligible(t,mode,railTypes){
 if(mode==='rail')return railTypes.includes(t.railway)&&(!t.service||t.service==='crossover')&&!t.highway&&t.usage!=='industrial'&&t.usage!=='military'&&!['abandoned','disused','construction','proposed'].some(x=>t[x]==='yes');
 if(!roads.has(t.highway)||t.area==='yes'||t.foot==='designated'&&!yes.has(t.bus??t.psv))return false;
 const access=t.bus??t.psv;if(access)return !no.has(access)&&(yes.has(access)||access==='restricted'?access!=='restricted':false);
 return ![t.motorcar,t.motor_vehicle,t.vehicle,t.access].some(x=>no.has(x));
}
function projection(p,a,b){
 const d=dist(a,b), x=b[0]-a[0], y=b[1]-a[1];
 const t=d?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/d**2)):0;
 const q=lerp(a,b,t);return {t,q,error:dist(q,p)};
}
function arcLength(points){return points.slice(1).reduce((s,p,i)=>s+dist(points[i],p),0);}
function stopLocations(path,stops){
 let along=0,offset=[0];for(let i=1;i<path.length;i++){along+=dist(path[i-1],path[i]);offset.push(along);}
 let cursor=-3, maxError=0;
 for(const p of stops){
  let best=null;
  for(let i=1;i<path.length;i++){
   const c=projection(p,path[i-1],path[i]);const m=offset[i-1]+c.t*(offset[i]-offset[i-1]);
   if(m+3>=cursor&&(!best||c.error<best.error-1e-5))best={m,error:c.error};
  }
  if(!best)return Infinity;cursor=Math.max(cursor,best.m);maxError=Math.max(maxError,best.error);
 }
 return maxError;
}
export function matchShape(coords,orderedStopCoords,osm,{mode='bus',railTypes=['rail'],radius=mode==='rail'?22:30,maxGap=150,maxSamples=2600}={}){
 const raw=(reason,diagnostics={})=>({status:'raw',coords,reason,wayIds:[],diagnostics});
 if(!['bus','rail'].includes(mode)||!Array.isArray(railTypes)||!Number.isFinite(radius)||radius<5||radius>60||!Array.isArray(coords)||coords.length<2||coords.length>maxSamples||!coords.every(coordsOK)||!Array.isArray(orderedStopCoords)||!orderedStopCoords.every(coordsOK)||!Array.isArray(osm?.elements))return raw('invalid-input');
 const [lon,lat]=coords[0], k=111195*Math.cos(lat*Math.PI/180), project=([x,y])=>[(x-lon)*k,(y-lat)*111195], unproject=([x,y])=>[x/k+lon,y/111195+lat];
 const S=coords.map(project), stops=orderedStopCoords.map(project), samples=[S[0]];
 // Sub-metre stop dwell samples can briefly reverse heading without a vehicle turn.
 // Suppress nearby interior vertices for matching only; retain the raw source and stop order.
 const trace=[S[0]];
 for(let i=1;i<S.length-1;i++)if(dist(trace.at(-1),S[i])>=2)trace.push(S[i]);
 if(dist(trace.at(-1),S.at(-1))<2&&trace.length>1)trace.pop();
 trace.push(S.at(-1));
 if(S.some((p,i)=>i&&dist(p,S[i-1])>maxGap))return raw('sparse-shape');
 for(let i=1;i<trace.length;i++){const d=dist(trace[i-1],trace[i]);const n=Math.ceil(d/14);for(let j=1;j<=n;j++)samples.push(lerp(trace[i-1],trace[i],j/n));if(samples.length>maxSamples)return raw('shape-bound');}
 if(samples.length<3||arcLength(samples)<22)return raw('short-shape');
 const adj=new Map(), E=[], xy=new Map(), cells=new Map(), step=64;
 const mark=(g,id)=>{const p=[g.lon,g.lat];if(!coordsOK(p))return null;const q=project(p), old=xy.get(id);if(old&&dist(old,q)>1)return null;xy.set(id,q);return q;};
 const bbox=[Infinity,Infinity,-Infinity,-Infinity];for(const p of S){bbox[0]=Math.min(bbox[0],p[0]-radius*2);bbox[1]=Math.min(bbox[1],p[1]-radius*2);bbox[2]=Math.max(bbox[2],p[0]+radius*2);bbox[3]=Math.max(bbox[3],p[1]+radius*2);}
 const put=(u,v,a,b,d,way)=>{
  if(Math.max(a[0],b[0])<bbox[0]||Math.max(a[1],b[1])<bbox[1]||Math.min(a[0],b[0])>bbox[2]||Math.min(a[1],b[1])>bbox[3])return;
  const idx=E.push({u,v,a,b,d,way})-1;const out=adj.get(u)??[];out.push(idx);adj.set(u,out);
  const l=Math.floor((Math.min(a[0],b[0])-radius)/step),r=Math.floor((Math.max(a[0],b[0])+radius)/step);
  const t=Math.floor((Math.min(a[1],b[1])-radius)/step), q=Math.floor((Math.max(a[1],b[1])+radius)/step);
  if((r-l+1)*(q-t+1)>20000)throw Error('road-data-bound');
  for(let x=l;x<=r;x++)for(let y=t;y<=q;y++){const key=x+','+y, bin=cells.get(key)??[];bin.push(idx);cells.set(key,bin);}
 };
 if(osm.elements.length>200000)return raw('road-data-bound');
 try{
 for(const w of osm.elements){const t=w.tags??{}, n=w.nodes,g=w.geometry;
  if(w.type!=='way'||!eligible(t,mode,railTypes)||!Array.isArray(n)||!Array.isArray(g)||n.length!==g.length||g.some(x=>!x))continue;
  const one=(mode==='bus'?t['oneway:bus']??t['oneway:psv']:undefined)??t.oneway??(t.junction==='roundabout'?'yes':'no');
  if((t['oneway:conditional']||t['access:conditional'])&&!yes.has(t.bus??t.psv))continue;
  for(let i=1;i<n.length;i++){
   const u=n[i-1],v=n[i], a=mark(g[i-1],u),b=mark(g[i],v);
   if(!a||!b||!u||!v)continue;const d=dist(a,b);if(d<.05)continue;
   if(one!=='-1')put(u,v,a,b,d,w.id);if(!['yes','1','true'].includes(one))put(v,u,b,a,d,w.id);
  }
 }
 }catch(e){return raw(e.message);}
 if(!E.length)return raw('no-network');
 // Route transitions use only shared OSM node IDs. Nearby/crossing segments never imply connectivity.
 function link(prev,cur,max){
  const a=E[prev.idx],b=E[cur.idx];
  if(prev.idx===cur.idx)return cur.t>=prev.t?{d:(cur.t-prev.t)*a.d,nodes:[],edges:[]}:null;
  if(a.u===b.v&&a.v===b.u)return null;
  const base=(1-prev.t)*a.d+cur.t*b.d, queue=[{u:a.v,d:0,nodes:[a.v],edges:[]}], seen=new Set();
  while(queue.length){queue.sort((a,b)=>b.d-a.d);const p=queue.pop();if(p.d+base>max||seen.size>1000)return null;
   if(seen.has(p.u))continue;seen.add(p.u);if(p.u===b.u)return {...p,d:p.d+base};
   for(const j of adj.get(p.u)??[]){const e=E[j];if(seen.has(e.v)||e.v===a.u||j===cur.idx)continue;
    if(e.d+p.d+base<=max)queue.push({u:e.v,d:e.d+p.d,nodes:[...p.nodes,e.v],edges:[...p.edges,j]});
   }
  }
  return null;
 }
 let beam=[];
 for(let i=0;i<samples.length;i++){
  const p=samples[i], a=samples[Math.max(i-1,0)],b=samples[Math.min(i+1,samples.length-1)], heading=dist(a,b);
  const bin=cells.get(Math.floor(p[0]/step)+','+Math.floor(p[1]/step))??[], C=[];
  for(const idx of bin){const e=E[idx], v=projection(p,e.a,e.b);
   const cosine=heading?((b[0]-a[0])*(e.b[0]-e.a[0])+(b[1]-a[1])*(e.b[1]-e.a[1]))/heading/e.d:1;
   if(v.error<=radius&&cosine>-.15)C.push({...v,idx,score:v.error+8*(1-cosine)});
  }
  C.sort((a,b)=>a.score-b.score);const next=[];
  for(const cur of C.slice(0,9)){
   if(i===0){next.push({cur,score:cur.score,prev:null,via:null});continue;}
   const d=dist(samples[i-1],p), hypotheses=[];
   for(const p of beam){const via=link(p.cur,cur,1.9*d+15);if(via)hypotheses.push({cur,score:p.score+cur.score+.8*Math.abs(via.d-d),prev:p,via});}
   hypotheses.sort((a,b)=>a.score-b.score);next.push(...hypotheses.slice(0,2));
  }
  next.sort((a,b)=>a.score-b.score);beam=next.slice(0,18);if(!beam.length)return raw('disconnected-or-outside-network',{sample:i});
 }
 function unfold(state){
  const history=[];for(let p=state;p;p=p.prev)history.push(p);history.reverse();
  const pts=[], wayIds=new Set();let error=0, max=0;
  for(const p of history){for(const id of p.via?.nodes??[])pts.push(xy.get(id));pts.push(p.cur.q);wayIds.add(E[p.cur.idx].way);
   for(const idx of p.via?.edges??[])wayIds.add(E[idx].way);error+=p.cur.error;max=Math.max(max,p.cur.error);}
  return {pts,wayIds:[...wayIds],error:error/history.length,max};
 }
 const best=unfold(beam[0]), ratio=arcLength(best.pts)/arcLength(S);
 const stopError=stopLocations(best.pts,stops),sourceStopError=stopLocations(S,stops);
 const diagnostics={samples:samples.length,maxOffsetM:best.max,meanOffsetM:best.error,lengthRatio:ratio,maxStopOffsetM:stopError};
 if(best.max>(mode==='rail'?14:24)||best.error>(mode==='rail'?7:12)||ratio<.84||ratio>1.18)return raw('weak-match',diagnostics);
 if(!Number.isFinite(stopError)||stopError>Math.min(mode==='rail'?75:45,sourceStopError+10))return raw('boarding-order-or-distance',diagnostics);
 for(const p of beam.slice(1)){
  if((p.score-beam[0].score)/samples.length>2.5)break;const alt=unfold(p), altWays=new Set(alt.wayIds);
  if(best.wayIds.length===alt.wayIds.length&&best.wayIds.every(w=>altWays.has(w)))continue;
  const apart=best.pts.filter((pt,i)=>i%4===0).filter(pt=>!alt.pts.slice(1).some((q,j)=>projection(pt,alt.pts[j],q).error<4)).length;
  if(apart>=2)return raw('ambiguous-parallel-network',diagnostics);
 }
 const out=best.pts.filter((p,i,a)=>!i||dist(p,a[i-1])>.035).map(unproject);
 return {status:'matched',coords:out,wayIds:best.wayIds,diagnostics};
}
