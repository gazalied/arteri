const comparePoints=(a,b)=>a[0]-b[0]||a[1]-b[1];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const span=points=>points.slice(1).reduce((sum,p,i)=>sum+distance(p,points[i]),0);

function nearTrack(a,b,limit){
  return a.every(p=>b.slice(1).some((q,i)=>{
    const u=b[i],dx=q[0]-u[0],dy=q[1]-u[1],l=dx*dx+dy*dy;
    const t=Math.max(0,Math.min(1,((p[0]-u[0])*dx+(p[1]-u[1])*dy)/(l||1)));
    return distance(p,[u[0]+dx*t,u[1]+dy*t])<=limit;
  }));
}

// A set of short, nearby alignments between the same two diagram ports
// becomes one bundle when there is no boarding in the interior. Keep the
// exact directional traversal for every trip, including cycles and branches.
export function bundleJunctionApproaches(roads,stops,paths,order,modeFor=()=>null){
  const boarded=new Set(stops.flatMap(stop=>stop.stations.map(mark=>mark.node)));
  const arms=new Map(),seen=new Set(),alternatives=new Map();
  for(const [i,e] of roads.entries())for(const node of [e.a,e.b]){
    if(!arms.has(node))arms.set(node,[]);
    arms.get(node).push(i);
  }
  const port=node=>boarded.has(node)||arms.get(node).length!==2;
  const eligible=e=>!(e.estimate||e.rampTurn||e.terminalStem||e.a===e.b);
  for(const [start,list] of arms){
    if(!port(start))continue;
    for(let i of list){
      if(seen.has(i)||!eligible(roads[i]))continue;
      const chain=[],raw=[],points=[];
      let node=start,meters=0;
      while(chain.length<5&&!seen.has(i)&&eligible(roads[i])){
        seen.add(i);
        const e=roads[i],forward=e.a===node;
        chain.push(forward?i+1:-i-1);
        meters+=e.meters;
        for(const [target,source] of [[raw,e.raw],[points,e.points]]){
          const p=forward?source:source.slice().reverse();
          target.push(...(target.length?p.slice(1):p));
        }
        node=forward?e.b:e.a;
        if(port(node)||meters>510)break;
        i=arms.get(node).find(k=>k!==i);
      }
      if(node===start||!port(node)||meters>510||raw.length<2)continue;
      const a=Math.min(start,node),b=Math.max(start,node);
      if(start!==a){chain.reverse();for(let j=0;j<chain.length;j++)chain[j]*=-1;raw.reverse();points.reverse();}
      const key=a+':'+b;
      if(!alternatives.has(key))alternatives.set(key,[]);
      alternatives.get(key).push({a,b,chain,raw,points,meters});
    }
  }
  const replacements=new Map(),bundles=[];
  for(const choices of alternatives.values()){
    if(choices.length<2)continue;
    const score=c=>span(c.points)+c.points.length*.14;
    choices.sort((a,b)=>score(a)-score(b)||comparePoints(a.points[1],b.points[1]));
    const available=new Set(choices);
    for(const main of choices){
      if(!available.delete(main))continue;
      const bundle=[main];
      for(const other of available){
        const a=Math.min(main.meters,other.meters),b=Math.max(main.meters,other.meters);
        const tolerance=Math.min(135,48+a*.45);
        if(a<b*.35||!nearTrack(main.raw,other.raw,tolerance)||!nearTrack(other.raw,main.raw,tolerance))continue;
        available.delete(other);bundle.push(other);
      }
      if(bundle.length<2)continue;
      const members=new Set(bundle.flatMap(c=>c.chain.flatMap(arc=>roads[Math.abs(arc)-1].routes)));
      if(new Set([...members].map(modeFor)).size>1)continue;
      // A route that enters in the middle would lose a junction. A route
      // that traverses the chain from either end is safe to map as one arc.
      const interior=new Map();
      for(const item of bundle)for(const arc of item.chain)interior.set(Math.abs(arc),item);
      const used=new Set();
      let valid=true;
      for(const walk of Object.values(paths)){
        for(let j=0;j<walk.length;j++){
          const item=interior.get(Math.abs(walk[j]));if(!item)continue;
          const reverse=walk[j]===-item.chain.at(-1);
          const n=item.chain.length;
          if(!item.chain.every((arc,k)=>walk[j+k]===(reverse?-item.chain[n-k-1]:arc))){valid=false;break;}
          used.add(item);j+=n-1;
        }
        if(!valid)break;
      }
      if(!valid||!used.size)continue;
      const next={a:main.a,b:main.b,raw:main.raw,points:main.points,meters:main.meters,routes:[...members].sort(order),estimate:false};
      const newIndex=roads.length+bundles.length+1;
      bundles.push(next);
      for(const item of bundle)for(const arc of item.chain)replacements.set(Math.abs(arc),{item,newIndex});
    }
  }
  if(!bundles.length)return {roads,paths,count:0};
  const next=[],indices=new Map();
  for(const [i,road] of [...roads,...bundles].entries()){
    if(replacements.has(i+1))continue;
    next.push(road);indices.set(i+1,next.length);
  }
  const walks=Object.fromEntries(Object.entries(paths).map(([key,walk])=>{
    const remapped=[];
    for(let j=0;j<walk.length;j++){
      const arc=walk[j],replacement=replacements.get(Math.abs(arc));
      if(!replacement){remapped.push(Math.sign(arc)*indices.get(Math.abs(arc)));continue;}
      const {item,newIndex}=replacement;
      remapped.push((arc===item.chain[0]?1:-1)*indices.get(newIndex));j+=item.chain.length-1;
    }
    return [key,remapped];
  }));
  return {roads:next,paths:walks,count:bundles.length};
}
