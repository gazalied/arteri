const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const other=(e,node)=>e.a===node?e.b:e.a;
const total=points=>points.reduce((m,p,i)=>m+(i?distance(points[i-1],p):0),0);
const lineFrom=(e,node,key='points')=>e.a===node?e[key]:e[key].slice().reverse();
const sameRoutes=(a,b)=>a.length===b.length&&a.every(r=>b.includes(r));
function inspect(roads){
  const adj=new Map(),xy=new Map(),raw=new Map();
  for(const e of roads){
    for(const [node,i] of [[e.a,0],[e.b,-1]]){
      let row=adj.get(node);if(!row)adj.set(node,row=[]);row.push(e);
      xy.set(node,e.points.at(i));raw.set(node,e.raw.at(i));
    }
  }
  return {adj,xy,raw};
}
function stripCollinear(points){
  const out=[];
  for(const p of points){
    const b=out.at(-1),a=out.at(-2);
    if(b&&distance(b,p)<1e-7)continue;
    if(a){
      const x=b[0]-a[0],y=b[1]-a[1],u=p[0]-b[0],v=p[1]-b[1];
      if(Math.abs(x*v-y*u)<1e-8&&x*u+y*v>0)out.pop();
    }
    out.push(p);
  }
  return out;
}
const lineLength=e=>total(e.points);

// A terminal can use several driving paths around one block while the
// passenger diagram only needs the one stem from its boarding area.
export function foldTerminalAccess(roads,stops,patterns,pitch,unit,order){
  const {adj,xy,raw}=inspect(roads),byStop=new Map(),byNode=new Map(),endRoutes=new Map(),parents=new Map();
  for(const p of patterns){
    for(const id of [p.stops[0],p.stops.at(-1)]){
      let row=endRoutes.get(id);if(!row)endRoutes.set(id,row=new Set());row.add(p.route);
    }
  }
  for(const s of stops){
    const end=new Set(s.stopIds.flatMap(id=>[...endRoutes.get(id)||[]]));
    byStop.set(s.id,end);
    if(s.parent&&s.verified&&end.size){let list=parents.get(s.parent);if(!list)parents.set(s.parent,list=[]);list.push(s);}
    for(const station of s.stations){
      let list=byNode.get(station.node);if(!list)byNode.set(station.node,list=[]);list.push({s,station});
    }
  }
  const routesFrom=items=>new Set(items.flatMap(({station})=>station.routes));
  const removed=new Set(),added=[];let simplified=0;
  for(const stations of parents.values()){
    const terminalRoutes=new Set(stations.flatMap(s=>[...byStop.get(s.id)]));
    if(stations.length<2||terminalRoutes.size<2)continue;
    const nodes=[...new Set(stations.flatMap(s=>s.stations.map(p=>p.node)))];
    if(nodes.length<2||nodes.some(n=>!raw.has(n)))continue;
    const root=nodes[0],p=xy.get(root),origin=raw.get(root);
    if(nodes.some(n=>distance(origin,raw.get(n))>75))continue;
    const gates=[...adj].filter(([n,row])=>row.length>=3&&!nodes.includes(n)&&
      distance(p,xy.get(n))*unit>=75&&distance(p,xy.get(n))*unit<=360&&distance(origin,raw.get(n))<=370)
      .sort(([a],[b])=>distance(p,xy.get(a))-distance(p,xy.get(b))||a-b);
    for(const [gate,arms] of gates){
      const queue=[root],inside=new Set(queue),patch=new Set();
      let valid=true;
      for(let i=0;i<queue.length&&valid;i++){
        const u=queue[i];
        if(queue.length>30||distance(p,xy.get(u))*unit>355||distance(origin,raw.get(u))>350){valid=false;break;}
        for(const e of adj.get(u)||[]){
          if(removed.has(e)||e.estimate){valid=false;break;}
          patch.add(e);const v=other(e,u);
          if(v!==gate&&!inside.has(v)){inside.add(v);queue.push(v);}
        }
      }
      if(!valid||patch.size<=queue.length||!nodes.every(n=>inside.has(n)))continue; // must contain a loop
      const outside=arms.filter(e=>!patch.has(e)),gatePoint=xy.get(gate);
      if(!outside.length||outside.some(e=>removed.has(e)))continue;
      const served=queue.filter(n=>byNode.has(n)),local=served.flatMap(n=>byNode.get(n));
      if(local.some(({s,station})=>s.parent!==stations[0].parent&&
        (distance(origin,raw.get(station.node))>170||station.routes.some(r=>!byStop.get(s.id).has(r)))))continue;
      const uses=routesFrom(local),carried=new Set([...patch].flatMap(e=>e.routes));
      if(carried.size!==uses.size||[...carried].some(r=>!uses.has(r)||!outside.some(e=>e.routes.includes(r))))continue;
      // Every boarding point must already have a path of its own route to
      // the one real mouth. Sharing a visual stem never invents a transfer.
      for(const r of carried){
        const visited=new Set([gate]),walk=[gate];
        for(let i=0;i<walk.length;i++)for(const e of adj.get(walk[i])||[]){
          const v=other(e,walk[i]);if(!patch.has(e)||!e.routes.includes(r)||visited.has(v))continue;
          visited.add(v);walk.push(v);
        }
        if(local.some(({station})=>station.routes.includes(r)&&!visited.has(station.node))){valid=false;break;}
      }
      if(!valid)continue;
      const delta=origin.map((v,i)=>v-raw.get(gate)[i]),axis=Math.abs(delta[0])>=Math.abs(delta[1])?0:1;
      const sign=Math.sign(delta[axis]);
      if(!sign)continue;
      const along=n=>sign*(raw.get(n)[axis]-raw.get(gate)[axis]);
      served.sort((a,b)=>along(a)-along(b)||a-b);
      const points=new Map();let lead=0;
      for(const n of served){
        lead=Math.max(lead+pitch,Math.round(along(n)/pitch)*pitch);
        const q=gatePoint.slice();q[axis]=Math.round((q[axis]*unit+sign*lead)/pitch)*pitch/unit;
        if(distance(q,xy.get(n))*unit>230){valid=false;break;}
        points.set(n,q);
      }
      if(!valid)continue;
      for(const e of patch)removed.add(e);
      const carry=new Set();
      for(let i=served.length-1;i>=0;i--){
        const far=served[i],near=served[i-1]??gate;
        for(const r of routesFrom(byNode.get(far)))carry.add(r);
        const a=sign<0?far:near,b=sign<0?near:far;
        added.push({a,b,points:[points.get(a)??gatePoint,points.get(b)??gatePoint],
          raw:[raw.get(a),raw.get(b)],routes:[...carry].sort(order),estimate:false,terminalStem:true,meters:distance(raw.get(a),raw.get(b))});
      }
      for(const n of served)for(const {s,station} of byNode.get(n)){
        if(distance(s.pos,station.pos)<1e-6)s.pos=points.get(n);
        station.pos=points.get(n);
      }
      simplified++;break;
    }
  }
  return {roads:removed.size?roads.filter(e=>!removed.has(e)).concat(added):roads,count:simplified};
}

// Two sides of an access ramp can form a little triangle where a branch
// leaves a through corridor. The two arms serve exactly the same trip
// connection. Keep the shorter one and continue it to the first real call.
export function foldRampTurns(roads,stops,unit){
  const {adj,xy}=inspect(roads),boarding=new Set(stops.flatMap(s=>s.stations.map(a=>a.node)));
  const removed=new Set(),added=[];
  for(const [gate,arms] of adj){
    if(arms.length!==3||boarding.has(gate)||arms.some(e=>e.estimate||removed.has(e)))continue;
    for(let i=0;i<3;i++){
      const exit=arms[i],choices=arms.filter(e=>e!==exit);
      if(!choices.every(e=>sameRoutes(e.routes,exit.routes)))continue;
      const joins=choices.map(e=>other(e,gate));
      if(joins[0]===joins[1]||joins.some(v=>boarding.has(v)||distance(xy.get(gate),xy.get(v))*unit>420))continue;
      const shared=(adj.get(joins[0])||[]).find(e=>other(e,joins[0])===joins[1]&&!e.estimate&&!removed.has(e)&&
        e.routes.length>exit.routes.length&&exit.routes.every(r=>e.routes.includes(r)));
      if(!shared||lineLength(shared)*unit>220)continue;
      if(choices.some(e=>lineLength(e)*unit>900))continue;
      choices.sort((a,b)=>lineLength(a)-lineLength(b));
      const [direct,detour]=choices;
      if(lineLength(detour)<lineLength(direct)*1.32+.3)continue;
      const from=other(direct,gate),to=other(exit,gate);
      const points=stripCollinear([...lineFrom(direct,from),...lineFrom(exit,gate).slice(1)]);
      if(points.length<3)continue;
      const raw=[...lineFrom(direct,from,'raw'),...lineFrom(exit,gate,'raw').slice(1)];
      const flip=Math.abs(points.at(-1)[0]-points[0][0])>=Math.abs(points.at(-1)[1]-points[0][1])?
        points[0][0]>points.at(-1)[0]:points[0][1]>points.at(-1)[1];
      if(flip){points.reverse();raw.reverse();}
      removed.add(direct);removed.add(detour);removed.add(exit);
      added.push({a:flip?to:from,b:flip?from:to,points,raw,routes:exit.routes,estimate:false,
        meters:direct.meters+exit.meters,rampTurn:true});
      break;
    }
  }
  return {roads:removed.size?roads.filter(e=>!removed.has(e)).concat(added):roads,count:added.length};
}
