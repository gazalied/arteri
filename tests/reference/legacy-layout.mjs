import {groupName} from '../../src/transit/feed.mjs';
import {project} from '../../src/maps/viewport.mjs';
export {project} from '../../src/maps/viewport.mjs';
const hypot=Math.hypot;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=(a,b)=>a+1e5*b; // integer grid cells, spaced far outside the layout range
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const byPair=(a,b)=>a<b?a+':'+b:b+':'+a;

function buildGraph(feed,selection){
  const allow=new Set(selection),src=feed.stops.filter(s=>s.routes.some(r=>allow.has(r)));
  if(!src.length)throw Error('None of the selected routes have usable stops.');
  const origin=src[0].xy,parents=new Map(feed.groups.map(g=>[g.id,g]));
  const nodes=[],byStop=new Map(),samePlace=new Map(),byName=new Map(),patterns=[];
  const routes=new Map(feed.routes.map(r=>[r.id,r.rank]));
  for(const s of [...src].sort((a,b)=>cmp(a.id,b.id))){
    const parent=parents.get(s.parent),nameKey=groupName(s.name);
    const xy=project(...s.xy,origin);
    let node=parent?samePlace.get(parent.id):null;
    const near=!parent&&nameKey?(byName.get(nameKey)||[]):[];
    if(!node)node=near.find(n=>hypot(xy[0]-n.anchor[0],xy[1]-n.anchor[1])<=70);
    if(!node){
      const loc=parent?.xy?project(...parent.xy,origin):xy;
      node={id:nodes.length,name:parent?.name||s.name,anchor:xy,geo:loc,stopIds:[],routes:new Set(),adj:[],fixed:!!parent?.xy};
      nodes.push(node);
      if(parent)samePlace.set(parent.id,node);
      else if(nameKey){if(!byName.has(nameKey))byName.set(nameKey,[]);byName.get(nameKey).push(node);}
    }else if(!node.fixed)node.geo=lerp(node.geo,xy,1/(node.stopIds.length+1));
    node.stopIds.push(s.id);byStop.set(s.id,node.id);
  }
  const edges=new Map();let segments=0;
  for(const pattern of feed.patterns){
    if(!allow.has(pattern.route))continue;
    const stops=[];
    for(const stop of pattern.stops){const n=byStop.get(stop);if(stops.at(-1)!==n)stops.push(n);}
    if(!stops.length)continue;
    patterns.push({route:pattern.route,stops});
    for(const id of stops)nodes[id].routes.add(pattern.route);
    for(let i=1;i<stops.length;i++){
      const a=stops[i-1],b=stops[i],k=byPair(a,b);
      if(!edges.has(k)){
        const e={id:edges.size,a,b,routes:new Set()};
        edges.set(k,e);nodes[a].adj.push(e);nodes[b].adj.push(e);
      }
      edges.get(k).routes.add(pattern.route);segments++;
    }
  }
  for(const e of edges.values()){
    e.routeArray=[...e.routes].sort((a,b)=>routes.get(a)-routes.get(b));
    e.signature=JSON.stringify(e.routeArray);
  }
  return {nodes,edges:[...edges.values()],patterns,segments,origin};
}
const other=(e,n)=>e.a===n?e.b:e.a;
function contract(graph){
  const {nodes,edges}=graph;
  // Ends, splits, changes of route membership, and real reversals anchor the diagram.
  const anchors=new Set(nodes.filter(n=>{
    if(n.adj.length!==2||n.adj[0].signature!==n.adj[1].signature)return true;
    const x=nodes[other(n.adj[0],n.id)].geo,y=nodes[other(n.adj[1],n.id)].geo;
    const a=[x[0]-n.geo[0],x[1]-n.geo[1]],b=[y[0]-n.geo[0],y[1]-n.geo[1]];
    return a[0]*b[0]+a[1]*b[1]>.6*hypot(...a)*hypot(...b); // retain loops and sharp returns
  }).map(n=>n.id));
  const visited=new Uint8Array(edges.length),corridors=[];
  function walk(start,e){
    const seq=[start];let u=start,cur=e;
    while(cur&&!visited[cur.id]){
      visited[cur.id]=1;
      const v=other(cur,u); seq.push(v);u=v;
      if(anchors.has(v))break;
      if(seq.length>=9){anchors.add(v);break;}
      cur=nodes[v].adj.find(edge=>!visited[edge.id]);
    }
    // Close a cycle with separate arcs. Otherwise a loop would become a zero-length line.
    if(seq[0]===seq.at(-1)&&seq.length>3){
      const m=Math.floor((seq.length-1)/2);anchors.add(seq[m]);
      corridors.push({seq:seq.slice(0,m+1),routes:e.routeArray},{seq:seq.slice(m),routes:e.routeArray});
    }else if(seq.length>1)corridors.push({seq,routes:e.routeArray});
  }
  // Set iteration also visits anchors added along long chains.
  for(const n of anchors)for(const e of nodes[n].adj)if(!visited[e.id])walk(n,e);
  for(const e of edges)if(!visited[e.id]){
    anchors.add(e.a);
    walk(e.a,e);
    for(const n of anchors)for(const next of nodes[n].adj)if(!visited[next.id])walk(n,next);
  }
  return {anchors,corridors};
}
function clean(points){
  const out=[];
  for(const p of points){
    if(out.length&&same(out.at(-1),p))continue;
    if(out.length>1){
      const a=out.at(-2),b=out.at(-1),dx=b[0]-a[0],dy=b[1]-a[1],ex=p[0]-b[0],ey=p[1]-b[1];
      if(dx*ey===dy*ex&&dx*ex+dy*ey>0)out.pop();
    }
    out.push(p);
  }
  return out;
}
function direct(a,b,t=.5){
  const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.min(Math.abs(dx),Math.abs(dy));
  const vx=Math.sign(dx)*d,vy=Math.sign(dy)*d;
  const h=dx-vx,v=dy-vy;
  const m=[a[0]+Math.round(h*t),a[1]+Math.round(v*t)];
  return clean([a,m,[m[0]+vx,m[1]+vy],b]);
}
function length(points){let n=0;for(let i=1;i<points.length;i++)n+=hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);return n;}
function cells(points,callback){
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],count=Math.max(Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]));
    const dx=Math.sign(b[0]-a[0]),dy=Math.sign(b[1]-a[1]);
    for(let k=1;k<=count;k++)callback(a[0]+dx*k,a[1]+dy*k,dx,dy,i===points.length-1&&k===count);
  }
}
function choosePath(a,b,seq,occupied,vertices,departures,arrivals,preferred,wide){
  const dir=(x,y)=>[Math.sign(y[0]-x[0]),Math.sign(y[1]-x[1])];
  const tag=([x,y])=>(x+1)+3*(y+1),axis=([x,y])=>Math.min(tag([x,y]),tag([-x,-y]));
  const atA=key(...a),atB=key(...b),usedA=departures.get(atA),usedB=departures.get(atB);
  let best=null,score=Infinity;
  const consider=pts=>{
    if(pts.length<2)return;
    let cost=length(pts)+(pts.length-2)*2.3;
    const t1=dir(pts[0],pts[1]),t2=dir(pts.at(-1),pts.at(-2));
    cost+=(usedA?.get(tag(t1))||0)*5+(usedB?.get(tag(t2))||0)*5;
    for(const [p,d] of [[atA,t1],[atB,t2]])if(arrivals.get(p)?.some(v=>v[0]===-d[0]&&v[1]===-d[1]))cost-=3;
    if(preferred){
      // Preserve the side of the network where a loop or branch originally ran.
      const dx=b[0]-a[0],dy=b[1]-a[1];
      const side=pts.slice(1,-1).reduce((sum,p)=>sum+(p[0]-a[0])*dy-(p[1]-a[1])*dx,0);
      if(side*preferred<0)cost+=4;
    }
    const seen=new Set();
    cells(pts,(x,y,dx,dy,end)=>{
      const q=key(x,y);
      if(seen.has(q)||q===atA)cost+=200;
      seen.add(q);if(end)return;
      if(vertices.has(q))cost+=92;
      const old=occupied.get(q);if(old)cost+=old&(1<<axis([dx,dy]))?12:3;
    });
    if(cost<score){score=cost;best=pts;}
  };
  const mid=lerp(a,b,.5),dx=b[0]-a[0],dy=b[1]-a[1];
  for(const t of [0,.5,1])consider(direct(a,b,t));
  consider(clean([a,[b[0],a[1]],b]));
  consider(clean([a,[a[0],b[1]],b]));
  if(wide||score>length(best)+6){
    const side=Math.abs(dx)>=Math.abs(dy)?[0,1]:[1,0];
    for(const k of [-5,-2,2,5]){
      const m=[Math.round(mid[0])+k*side[0],Math.round(mid[1])+k*side[1]];
      for(const t of [0,1])consider(clean([...direct(a,m,t),...direct(m,b,1-t).slice(1)]));
    }
  }
  const setPort=(p,t)=>{if(!departures.has(p))departures.set(p,new Map());const m=departures.get(p);m.set(tag(t),(m.get(tag(t))||0)+1);if(!arrivals.has(p))arrivals.set(p,[]);arrivals.get(p).push(t);};
  setPort(atA,dir(best[0],best[1]));setPort(atB,dir(best.at(-1),best.at(-2)));
  cells(best,(x,y,dx,dy,end)=>{if(!end){const q=key(x,y);occupied.set(q,(occupied.get(q)||0)|(1<<axis([dx,dy])));}});
  return best;
}
function along(points,fraction){
  let rem=length(points)*fraction;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=hypot(b[0]-a[0],b[1]-a[1]);
    if(rem<=d&&d>0)return lerp(a,b,rem/d);
    rem-=d;
  }
  return points.at(-1);
}
export async function compileLayout(feed,selection,report=()=>{},yielding=()=>Promise.resolve(),preview=null){
  let nextPreview=preview?performance.now()+200:Infinity,remaining=2;
  report({name:'Build stop graph',percent:7});
  const graph=buildGraph(feed,selection),{nodes,edges}=graph;
  const {anchors,corridors}=contract(graph);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const n of nodes){const [x,y]=n.geo;x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);}
  const spread=Math.max(x1-x0,y1-y0,1);
  const d=edges.map(e=>hypot(nodes[e.a].geo[0]-nodes[e.b].geo[0],nodes[e.a].geo[1]-nodes[e.b].geo[1])).filter(d=>d>5).sort((a,b)=>a-b);
  let step=clamp((d[Math.floor(d.length*.45)]||spread/10)/2.6,spread/290,spread/17);
  // Dense areas receive extra room in the schematic; real locations stay in the feed.
  if(nodes.length>1000)step=Math.min(step,spread/140);
  const reference={origin:graph.origin,offset:[x0,y0],unit:step};
  const vertices=new Map(),occupied=new Map(),departure=new Map(),arrival=new Map();
  const rank=n=>n.routes.size*4+n.adj.length;
  for(const id of [...anchors].sort((a,b)=>rank(nodes[b])-rank(nodes[a])||a-b)){
    const n=nodes[id],x=(n.geo[0]-x0)/step,y=(n.geo[1]-y0)/step;
    let best,score=Infinity;
    const minGap=n.routes.size>3?2:1;
    for(let r=0;r<=260&&!best;r++){
      for(let dx=-r;dx<=r;dx++)for(let dy=-r;dy<=r;dy++){
        if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;
        const i=Math.round(x)+dx,j=Math.round(y)+dy;
        let used=false;
        for(let k=-minGap+1;k<minGap;k++)for(let l=-minGap+1;l<minGap;l++)if(vertices.has(key(i+k,j+l)))used=true;
        if(used)continue;
        const s=(x-i)**2+(y-j)**2;
        if(s<score){score=s;best=[i,j];}
      }
    }
    if(!best)throw Error('The schematic grid could not separate a dense group of stops.');
    n.pos=best;vertices.set(key(...best),n.id);
  }
  // Place shared and long corridors first; branches keep a stable route order.
  corridors.sort((a,b)=>b.routes.length-a.routes.length||b.seq.length-a.seq.length||a.seq[0]-b.seq[0]);
  report({name:'Lay out corridors',percent:23,done:0,total:corridors.length,nodes:nodes.length});
  await yielding();
  const wide=corridors.length<1700;
  const stats={stops:nodes.length,edges:edges.length,corridors:corridors.length,patterns:graph.patterns.length,routes:selection.length};
  const packStop=n=>({id:n.id,name:n.name,pos:n.pos,stopIds:n.stopIds,routes:[...n.routes],degree:n.adj.length});
  const packCorridor=c=>({a:c.a,b:c.b,stopIds:c.seq,points:c.points,routes:c.routes});
  for(let i=0;i<corridors.length;i++){
    const c=corridors[i];
    const first=nodes[c.seq[0]].pos,last=nodes[c.seq.at(-1)].pos;
    if((Math.abs(last[0]-first[0])>=Math.abs(last[1]-first[1])?last[0]-first[0]:last[1]-first[1])<0)c.seq.reverse();
    const a=nodes[c.seq[0]].pos,b=nodes[c.seq.at(-1)].pos;
    const m=nodes[c.seq[Math.floor(c.seq.length/2)]].geo;
    const sign=(m[0]-x0-a[0]*step)*(b[1]-a[1])-(m[1]-y0-a[1]*step)*(b[0]-a[0]);
    c.points=choosePath(a,b,c.seq,occupied,vertices,departure,arrival,sign,wide);
    c.a=c.seq[0];c.b=c.seq.at(-1);
    for(let s=1;s<c.seq.length-1;s++)nodes[c.seq[s]].pos=along(c.points,s/(c.seq.length-1));
    if((i+1)%192===0){
      report({name:'Lay out corridors',percent:23+Math.round(67*(i+1)/corridors.length),done:i+1,total:corridors.length,nodes:nodes.length});
      if(remaining&&i+1<corridors.length-96&&performance.now()>nextPreview){
        const placed=nodes.filter(n=>n.pos);
        preview({stops:placed.map(packStop),corridors:corridors.slice(0,i+1).map(packCorridor),bounds:[0,0,Math.ceil((x1-x0)/step),Math.ceil((y1-y0)/step)],reference,stats});
        remaining--;nextPreview=performance.now()+230;
      }
      await yielding();
    }
  }
  report({name:'Prepare interactive diagram',percent:94});
  x0=Infinity;y0=Infinity;x1=-Infinity;y1=-Infinity;
  const extend=([x,y])=>{x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);};
  for(const n of nodes)extend(n.pos);
  for(const c of corridors)for(const p of c.points)extend(p);
  const output={stops:nodes.map(packStop),corridors:corridors.map(packCorridor),bounds:[x0,y0,x1,y1],reference,stats};
  return output;
}
