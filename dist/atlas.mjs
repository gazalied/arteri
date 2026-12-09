import {foldTerminalAccess,foldRampTurns} from './access-layout.mjs';
import {tripGuides} from './trip-guides.mjs';
import {project} from './viewport.mjs';
import {settleJunctions,straightenStreets,trimEndApproaches} from './shape-design.mjs';
import {boardingBearings} from './schematic-layout.mjs';
import {passengerGraph,edgeWriter,indexEdges,remapAnchors} from './passenger-graph.mjs';
import {gridPath,gridStep,snapNetwork} from './grid-layout.mjs';
import {spaceJunctionApproaches} from './junction-geometry.mjs';
import {classifyLanes} from './service-lanes.mjs';
import {patternPaths} from './pattern-paths.mjs';
import {unifyCarriageways,pruneUnservedEnds} from './carriageways.mjs';
import {mergeApproachArcs,passengerTopology,settlePassengerJoins} from './passenger-topology.mjs';
import {fitCorridorAxes} from './corridor-axes.mjs';
import {straightenDrawing} from './drawing-axes.mjs';
import {fitBoardingSpines} from './boarding-spines.mjs';
import {stationGroups,fitPairedPlatforms} from './station-groups.mjs';
import {DESIGN_PITCH,solveBundleGraph,orderByBranches,validateBundleScene} from './bundle-layout.mjs';

const UNIT=100, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const lengthOf=p=>p.reduce((n,b,i)=>i?n+length(p[i-1],b):n,0);
const key=(x,y)=>x+y*10000000;
const sq=(x,y)=>x*x+y*y;
const unit=([x,y])=>[x/UNIT,y/UNIT];
const box=(pts,out=[Infinity,Infinity,-Infinity,-Infinity])=>{
  for(const [x,y] of pts){out[0]=Math.min(out[0],x);out[1]=Math.min(out[1],y);out[2]=Math.max(out[2],x);out[3]=Math.max(out[3],y);}
  return out;
};
const pairOf=(a,b)=>JSON.stringify(a<b?[a,b]:[b,a]);
const layer=r=>{
  const n=Number(r?.type);
  if(r?.type==null||r.type==='')return 'road';
  if(n===0||n>=900&&n<=999)return 'tram';
  if(n===1||n===2||n===12||n>=100&&n<200||n>=400&&n<500)return 'rail';
  if(n===4||n>=1000&&n<1100||n>=1200&&n<1300)return 'water';
  if(n!==3&&n!==11&&!(n>=700&&n<=899))return String(n);
  return 'road';
};
function projection(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],v=sq(dx,dy);
  const t=v?clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/v,0,1):0;
  const x=a[0]+t*dx,y=a[1]+t*dy;
  return {d:sq(p[0]-x,p[1]-y),t};
}
function simplify(points,tol,indices=false){
  if(points.length<=2)return indices?points.map((_,i)=>i):points;
  const last=points.length-1,keep=new Uint8Array(points.length);keep[0]=keep[last]=1;
  const stack=[[0,last]];
  while(stack.length){
    const [a,b]=stack.pop();let best=tol*tol,k=-1;
    for(let i=a+1;i<b;i++){const {d}=projection(points[i],points[a],points[b]);if(d>best){best=d;k=i;}}
    if(k>=0){keep[k]=1;stack.push([a,k],[k,b]);}
  }
  return indices?points.flatMap((_,i)=>keep[i]?[i]:[]):points.filter((_,i)=>keep[i]);
}
function sample(points,step){
  const out=[points[0]],last=points.at(-1);let carried=0;
  // Retain strong street turns between roughly equally spaced line samples.
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dist=length(a,b);if(!dist)continue;
    let at=step-carried;
    for(;at<dist;at+=step){const t=at/dist;out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}
    carried=dist-(at-step);
    if(i<points.length-1&&carried>step*.42){
      const c=points[i+1],next=length(b,c),dot=((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]))/(dist*next||1);
      if(next>step*.36&&dot<.48){out.push(b);carried=0;}
    }
  }
  if(length(out.at(-1),last)>.01)out.push(last);
  return out;
}
function catalog(feed,geoms,selected){
  const byId=new Map(feed.routes.map(r=>[r.id,r])),coverage=new Map(),callCount=new Map(),trips=new Map(),sharedStops=new Map();
  for(const s of feed.stops){
    const rs=s.routes.filter(r=>selected.has(r));
    for(const r of rs)callCount.set(r,(callCount.get(r)||0)+1);
    for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){
      const pair=pairOf(rs[i],rs[j]);sharedStops.set(pair,(sharedStops.get(pair)||0)+1);
    }
  }
  for(const p of feed.patterns)trips.set(p.route,(trips.get(p.route)||0)+p.trips);
  for(const g of geoms)coverage.set(g.route,Math.max(coverage.get(g.route)||0,g.meters));
  const service=new Map([...selected].map(r=>[r,Math.log1p(trips.get(r)||0)*1.5+Math.log1p(callCount.get(r)||0)]));
  const first=new Map();
  for(const g of geoms)if(!first.has(g.route))first.set(g.route,g.i);
  const sort=[...selected].filter(r=>coverage.has(r)).sort((a,b)=>service.get(b)-service.get(a)||coverage.get(b)-coverage.get(a)||first.get(a)-first.get(b));
  return {routes:sort,service,sharedStops,priority:new Map(sort.map((r,i)=>[r,i])),kind:new Map(sort.map(r=>[r,layer(byId.get(r))]))};
}
async function buildRoadGraph(geoms,info,step,report,yielding){
  const vertices=[],edges=new Map(),bins=new Map(),tracks=[],users=new Map();
  const cell=Math.max(step,90),byCell=(x,y,m)=>key(Math.floor(x/cell),Math.floor(y/cell))+m;
  const modes=new Map(['road','rail','tram','water'].map((m,i)=>[m,(i+1)*1e12]));
  let nextMode=5,joined=0,joinedRuns=0,observations=0;
  const link=(a,b,r,estimate)=>{
    if(a===b)return;
    const l=Math.min(a,b),h=Math.max(a,b),code=l+10000000*h;
    let e=edges.get(code);
    if(!e){e={a:l,b:h,routes:new Set(),estimate};edges.set(code,e);}
    e.routes.add(r);
  };
  for(const [progress,g] of geoms.entries()){
    // Estimates from stops never create evidence for bundling.
    const pts=g.source?sample(simplify(g.points,7),step):g.points;
    const indices=new Array(pts.length),picked=new Array(pts.length),joinedAt=new Array(pts.length);
    const modeName=info.kind.get(g.route)||'road';
    const related=new Set(info.routes.filter(r=>(info.sharedStops.get(pairOf(g.route,r))||0)>1));
    if(!modes.has(modeName))modes.set(modeName,nextMode++*1e12);
    const mode=modes.get(modeName),T=tracks.length;
    const tangents=pts.map((p,i)=>{
      const a=pts[Math.max(0,i-1)],b=pts[Math.min(i+1,pts.length-1)],d=length(a,b)||1;
      return [(b[0]-a[0])/d,(b[1]-a[1])/d];
    });
    if(g.source)for(const [i,p] of pts.entries()){
      const [x,y]=p,[tx,ty]=tangents[i],cx=Math.floor(x/cell),cy=Math.floor(y/cell);let best=Infinity,win=null;
      const prev=picked[i-1];
      for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
        const list=bins.get(key(cx+u,cy+v)+mode);if(!list)continue;
        for(const ref of list){
          const a=vertices[ref.id],dx=x-a[0],dy=y-a[1],d=sq(dx,dy);
          if(d>10500)continue;
          const dot=tx*ref.tx+ty*ref.ty;if(Math.abs(dot)<.86)continue;
          const along=(dx*ref.tx+dy*ref.ty),across=(dx*ref.ty-dy*ref.tx);
          const serves=users.get(ref.id);
          const sameRoute=ref.route===g.route||serves?.has(g.route);
          const sharesStops=related.has(ref.route);
          const clearance=sameRoute?(dot<0?91:53):dot<0&&sharesStops?68:23;
          if(Math.abs(across)>clearance||Math.abs(along)>step*.91)continue;
          const dir=dot<0?-1:1;
          const advance=prev?.track===ref.track&&prev.dir===dir?(ref.index-prev.index)*dir:-1;
          const score=across*across+along*along*.32+(1-Math.abs(dot))*350-(advance>=0&&advance<=3?830:0);
          if(score<best){best=score;win={...ref,dir,weak:Math.abs(across)>(sameRoute?39:26),sameRoute};}
        }
      }
      picked[i]=win;
    }
    for(let i=0;i<picked.length;){
      const first=picked[i];if(!first){i++;continue;}
      let end=i+1,strict=Number(!first.weak),same=Number(first.sameRoute);
      while(end<picked.length){
        const prev=picked[end-1],at=picked[end];
        if(!at||at.track!==first.track||at.dir!==first.dir)break;
        const n=(at.index-prev.index)*first.dir;
        if(n<0||n>3)break;
        strict+=!at.weak;same+=at.sameRoute;
        end++;
      }
      // A crossing or two nearby vertices on different roads are insufficient.
      const dist=(end-i-1)*step;
      const supported=strict>=3||same>=5&&dist>=150||dist>=380;
      if(end-i>=3&&dist>=65&&supported&&Math.abs(picked[end-1].index-first.index)>=2){
        for(let j=i;j<end;j++)joinedAt[j]=picked[j];
        joined+=end-i;joinedRuns++;
      }
      i=end;
    }
    // Recover short gaps in a confirmed match. Ramps, opposite platforms and
    // coarse samples must not split a shared road into independent little arcs.
    for(let i=0;i<joinedAt.length;){
      if(joinedAt[i]){i++;continue;}
      const start=i;while(i<joinedAt.length&&!joinedAt[i])i++;
      const a=joinedAt[start-1],b=joinedAt[i],n=i-start+1;
      if(!a||!b||a.track!==b.track||a.dir!==b.dir)continue;
      const progress=(b.index-a.index)*a.dir;
      if(progress<1||progress>n*1.7+2||n>(a.sameRoute&&b.sameRoute?10:5))continue;
      const ref=tracks[a.track],can=[];
      for(let j=start;j<i;j++){
        const at=a.index+a.dir*Math.round(progress*(j-start+1)/n),id=ref[at];
        const max=a.sameRoute&&b.sameRoute?101:51;
        if(length(vertices[id],pts[j])>max)break;
        can.push({id,index:at,track:a.track,dir:a.dir,sameRoute:a.sameRoute&&b.sameRoute});
      }
      if(can.length===i-start)for(let j=0;j<can.length;j++){joinedAt[start+j]=can[j];joined++;}
    }
    let previous=null,lastId=null;
    for(const [i,p] of pts.entries()){
      const at=joinedAt[i];
      const id=indices[i]=at?.id??vertices.push(p)-1;
      if(at){
        let served=users.get(id);if(!served)users.set(id,served=new Set());
        served.add(g.route);
      }
      if(lastId!==null&&lastId!==id){
        if(at&&previous&&at.track===previous.track&&at.dir===previous.dir&&(at.index-previous.index)*at.dir>1){
          const ids=tracks[at.track];let k=previous.index;
          while(k!==at.index){const next=k+at.dir;link(ids[k],ids[next],g.route,false);k=next;}
        }else link(lastId,id,g.route,!g.source);
      }
      lastId=id;previous=at;
    }
    if(g.source)for(const [i,p] of pts.entries()){
      if(joinedAt[i])continue;
      const k=byCell(...p,mode),[tx,ty]=tangents[i];let group=bins.get(k);if(!group)bins.set(k,group=[]);
      group.push({id:indices[i],index:i,track:T,tx,ty,route:g.route});
    }
    tracks.push(indices);observations+=pts.length;
    if((progress+1)%36===0){report({name:'Match shared corridors',percent:14+Math.floor(47*(progress+1)/geoms.length),done:progress+1,total:geoms.length});await yielding();}
  }
  const routeOrder=(a,b)=>info.priority.get(a)-info.priority.get(b);
  const prepared=[...edges.values()].map((e,i)=>({...e,i,routes:[...e.routes].sort(routeOrder)}));
  return {vertices,edges:prepared,observations,joined,joinedRuns};
}
function corridors(graph,diagram,grid,pitch){
  const {vertices,anchored}=graph,adj=new Map(),edges=[];
  for(const e of graph.edges){
    const routes=e.routes;
    if(!routes.length)continue;
    const row={...e,routes,sig:JSON.stringify(routes)+(e.estimate?'~':'')};
    edges.push(row);
    for(const x of [e.a,e.b]){let a=adj.get(x);if(!a)adj.set(x,a=[]);a.push(row);}
  }
  const visited=new Uint8Array(graph.edges.length),out=[];
  const branch=x=>{const a=adj.get(x);return anchored.has(x)||a.length!==2||a[0].sig!==a[1].sig;};
  function walk(start,first){
    let cursor=start,e=first;const ids=[start];
    while(e&&!visited[e.i]){
      visited[e.i]=1;cursor=e.a===cursor?e.b:e.a;ids.push(cursor);
      if(branch(cursor)||cursor===start)break;
      e=adj.get(cursor).find(row=>!visited[row.i]);
    }
    if(ids.length<2)return;
    // Keep both ends of every closed loop distinct during simplification.
    const write=ids=>{
      const a=vertices[ids[0]],b=vertices[ids.at(-1)],dx=b[0]-a[0],dy=b[1]-a[1];
      if((Math.abs(dx)>=Math.abs(dy)?dx:dy)<0)ids.reverse();
      const raw=ids.map(id=>vertices[id]);
      const meters=lengthOf(raw);
      // The through street has already been drawn. Preserve its common
      // endpoints when the route lanes entering or leaving change.
      const design=ids.map(id=>diagram[id]);
      const tol=clamp(38+meters*.105,43,870),chord=length(raw[0],raw.at(-1));
      // An internal elbow must have a reason in the source alignment.
      // A fitted graph sample can be shifted by a nearby branch and by
      // itself is not enough evidence for a new bend between these ports.
      const reference=chord>=meters*.91?raw:design;
      // The bundle solver builds independent continuous geometry from
      // geographic evidence. The legacy writer still uses its fixed grid.
      let line=grid?gridPath(ids,simplify(reference,tol,true),diagram,grid,pitch):
        simplify(raw,clamp(22+meters*.055,19,150));
      if(line.length<2)line=grid?[grid[ids[0]],grid[ids.at(-1)]].map(p=>p.map(n=>n*pitch)):[raw[0],raw.at(-1)];
      const points=line.map(unit);
      return {a:ids[0],b:ids.at(-1),raw,points,routes:first.routes,estimate:first.estimate,meters};
    };
    if(ids[0]===ids.at(-1)&&ids.length>3){const mid=Math.floor(ids.length/2);out.push(write(ids.slice(0,mid+1)),write(ids.slice(mid)));}
    else out.push(write(ids));
  }
  for(const [x,arcs] of adj)if(branch(x))for(const a of arcs)if(!visited[a.i])walk(x,a);
  for(const a of edges)if(!visited[a.i])walk(a.a,a);
  // Geometry sometimes describes two very short road approaches between
  // exactly the same junctions. If the traces stay close throughout, there
  // is one passenger corridor here; roads which only cross never get here.
  if(!grid)return out.filter(c=>c.a!==c.b||c.meters>.01);
  const pairs=new Map(),result=[];
  const covers=(a,b)=>a.every(p=>{
    for(let k=1;k<b.length;k++)if(projection(p,b[k-1],b[k]).d<=66**2)return true;
    return false;
  });
  for(const c of out){
    const key=c.a<c.b?c.a+':'+c.b:c.b+':'+c.a,other=pairs.get(key)||[];
    const same=!c.estimate&&c.meters<1700&&other.find(r=>!r.estimate&&r.meters<1700&&
      Math.min(r.meters,c.meters)>Math.max(r.meters,c.meters)*.65&&covers(r.raw,c.raw)&&covers(c.raw,r.raw));
    if(same){
      same.routes=[...new Set([...same.routes,...c.routes])].sort((a,b)=>graph.routeOrder.get(a)-graph.routeOrder.get(b));
      if(c.points.length<same.points.length&&c.a===same.a&&c.b===same.b)same.points=c.points;
    }else{
      other.push(c);pairs.set(key,other);result.push(c);
    }
  }
  return result;
}
function placeStops(feed,allow,origin){
  const parents=new Set(feed.groups.map(g=>g.id)),stops=[];
  const ends=new Set(feed.patterns.filter(p=>allow.has(p.route)).flatMap(p=>[p.stops[0],p.stops.at(-1)]));
  for(const s of feed.stops){
    const routes=s.routes.filter(r=>allow.has(r));if(!routes.length)continue;
    stops.push({id:stops.length,name:s.name,parent:s.parent||null,raw:project(...s.xy,origin),stopIds:[s.id],carried:new Set(routes),
      terminal:ends.has(s.id),verified:parents.has(s.parent)});
  }
  return stops;
}
function locateStops(places,graph,drawing,bearings){
  const served=new Map();
  for(const e of graph.edges)for(const id of [e.a,e.b]){
    let a=served.get(id);if(!a)served.set(id,a=new Set());
    for(const r of e.routes)a.add(r);
  }
  return places.map(({id,name,parent,raw,stopIds,carried,terminal,verified})=>{
    const routes=[...carried],mark=graph.marks.get(id),nodes=new Map();
    for(const a of mark?.anchors||[]){
      if(!served.get(a.node)?.has(a.r))continue;
      let r=nodes.get(a.node);if(!r)nodes.set(a.node,r=[]);r.push(a.r);
    }
    const stations=[...nodes].map(([node,routes])=>({node,routes,pos:unit(drawing[node])}));
    const pos=drawing[mark?.node]&&nodes.has(mark.node)?unit(drawing[mark.node]):stations[0]?.pos??unit(raw);
    return {id,name,parent,pos,ground:unit(raw),stopIds,routes,stations,bearings:bearings.get(stopIds[0])||[],terminal,verified,attached:!!stations.length};
  });
}
function trimParallelLoops(roads,stops){
  const adj=new Map(),term=new Set(stops.flatMap(s=>s.stations.map(p=>p.node))),seen=new Set(),paths=new Map();
  for(const [i,c] of roads.entries())for(const n of [c.a,c.b]){
    let arms=adj.get(n);if(!arms)adj.set(n,arms=[]);arms.push(i);
  }
  const ports=x=>term.has(x)||adj.get(x).length!==2;
  for(const [x,arms] of adj){
    if(!ports(x))continue;
    for(const index of arms){
      if(seen.has(index)||roads[index].estimate)continue;
      const signature=JSON.stringify(roads[index].routes),chain=[],raw=[];
      let y=x,i=index,drive=0,ink=0;
      for(;;){
        const p=roads[i];
        if(seen.has(i)||p.estimate||JSON.stringify(p.routes)!==signature)break;
        seen.add(i);chain.push(i);drive+=p.meters;ink+=lengthOf(p.points);
        if(drive>1700)break;
        const track=p.a===y?p.raw:[...p.raw].reverse();
        raw.push(...(raw.length?track.slice(1):track));
        y=p.a===y?p.b:p.a;
        if(ports(y))break;
        i=adj.get(y).find(k=>k!==i);
      }
      if(y===x||!ports(y)||drive>1700||raw.length<2)continue;
      const name=signature+'|'+Math.min(x,y)+':'+Math.max(x,y);
      let same=paths.get(name);if(!same)paths.set(name,same=[]);
      same.push({chain,raw,drive,ink});
    }
  }
  const near=(a,b,limit)=>a.every(p=>b.some((q,i)=>i&&projection(p,b[i-1],q).d<=limit**2));
  const remove=new Set();
  for(const arms of paths.values()){
    const kept=[];
    arms.sort((a,b)=>a.ink-b.ink||a.drive-b.drive);
    for(const p of arms){
      if(kept.some(q=>{
        const low=Math.min(p.drive,q.drive),high=Math.max(p.drive,q.drive);
        const room=Math.min(142,43+low*.24);
        return low>=high*.40&&near(p.raw,q.raw,room)&&near(q.raw,p.raw,room);
      })){
        for(const i of p.chain)remove.add(i);
      }else kept.push(p);
    }
  }
  return remove.size?roads.filter((_,i)=>!remove.has(i)):roads;
}
const deflate=(roads,lanes)=>roads.map(({a,b,points,routes,estimate,rampTurn},i)=>({a,b,points,routes,estimate,
  ...(rampTurn?{rampTurn}:{}),...(lanes?{lanes:lanes[i]}:{})}));

// Sub-grid links have no visible length. Contract the link in the graph as
// well, so dropping it from the drawing cannot break a trip at that spot.
// A crossing with no shared edge is never contracted.
function contractInGrid(graph,grid,collapsed=[]){
  const mapped=new Map(),node=id=>{while(mapped.has(id))id=mapped.get(id);return id;};
  for(const roads of [graph.edges,collapsed])for(const {a,b} of roads){
    if(grid[a][0]===grid[b][0]&&grid[a][1]===grid[b][1]){
      const p=node(a),q=node(b);if(p!==q)mapped.set(Math.max(p,q),Math.min(p,q));
    }
  }
  if(!mapped.size)return {graph,node};
  const out=edgeWriter();
  for(const e of graph.edges)out.add(node(e.a),node(e.b),e.routes,e.estimate);
  return {graph:{...graph,edges:indexEdges(out.edges),anchored:remapAnchors(graph,node)},node};
}
export async function compileAtlas(feed,selection,report=()=>{},yielding=async()=>{},preview=null,{engine,profile=null}={}){
  let previous=performance.now();
  function measure(stage){
    const current=performance.now();
    if(profile)profile[stage]=Math.round((current-previous)*10)/10;
    previous=current;
  }
  const selected=new Set(selection),active=feed.geometry.filter(g=>selected.has(g.route));
  if(!active.length)throw Error('No drawable routes in this selection.');
  const origin=active[0].coords[0],reference={origin,offset:[0,0],unit:UNIT};
  const g=active.map((o,i)=>{
    const points=[];
    for(const c of o.coords){const p=project(...c,origin);if(!points.length||length(points.at(-1),p)>.15)points.push(p);}
    return {...o,i,meters:lengthOf(points),points};
  }).filter(o=>o.points.length>1&&o.meters>.15);
  const info=catalog(feed,g,selected);
  g.sort((a,b)=>Number(b.source)-Number(a.source)||info.priority.get(a.route)-info.priority.get(b.route)||b.meters-a.meters||a.i-b.i);
  const step=Math.max(34,g.reduce((n,p)=>n+(p.source?p.meters:0),0)/260000);
  report({name:'Match shared corridors',percent:14,done:0,total:g.length});
  await yielding();
  const matched=await buildRoadGraph(g,info,step,report,yielding);
  measure('corridorMatch');
  const groups=placeStops(feed,selected,origin);
  const complexes=stationGroups(groups),guides=tripGuides(feed.patterns,g,groups);
  report({name:'Connect routes in stop order',percent:58});
  await yielding();
  const passenger=await passengerGraph(matched,groups,feed.patterns,info,step,report,yielding,guides);
  report({name:'Lay out the shared network',percent:78});
  await yielding();
  // Route fitting is local. A regional express must never pull neighbouring roads.
  const carriageways=pruneUnservedEnds(unifyCarriageways({...passenger,pinned:new Set()},step));
  const graph=settleJunctions(trimEndApproaches(passengerTopology(carriageways,groups),step));
  const laneOrder=(a,b)=>info.priority.get(a)-info.priority.get(b);
  for(const e of graph.edges)e.routes.sort(laneOrder);
  measure('passengerGraph');
  if(engine==='bundle-v2'){
    const roads=corridors(graph,graph.vertices,null,null);
    const bearings=boardingBearings(feed,groups,g,selected);
    const stops=locateStops(groups,graph,graph.vertices,bearings);
    const paths=patternPaths(feed.patterns,roads,stops,g,selected,guides);
    const lanes=classifyLanes(roads,stops,feed,paths);
    measure('patternGraph');
    report({name:'Allocate room for service bundles',percent:85});
    await yielding();
    const drawn=await solveBundleGraph(roads,stops,lanes,yielding);
    measure('layout');
    for(const [i,road] of roads.entries())road.points=drawn.points[i];
    for(const stop of stops){
      const previous=stop.pos;
      for(const station of stop.stations){
        const p=drawn.nodes.get(station.node);
        if(p){
          if(previous[0]===station.pos[0]&&previous[1]===station.pos[1])stop.pos=p;
          station.pos=p;
        }
      }
    }
    report({name:'Order routes through junctions',percent:94});
    await yielding();
    const {ordered,...ordering}=orderByBranches(roads,lanes,paths,feed.patterns);
    measure('ordering');
    const stats={...passenger.stats,stops:stops.length,edges:graph.edges.length,corridors:roads.length,
      patterns:Object.keys(paths).length,routes:new Set(roads.flatMap(c=>c.routes)).size,
      shapedRoutes:new Set(g.filter(o=>o.source).map(o=>o.route)).size};
    const result={style:'corridors',engine,laneDetail:true,stops,stationGroups:complexes,corridors:deflate(roads,ordered),
      patternPaths:paths,bounds:drawn.bounds,reference,stats,stable:true,completeNetwork:true,
      design:{pitch:DESIGN_PITCH,clearance:drawn.clearance,ordering}};
    validateBundleScene(result);
    measure('scene');
    return result;
  }
  const {positions:local,aligned}=straightenStreets(graph,step);
  const bearings=boardingBearings(feed,groups,g,selected);
  const pitch=gridStep(step),{positions:provisional,fitted}=fitCorridorAxes(graph,local,step,pitch);
  const fittedTracks=fitBoardingSpines(graph,groups,feed,g,provisional,pitch);
  const nearby=settlePassengerJoins(graph,groups,fittedTracks.positions);
  for(const edge of nearby.edges)edge.routes.sort(laneOrder);
  const corrected=nearby===graph?fittedTracks:fitBoardingSpines(nearby,groups,feed,g,fittedTracks.positions,pitch,fittedTracks);
  const {positions:design,fitted:platformPairs}=fitPairedPlatforms(nearby,groups,complexes,corrected.positions,corrected.locked);
  const grid=snapNetwork(design,pitch,nearby.edges,corrected.locked);
  const onGrid=grid.map(p=>p.map(n=>n*pitch));
  const first=contractInGrid(nearby,grid).graph,pathsOnGrid=corridors(first,design,grid,pitch);
  const visible=[],collapsed=[];
  for(const c of pathsOnGrid)(lengthOf(c.points)>.001?visible:collapsed).push(c);
  const drawn=collapsed.length?contractInGrid(first,grid,collapsed):{graph:first,node:id=>id};
  for(const c of visible){c.a=drawn.node(c.a);c.b=drawn.node(c.b);}
  const stops=locateStops(groups,drawn.graph,onGrid,bearings);
  // In either mode a stop-free short ramp loop can use one of its two close
  // paths. Endpoints, shared routes and the stop sequence stay identical.
  const passages=mergeApproachArcs(trimParallelLoops(visible,stops));
  const terminalAccess=foldTerminalAccess(passages,stops,feed.patterns,pitch,UNIT,laneOrder);
  const turns=foldRampTurns(terminalAccess.roads,stops,UNIT),roads=turns.roads;
  const axisSections=straightenDrawing(roads,stops,pitch/UNIT);
  const stats={stops:stops.length,edges:graph.edges.length,corridors:roads.length,patterns:feed.patterns.filter(p=>selected.has(p.route)).length,
    routes:new Set(roads.flatMap(c=>c.routes)).size,shapedRoutes:new Set(g.filter(o=>o.source).map(o=>o.route)).size,
    sharedCorridors:roads.filter(c=>c.routes.length>1&&!c.estimate).length,
    joinedRuns:matched.joinedRuns,joinedSamples:matched.joined,samples:matched.observations,
    straightRuns:aligned,fittedThroughRuns:fitted,boardedSpines:fittedTracks.fitted,repairedCorridors:fittedTracks.repairs+(nearby===graph?0:corrected.repairs),platformPairs,
    trimmedApproaches:graph.trimmedApproaches||0,tidiedJunctions:(graph.centers?.length||0)+(nearby.junctionFans||0),axisSections,
    unifiedMeters:graph.unifiedMeters||0,unservedEnds:graph.unservedEnds||0,
    terminalStems:terminalAccess.count,rampTurns:turns.count,redundantApproaches:visible.length-roads.length,passengerPockets:graph.passengerPockets||0,
    vehicleEdgesRemoved:graph.vehicleEdgesRemoved||0,...passenger.stats};
  report({name:'Group services by boarding pattern',percent:93});
  await yielding();
  measure('layout');
  const paths=patternPaths(feed.patterns,roads,stops,g,selected,guides);
  stats.spacedApproaches=spaceJunctionApproaches(roads,paths,pitch/UNIT,stops);
  const bounds=roads.reduce((b,c)=>box(c.points,b),[Infinity,Infinity,-Infinity,-Infinity]);
  if(!bounds.every(Number.isFinite))throw Error('The selected routes have no usable connections between stops.');
  const lanes=classifyLanes(roads,stops,feed,paths);
  stats.compactBundles=lanes.reduce((n,p)=>n+p.compact.filter(ids=>ids.length>1).length,0);
  stats.detailedBundles=lanes.reduce((n,p)=>n+p.detailed.filter(ids=>ids.length>1).length,0);
  stats.sideLanes=lanes.filter(p=>p.side).length;
  const layout={style:'corridors',grid:{step:pitch/UNIT},laneDetail:true,stops,stationGroups:complexes,corridors:deflate(roads,lanes),patternPaths:paths,bounds,reference,stats,stable:true,completeNetwork:true};
  measure('sceneAndOrdering');
  if(preview){preview({style:'preview',completeNetwork:true,stable:true,bounds,reference,corridors:layout.corridors,stops:[]});await yielding();}
  return layout;
}
