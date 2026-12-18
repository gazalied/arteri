import {gridConnectors} from './grid-layout.mjs';

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],mag=p=>Math.hypot(...p);
const dist=(a,b)=>mag(sub(a,b)),mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const clamp=(a,l,r)=>Math.max(l,Math.min(r,a));
const snap=(a,pitch)=>a.map(x=>Math.round(x/pitch));
function measure(pts){
  const reach=dist(pts[0],pts.at(-1)),d=sub(pts.at(-1),pts[0]);
  let length=0,back=0,turns=0,deviation=0,prev=null;
  for(let i=1;i<pts.length;i++){
    const v=sub(pts[i],pts[i-1]),m=mag(v);if(m<.01)continue;
    const n=dot(v,d)/(reach||1),q=sub(pts[i],pts[0]);
    deviation=Math.max(deviation,Math.abs(q[0]*d[1]-q[1]*d[0])/(reach||1));
    back+=Math.max(0,-n);length+=m;
    if(prev)turns+=1-clamp(dot(v,prev)/(m*mag(prev)),-1,1);
    prev=v;
  }
  return {length,back,turns,deviation};
}
const loss=(m,source)=>m.length*.60+m.back*1.7+55*m.turns+.44*m.deviation+Math.max(0,m.length-source)*.49;

// Jointly repair a run which the first fit has made longer or wavier.
// A candidate must follow the shaped graph between the same ordered calls.
// Keep the shared endpoints when possible so a fix cannot move a separate street.
export function recoverCorridors(plans,raw,positions,locked,pinned,adjacency,boardAt,places,pitch,walk,straight,rapid){
  const snapWorld=p=>snap(p,pitch).map(v=>v*pitch),proposals=[],legsByNode=new Map();
  function span(p){
    const vector=sub(p.b.p,p.a.p),den=dot(vector,vector);
    const strip=x=>dist(x,mix(p.a.p,p.b.p,clamp(dot(sub(x,p.a.p),vector)/den,0,1)))<Math.min(238,88+p.span*.070);
    const ids=[p.a.node],times=[0],seen=new Set(ids);
    for(let i=1;i<p.mid.length;i++){
      const a=p.mid[i-1],b=p.mid[i];if(a.node===b.node)continue;
      const nodes=walk(a.node,b.node,p.r,strip);
      if(!nodes||nodes.slice(1).some(id=>seen.has(id)))return null;
      let m=0;
      const d=nodes.map((id,j)=>m+=j?dist(raw[id],raw[nodes[j-1]]):0);
      for(let j=1;j<nodes.length;j++){
        const id=nodes[j];seen.add(id);ids.push(id);
        times.push((a.s-p.a.s+(b.s-a.s)*d[j]/(m||1))/p.span);
      }
    }
    const road=ids.reduce((n,id,i)=>n+(i?dist(raw[id],raw[ids[i-1]]):0),0);
    if(ids.length<3||road>p.span*1.34+56)return null;
    return {ids,times,owned:seen,road};
  }
  for(const p of plans){
    const sp=span(p);if(!sp)continue;
    const now=measure(sp.ids.map(i=>snapWorld(positions[i])));
    if(p.mid.length<=4&&p.span>300&&p.worst<Math.min(113,30+p.span*.052)){
      const leg={ids:sp.ids,span:p.span,major:rapid.has(p.r)};
      for(const id of sp.ids){
        let row=legsByNode.get(id);if(!row)legsByNode.set(id,row=[]);row.push(leg);
      }
    }
    if(now.length<p.span*1.12+44&&now.back<45&&now.turns<1.65)continue;
    const need=loss(now,p.span)-Math.min(p.span,sp.road)*.60;
    if(need>95){
      const direct=p.mid.length===2&&p.worst<55;
      proposals.push({p,sp,need:need*(direct?1.23:1)*(rapid.has(p.r)?1.18:1)});
    }
  }
  proposals.sort((a,b)=>b.need-a.need||a.sp.ids[0]-b.sp.ids[0]||a.sp.ids.at(-1)-b.sp.ids.at(-1));
  const fixed=new Map(),rails=new Map();
  for(const u of straight){
    const basis=snap(positions[u],pitch),axes=[];
    for(const {b} of adjacency.get(u)||[]){
      if(!straight.has(b))continue;
      const d=sub(snap(positions[b],pitch),basis),n=mag(d);
      if(n&&(!d[0]||!d[1]||Math.abs(d[0])===Math.abs(d[1]))){
        const axis=d.map(x=>x/n);if(!axes.some(q=>Math.abs(dot(q,axis))>.99))axes.push(axis);
      }
    }
    rails.set(u,{basis,axes});
  }
  const onRail=(u,p,gap)=>{
    const r=rails.get(u);if(!r||gap<=pitch*.72)return true;
    if(!r.axes.length||gap>(boardAt.has(u)?108:156))return false;
    const [x,y]=sub(snap(p,pitch),r.basis);
    return r.axes.every(([a,b])=>Math.abs(a*y-b*x)<.80);
  };
  let count=0;
  for(const {p,sp:{ids,times,owned,road}} of proposals){
    const first=ids[0],last=ids.at(-1),start=snapWorld(positions[first]),end=snapWorld(positions[last]);
    if(dist(start,end)<pitch*2)continue;
    const now=measure(ids.map(id=>snapWorld(positions[id])));
    if(now.length<p.span*1.09+30&&now.back<35&&now.turns<1.3)continue;
    const base=loss(now,Math.min(road,p.span));
    let best=null;
    const options=[[start,end]],delta=sub(p.b.p,p.a.p),major=Math.abs(delta[0])>Math.abs(delta[1])?0:1;
    // A straight axis may be reachable with small, coordinated adjustments
    // of both ends. Refuse a move that would drag an established nearby run.
    if(Math.abs(delta[1-major])<Math.abs(delta[major])*.44){
      const minor=1-major,mean=ids.reduce((a,u)=>a+raw[u][minor],0)/ids.length;
      const offsets=[start[minor],end[minor],Math.round(mean/pitch)*pitch];
      for(const h of offsets){
        const a=start.slice(),b=end.slice();a[minor]=h;b[minor]=h;
        if(dist(a,start)>180||dist(b,end)>180)continue;
        if(pinned.has(first)&&dist(a,start)>pitch||pinned.has(last)&&dist(b,end)>pitch)continue;
        options.push([a,b]);
      }
    }
    if(p.worst<Math.min(80,30+p.span*.044)){
      const geographic=sub(p.b.p,p.a.p),theta=Math.atan2(geographic[1],geographic[0]);
      const dx=end[0]-start[0],dy=end[1]-start[1],axis=Math.round(theta/(Math.PI/4))%4;
      if(axis%2){
        const sign=axis===1||axis===-3?1:-1,err=dy-sign*dx;
        const e=clamp(Math.round(err/pitch),-20,20)*pitch;
        for(const moveA of [0,1,.5]){
          const m=Math.round(e*moveA/pitch)*pitch,n=e-m;
          for(const axisA of [0,1])for(const axisB of [0,1]){
            const a=start.slice(),b=end.slice();
            a[axisA]+=axisA===1?m:-m*sign;
            b[axisB]-=axisB===1?n:-n*sign;
            if(dist(a,start)>170||dist(b,end)>170)continue;
            options.push([a,b]);
          }
        }
      }
    }
    const candidateKeys=new Set();
    for(const [a,b] of options)for(const path of gridConnectors(snap(a,pitch),snap(b,pitch))){
      const key=path.flat().join(':');if(candidateKeys.has(key))continue;candidateKeys.add(key);
      const skeleton=path.map(pt=>pt.map(n=>n*pitch));
      const m=measure(skeleton).length;
      if(!m||m<p.span*.68-38||m>p.span*1.23+58)continue;
      const turns=[0];for(let n=1;n<skeleton.length;n++)turns.push(turns.at(-1)+dist(skeleton[n],skeleton[n-1]));
      // Assign a graph point to each corner. Otherwise the individual
      // pieces on either side of that corner can again choose different bows.
      const stops=times.slice();
      for(let k=1;k<skeleton.length-1;k++){
        const t=turns[k]/m;let nearest=0,d=Math.min(.13,190/p.span);
        for(let j=1;j<ids.length-1;j++){
          const e=Math.abs(stops[j]-t);
          if(e>=d||boardAt.has(ids[j])&&e*p.span>pitch)continue;
          if(t<=stops[j-1]||t>=stops[j+1])continue;
          nearest=j;d=e;
        }
        if(nearest)stops[nearest]=t;
      }
      const updates=new Map();
      let good=true,n=1,cost=0;
      for(let i=0;i<ids.length;i++){
        const u=ids[i],t=clamp(stops[i]*m,0,m);
        while(n<turns.length-1&&t>turns[n])n++;
        const q=snapWorld(mix(skeleton[n-1],skeleton[n],clamp((t-turns[n-1])/(turns[n]-turns[n-1]),0,1)));
        const gap=dist(q,positions[u]),moved=dist(q,raw[u]),source=boardAt.get(u);
        if(!onRail(u,q,gap)||fixed.has(u)&&dist(q,fixed.get(u))>pitch*.7||
           pinned.has(u)&&gap>(source?55:104)||
           moved>(source?300:345)||source?.some(id=>dist(q,places[id].raw)>315)){good=false;break;}
        updates.set(u,q);
        // The path itself can move as one corridor. Charge extra for
        // stretching a branch which does not participate in this fit.
        for(const {b:v,routes} of adjacency.get(u)||[]){
          if(owned.has(v))continue;
          const old=dist(positions[u],positions[v]),next=dist(q,positions[v]),geo=dist(raw[u],raw[v]);
          cost+=Math.max(0,next-Math.max(old,geo+pitch))*(.17+.075*Math.log1p(routes.length));
          if(next+pitch<geo*.30&&old>=geo*.30)cost+=(geo-next)*.24;
        }
        cost+=gap*(source?.length ? .11 : .016)+Math.max(0,moved-150)*.09;
      }
      if(!good)continue;
      const touched=new Set();
      for(const [id,p] of updates)if(dist(p,positions[id])>pitch*.66)
        for(const leg of legsByNode.get(id)||[])touched.add(leg);
      for(const leg of touched){
        if(leg.ids.length===ids.length&&leg.ids.every(id=>owned.has(id)))continue;
        const a=measure(leg.ids.map(id=>snapWorld(positions[id]))),
          b=measure(leg.ids.map(id=>updates.get(id)??snapWorld(positions[id])));
        const debt=loss(b,leg.span)-loss(a,leg.span),tight=leg.major?1:1.35;
        if(debt>Math.max(125,leg.span*.19)*tight&&b.length>Math.max(a.length,leg.span*1.17)+48){
          good=false;break;
        }
        cost+=Math.max(0,debt)*(.58+.22*Number(leg.major));
      }
      if(!good)continue;
      const candidate=measure([...updates.values()]);
      const gain=base-loss(candidate,Math.min(road,p.span))-cost;
      if(gain>Math.max(58,p.span*.036)&&(!best||gain>best.gain)){
        best={updates,gain};
      }
    }
    if(!best)continue;
    for(const [u,q] of best.updates){positions[u]=q;locked.add(u);fixed.set(u,q);}
    count++;
  }
  return count;
}

// Leave a successful long alignment in place when later passes consider
// competing local guides. Membership changes and minor parallel approaches
// do not split the already straight, connected corridor.
export function stableAxes(positions,raw,edges,boarding,pitch,minSpan=1400,minCalls=3){
  const nodes=new Map(),axes=new Map(),keep=new Set();
  const cell=p=>p.map(x=>Math.round(x/pitch));
  const join=(a,b,axis)=>{
    let row=axes.get(axis);if(!row)axes.set(axis,row=new Map());
    for(const [u,v] of [[a,b],[b,a]]){let n=row.get(u);if(!n)row.set(u,n=[]);n.push(v);}
  };
  for(const e of edges){
    if(e.estimate)continue;
    const {a,b}=e,p=nodes.get(a)||cell(positions[a]),q=nodes.get(b)||cell(positions[b]);
    nodes.set(a,p);nodes.set(b,q);
    const [x,y]=sub(q,p),v=sub(raw[b],raw[a]);
    if(!x&&!y||Math.abs(dot([x,y],v))<mag([x,y])*mag(v)*.64)continue;
    if(y===0)join(a,b,0);
    else if(x===0)join(a,b,1);
    else if(x===y)join(a,b,2);
    else if(x===-y)join(a,b,3);
  }
  for(const [axis,net] of axes){
    const seen=new Set();
    for(const u of net.keys()){
      if(seen.has(u))continue;
      const q=[u];seen.add(u);
      let low=Infinity,high=-Infinity,calls=0;
      for(let i=0;i<q.length;i++){
        const id=q[i],along=nodes.get(id)[axis===1?1:0];
        low=Math.min(low,along);high=Math.max(high,along);
        if(boarding.has(id))calls++;
        for(const v of net.get(id))if(!seen.has(v)){q.push(v);seen.add(v);}
      }
      if(calls>=minCalls&&(high-low)*pitch*(axis>1?Math.SQRT2:1)>=minSpan)for(const id of q)keep.add(id);
    }
  }
  return keep;
}
