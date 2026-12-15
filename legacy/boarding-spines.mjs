import {matchCalls} from '../src/cartography/schematic-layout.mjs';
import {Frontier} from '../src/transit/pattern-paths.mjs';
import {recoverCorridors,stableAxes} from './recover-corridors.mjs';

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const diagonal=Math.SQRT1_2;
const axes=[[1,0],[diagonal,diagonal],[0,1],[-diagonal,diagonal],[-1,0],[-diagonal,-diagonal],[0,-1],[diagonal,-diagonal]];
const near=(p,a,b)=>{
  const d=sub(b,a),t=clamp(dot(sub(p,a),d)/(dot(d,d)||1),0,1);
  return {t,m:dist(p,[a[0]+d[0]*t,a[1]+d[1]*t])};
};

// The GPS trace must support a straight run, and the original calls must
// progress along it. Choose a single grid axis and preserve call spacing
// using cumulative shape distance, before the drawing splits at stops.
export function fitBoardingSpines(graph,places,feed,geoms,design,pitch,prior=null){
  const {vertices,edges,marks,pinned}=graph,positions=design.slice(),locked=new Set(prior?.locked);
  const shape=new Map(geoms.filter(g=>g.source&&g.key).map(g=>[g.key,g.points]));
  const eligible=new Set(geoms.filter(g=>g.source).map(g=>g.route));
  const source=new Map(places.flatMap(s=>s.stopIds.map(id=>[id,s.raw])));
  const placeOf=new Map(places.flatMap(s=>s.stopIds.map(id=>[id,s.id])));
  const anchorFor=(id,r)=>marks.get(placeOf.get(id))?.anchors.find(a=>a.r===r)?.node;
  const boardAt=new Map();
  for(const [i,m] of marks)for(const {node} of m.anchors){
    let at=boardAt.get(node);if(!at)boardAt.set(node,at=[]);
    if(!at.includes(i))at.push(i);
  }
  const adjacency=new Map(),domain=new Map();
  for(const e of edges)if(!e.estimate)for(const [a,b] of [[e.a,e.b],[e.b,e.a]]){
    let row=adjacency.get(a);if(!row)adjacency.set(a,row=[]);
    row.push({b,m:dist(vertices[a],vertices[b]),routes:e.routes});
    domain.set(a,Math.max(domain.get(a)||0,e.routes.length));
  }
  const shapeCache=new Map(),plans=[],recovery=new Map(),services=new Map();
  const pairKey=(a,b)=>a<b?a+':'+b:b+':'+a;
  const rapid=new Set(feed.routes.filter(r=>/^(?:brt|bus rapid transit)$/i.test(r.service?.trim()||'')||
    ['0','1','2','12'].includes(String(r.type??''))).map(r=>r.id));
  const shapeOrder=new Map(geoms.map((g,i)=>[g.key,g.i??i]));
  const ordinal=p=>shapeOrder.get(p.shapeKeys?.find(k=>shapeOrder.has(k)))??Infinity;
  const ranked=feed.patterns.filter(p=>eligible.has(p.route)).sort((a,b)=>
    (graph.routeOrder.get(a.route)-graph.routeOrder.get(b.route))||(ordinal(a)-ordinal(b))||
    a.stops.length-b.stops.length||a.stops.reduce((d,id,i)=>d||(placeOf.get(id)??-1)-(placeOf.get(b.stops[i])??-1),0));
  for(const p of ranked){
    if(!eligible.has(p.route)||p.stops.length<3)continue;
    const calls=p.stops.filter(id=>source.has(id)),nodes=calls.map(id=>anchorFor(id,p.route));
    if(calls.length<3)continue;
    for(let i=1;i<nodes.length;i++)if(nodes[i]!=null&&nodes[i-1]!=null&&nodes[i]!==nodes[i-1]){
      const k=pairKey(nodes[i],nodes[i-1]);let group=services.get(k);
      if(!group)services.set(k,group=new Set());
      group.add(p.route);
    }
    const key=p.shapeKeys?.find(k=>shape.has(k)),pts=shape.get(key);
    if(!pts)continue;
    let travel=shapeCache.get(key);
    if(!travel){
      travel=[0];for(let i=1;i<pts.length;i++)travel.push(travel.at(-1)+dist(pts[i-1],pts[i]));
      shapeCache.set(key,travel);
    }
    const matched=matchCalls(pts,calls,source);
    let latest=0;
    const stations=calls.map((id,i)=>{
      const p=source.get(id),k=matched[i];let best={m:Infinity,s:travel[k]};
      for(let j=Math.max(1,k-2);j<=Math.min(pts.length-1,k+3);j++){
        const hit=near(p,pts[j-1],pts[j]),s=travel[j-1]+hit.t*(travel[j]-travel[j-1]);
        if(s<latest-18||hit.m>=best.m)continue;
        best={m:hit.m,s};
      }
      latest=Math.max(latest,best.s);
      return {node:nodes[i],p,k,s:latest};
    });
    for(let i=0;i<stations.length-1;i++){
      const a=stations[i];if(a.node==null)continue;
      let long=0;
      for(let j=Math.min(stations.length-1,i+13);j>=i+1;j--){
        if(long>=2&&j-i>3)continue;
        const b=stations[j],span=b.s-a.s,dx=sub(b.p,a.p),chord=dist(a.p,b.p);
        if(b.node==null||span<250||span>4900||chord<span*.85)continue;
        const mid=stations.slice(i,j+1);
        if(mid.some(s=>s.node==null)||mid.at(-1).node===a.node)continue;
        let worst=0;
        for(const {p} of mid)worst=Math.max(worst,near(p,a.p,b.p).m);
        for(let k=a.k;k<=b.k;k++)worst=Math.max(worst,near(pts[k],a.p,b.p).m);
        if(worst>clamp(44+span*.065,64,158))continue;
        const angle=Math.atan2(dx[1],dx[0]),base=(Math.round(angle/(Math.PI/4))+8)%8;
        const axisIds=[base,(base+1)%8,(base+7)%8];
        const support=mid.reduce((n,s)=>n+Math.log1p(domain.get(s.node)||1),0)/mid.length;
        const plan={r:p.route,mid,a,b,span,axisIds,support,worst};
        if(span>=500&&new Set(mid.map(s=>s.node)).size>=3)plans.push(plan);
        if((j-i<=3||worst<span*.07)&&span<=3400){
          const ids=mid.map(s=>s.node),keyA=ids.join(':'),keyB=[...ids].reverse().join(':');
          const hashed=keyA<keyB?keyA:keyB,previous=recovery.get(hashed);
          if(!previous||worst<previous.worst)recovery.set(hashed,plan);
        }
        if(j-i>3&&plans.at(-1)===plan)long++;
      }
    }
  }
  // A locally corroborated straight run beats a long neighbouring path.
  // Repeated patterns of the same service count once at each pair of calls.
  for(const p of plans){
    let common=0;for(let i=1;i<p.mid.length;i++){
      common+=services.get(pairKey(p.mid[i-1].node,p.mid[i].node))?.size||1;
    }
    const cohort=common/(p.mid.length-1),fit=1/(1+(p.worst/(24+p.span*.029))**2);
    p.score=p.span**.19*(.08+fit**2.25)*(1+Math.log1p(cohort-1)*.96+p.support*.12)*
      (rapid.has(p.r)?1.45:1);
  }
  plans.sort((a,b)=>b.score-a.score||a.a.node-b.a.node||a.b.node-b.b.node||
    (graph.routeOrder?.get(a.r)??0)-(graph.routeOrder?.get(b.r)??0));
  const stable=stableAxes(positions,vertices,edges,boardAt,pitch,prior?1020:1420,3);
  if(prior)for(const id of prior.straight)stable.add(id);
  const assigned=new Map(),protectedNodes=new Set(pinned);
  for(const id of stable){
    const q=positions[id].map(n=>Math.round(n/pitch)*pitch);
    positions[id]=q;assigned.set(id,q);locked.add(id);
  }
  const findLine=(p)=>{
    let best=null;
    for(const z of p.axisIds){
      const u=axes[z],v=[-u[1],u[0]],l=dot(p.a.p,u),r=dot(p.b.p,u),reach=r-l;
      if(reach<p.span*.82)continue;
      const lattice=pitch/(z%2?Math.SQRT2:1);
      const raw=p.mid.map(s=>dot(s.p,v)),mean=raw.reduce((n,x)=>n+x,0)/raw.length;
      let low=-Infinity,high=Infinity;
      for(let i=0;i<raw.length;i++){
        low=Math.max(low,raw[i]-292);high=Math.min(high,raw[i]+292);
        const id=p.mid[i].node,pos=assigned.get(id);
        if(pos){
          const side=dot(pos,v);
          low=Math.max(low,side-.1);high=Math.min(high,side+.1);
        }else if(protectedNodes.has(id)){
          const side=dot(positions[id],v);
          low=Math.max(low,side-pitch*.9);high=Math.min(high,side+pitch*.9);
        }
      }
      const min=Math.ceil(low/lattice-1e-8),max=Math.floor(high/lattice+1e-8);
      if(min>max)continue;
      const side=clamp(Math.round(mean/lattice),min,max)*lattice;
      const error=Math.sqrt(raw.reduce((n,x)=>n+(x-side)**2,0)/raw.length)+(z%2?64:0);
      if(!best||error<best.error)best={u,v,side,l,r,error};
    }
    return best;
  };
  const walk=(a,b,route,nearSource)=>{
    if(a===b)return [a];
    const goal=vertices[b],q=new Frontier(),scores=new Map([[a,0]]),prev=new Map();
    const cap=Math.max(360,dist(vertices[a],goal)*1.75+165);
    q.push({v:a,d:0,f:dist(vertices[a],goal)});
    while(q.data.length){
      const {v,d}=q.pop();if(d!==scores.get(v))continue;
      if(v===b){
        const path=[b];while(path.at(-1)!==a)path.push(prev.get(path.at(-1)));
        return path.reverse();
      }
      for(const hop of adjacency.get(v)||[]){
        if(!hop.routes.includes(route)||!nearSource(vertices[hop.b])&&hop.b!==b)continue;
        const d1=d+hop.m,rest=dist(vertices[hop.b],goal);
        if(d1+rest>cap||d1>=(scores.get(hop.b)??Infinity))continue;
        scores.set(hop.b,d1);prev.set(hop.b,v);q.push({v:hop.b,d:d1,f:d1+rest});
      }
    }
    return null;
  };
  const straight=new Set(stable);
  let fitted=0;
  for(const p of prior?[]:plans){
    if(p.mid.every(s=>assigned.has(s.node)))continue;
    const line=findLine(p);if(!line)continue;
    const {u,v,side,l,r}=line,point=t=>[u[0]*t+v[0]*side,u[1]*t+v[1]*side];
    const along=s=>assigned.has(s.node)?dot(assigned.get(s.node),u):l+(s.s-p.a.s)/p.span*(r-l);
    const strip=q=>near(q,p.a.p,p.b.p).m<=clamp(75+p.span*.078,125,278);
    const layout=new Map(),trunk=new Set(),lastByNode=new Map();
    let good=true;
    for(let i=1;i<p.mid.length;i++){
      const a=p.mid[i-1],b=p.mid[i],start=along(a),end=along(b);
      if(end<start-3){good=false;break;}
      if(a.node===b.node)continue;
      const path=walk(a.node,b.node,p.r,strip);
      if(!path){good=false;break;}
      let total=0;
      const lengths=path.map((id,j)=>total+=j?dist(vertices[id],vertices[path[j-1]]):0);
      for(const [j,id] of path.entries()){
        const t=start+(end-start)*lengths[j]/(total||1),q=point(t),prior=assigned.get(id);
        if(prior&&dist(q,prior)>pitch*.76||pinned.has(id)&&dist(q,positions[id])>pitch*.82||
          dist(q,vertices[id])>345||(boardAt.get(id)||[]).some(i=>dist(q,places[i].raw)>310)||
          lastByNode.has(id)&&Math.abs(lastByNode.get(id)-t)>pitch*1.15){good=false;break;}
        layout.set(id,prior||q);trunk.add(id);lastByNode.set(id,t);
      }
      if(!good)break;
    }
    if(!good||layout.size<4)continue;
    // Extend only on the same shaped road within the fitted band. This
    // picks up the reverse carriageway without moving nearby side streets.
    const queue=[...trunk],seen=new Set(queue),dir=sub(p.b.p,p.a.p),mag=Math.hypot(...dir);
    for(let j=0;j<queue.length;j++)for(const hop of adjacency.get(queue[j])||[]){
      const id=hop.b;if(seen.has(id)||assigned.has(id)||pinned.has(id)||!hop.routes.includes(p.r))continue;
      const delta=sub(vertices[id],vertices[queue[j]]),align=Math.abs(dot(delta,dir))/(hop.m*mag||1);
      if(align<.76||near(vertices[id],p.a.p,p.b.p).m>clamp(43+p.span*.052,68,127))continue;
      const t=dot(vertices[id],u);
      if(t<l-16||t>r+16)continue;
      const q=point(t);
      if(dist(q,vertices[id])>255||(boardAt.get(id)||[]).some(i=>dist(q,places[i].raw)>275))continue;
      layout.set(id,q);seen.add(id);queue.push(id);
    }
    for(const [id,q] of layout){positions[id]=q;assigned.set(id,q);locked.add(id);}
    if(p.worst<27+p.span*.027&&p.span>=830)for(const id of trunk)straight.add(id);
    fitted++;
  }
  const repairs=recoverCorridors([...recovery.values()],vertices,positions,locked,pinned,adjacency,boardAt,places,pitch,walk,straight,rapid);
  return {positions,locked,fitted,repairs,straight};
}
