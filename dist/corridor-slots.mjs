// Work in continuous runs before drawing each edge. A lane that continues
// keeps its offset even when another lane joins or leaves the bundle.
export const armPairKey=(a,b)=>a<b?a+':'+b:b+':'+a;
const cache=new WeakMap();

export function corridorMovements(layout){
  let value=cache.get(layout);
  if(value)return value;
  const pairs=new Map(),journeys=[],byCorridor=new Map(),traced=new Set(),unresolved=new Set();
  for(const [key,arcs] of Object.entries(layout.patternPaths||{})){
    let route;
    try{route=JSON.parse(key)?.[0];}catch{continue;}
    if(typeof route!=='string'||!Array.isArray(arcs))continue;
    if(!arcs.length){unresolved.add(route);continue;}
    journeys.push({route,arcs});
    traced.add(route);
    for(const arc of arcs){
      const i=Math.abs(arc)-1;
      if(!byCorridor.has(i))byCorridor.set(i,new Set());
      byCorridor.get(i).add(route);
    }
    for(let i=1;i<arcs.length;i++){
      const a=arcs[i-1],b=arcs[i],u=layout.corridors[Math.abs(a)-1],v=layout.corridors[Math.abs(b)-1];
      if(!u||!v||(a>0?u.b:u.a)!==(b>0?v.a:v.b)){unresolved.add(route);continue;}
      if(Math.abs(a)===Math.abs(b))continue;
      const pair=armPairKey(2*(Math.abs(a)-1)+Number(a>0),2*(Math.abs(b)-1)+Number(b<0));
      let set=pairs.get(pair);if(!set)pairs.set(pair,set=new Set());
      set.add(route);
    }
  }
  value={pairs,journeys,byCorridor,traced,unresolved};cache.set(layout,value);return value;
}


const drawingCache=new WeakMap();

// Ignore an alternate stroke only when the trip walks cover every boarding
// instance of the service. Keep fallback drawing for incomplete trip evidence.
export function serviceDrawing(layout){
  let drawing=drawingCache.get(layout);
  if(drawing)return drawing;
  const {byCorridor,traced,unresolved}=corridorMovements(layout);
  if(!traced.size)return layout;
  const covered=new Map(),incomplete=new Set(unresolved);
  for(const [index,ids] of byCorridor){
    const edge=layout.corridors[index];
    if(!edge)continue;
    for(const node of [edge.a,edge.b]){
      if(!covered.has(node))covered.set(node,new Set());
      for(const id of ids)covered.get(node).add(id);
    }
  }
  for(const stop of layout.stops)for(const mark of stop.stations||[]){
    for(const id of mark.routes)if(traced.has(id)&&!covered.get(mark.node)?.has(id))incomplete.add(id);
  }
  const corridors=layout.corridors.map((edge,i)=>{
    const keep=id=>!traced.has(id)||incomplete.has(id)||byCorridor.get(i)?.has(id);
    const routes=edge.routes.filter(keep);
    if(routes.length===edge.routes.length)return edge;
    if(!edge.lanes)return {...edge,routes};
    const {compact,detailed,side}=edge.lanes;
    const groups=rows=>rows?.map(row=>row.filter(keep)).filter(row=>row.length);
    const sides=side&&Object.fromEntries(Object.entries(side).map(([k,ids])=>[k,ids.filter(keep)]));
    const drawSides=sides&&(sides.main.length||sides.forward.length&&sides.reverse.length);
    return {...edge,routes,lanes:{compact:groups(compact),detailed:groups(detailed),...(drawSides?{side:sides}:{})}};
  });
  drawing={...layout,corridors};
  drawingCache.set(layout,drawing);
  return drawing;
}

export function placeCorridorSlots(rows,pairs,nodes,movements,fullSpacing=false){
  const visited=new Set(),runs=[];
  const enter=(i,end)=>{
    const chain=[];
    while(!visited.has(i)){
      visited.add(i);chain.push({i,end});
      const next=pairs.get(i*2+(1-end));if(!next)break;
      i=next.i;end=next.end;
    }
    runs.push(chain);
  };
  for(let i=0;i<rows.length;i++){
    if(visited.has(i))continue;
    if(!pairs.has(i*2))enter(i,0);
    else if(!pairs.has(i*2+1))enter(i,1);
  }
  for(let i=0;i<rows.length;i++)if(!visited.has(i))enter(i,0);

  for(const [run,chain] of runs.entries()){
    const intervals=[],latest=new Map(),width=chain.reduce((m,{i})=>Math.max(m,rows[i].groups.length),1);
    const bank=new Array(width).fill(-1),mid=(width-1)/2,scale=fullSpacing?1:Math.min(1,10/Math.max(1,width-1));
    for(const [pos,{i,end}] of chain.entries()){
      const row=rows[i];
      row.chain=run;row.fixed=new Map();
      for(const [rank,ids] of (end?row.groups.slice().reverse():row.groups).entries()){
        const key=JSON.stringify(ids),old=latest.get(key);
        if(old&&old.to===pos-1)old.to=pos;
        else{
          const item={from:pos,to:pos,ids,rank};
          intervals.push(item);latest.set(key,item);
        }
      }
    }
    // A joining or departing service prefers the side its branch lies on.
    // The continuing services have priority over that preference.
    const branchSide=(item,pos,entering)=>{
      const {i,end}=chain[pos],row=rows[i],port=entering?end:1-end;
      const arm=i*2+port,axis=entering?(end?row.b:row.a):(end?row.a:row.b);
      const sense=entering?1:-1,otherPort=pairs.get(arm);
      let value=0,best=.26;
      for(const other of nodes.get(row.n[port])||[]){
        if(other.i===i||other.key===otherPort?.key)continue;
        const certified=movements.get(armPairKey(arm,other.key));
        if(!certified||!item.ids.some(id=>certified.has(id)))continue;
        const side=sense*(axis[0]*other.out[1]-axis[1]*other.out[0]);
        if(Math.abs(side)>best){value=side;best=Math.abs(side);}
      }
      return value;
    };
    if(chain.length===1){
      // An isolated road has no other section to keep in register.
      for(const {ids,rank} of intervals)for(const id of ids)rows[chain[0].i].fixed.set(id,(rank-mid)*scale);
      continue;
    }
    intervals.sort((a,b)=>a.from-b.from||b.to-a.to||a.rank-b.rank);
    const previous=new Map();
    for(const item of intervals){
      const a=branchSide(item,item.from,true),b=branchSide(item,item.to,false);
      const prior=item.ids.map(id=>previous.get(id)).find(p=>p&&p.to===item.from-1);
      const desired=prior?prior.slot:Math.abs(a+b)>.25?mid+mid*Math.sign(a+b):
        Math.max(0,Math.min(width-1,mid+(item.rank-(rows[chain[item.from].i].groups.length-1)/2)*.86));
      let chosen=-1,error=Infinity;
      for(let j=0;j<width;j++)if(bank[j]<item.from){
        const loss=Math.abs(j-desired)+.06*Math.abs(j-mid);
        if(loss<error){chosen=j;error=loss;}
      }
      if(chosen<0)continue;
      bank[chosen]=item.to;
      for(const id of item.ids)previous.set(id,{to:item.to,slot:chosen});
      for(let j=item.from;j<=item.to;j++){
        const {i,end}=chain[j];
        for(const id of item.ids)rows[i].fixed.set(id,(chosen-mid)*(end?-1:1)*scale);
      }
    }
  }
}
