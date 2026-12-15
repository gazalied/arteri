// Work in the diagram plane, in metres. All paths use the same lattice.
// Matching and station identity have already been decided by the source graph.
const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const move=(p,v,t)=>[p[0]+v[0]*t,p[1]+v[1]*t];
const dist=(a,b)=>Math.hypot(...minus(a,b));
const lerp=(a,b,t)=>move(a,minus(b,a),t);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
export function gridStep(step){return clamp(5*Math.round(step*.32/5),10,25);}
export function snapNetwork(positions,pitch,edges,locked=new Set()){
  const snap=p=>p.map(n=>Math.round(n/pitch)),points=positions.map(snap);
  const adjacency=new Map();
  for(const {a,b} of edges){
    if(!adjacency.has(a))adjacency.set(a,[]);
    if(!adjacency.has(b))adjacency.set(b,[]);
    adjacency.get(a).push(b);adjacency.get(b).push(a);
  }
  // Avoid contracting a short, genuine link to a point. Nonadjacent lines
  // may cross on the same lattice coordinate without creating a graph join.
  const idSequence=[...adjacency.keys()].sort((a,b)=>a-b);
  for(const i of idSequence){
    if(locked.has(i))continue;
    const here=points[i],adj=adjacency.get(i);
    if(!adj.some(j=>same(points[j],here)))continue;
    const p=positions[i].map(n=>n/pitch);
    let best=null,cost=Infinity;
    for(let r=0;r<3&&!best;r++)for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
      const q=[here[0]+x,here[1]+y];if(adj.some(j=>(j<i||locked.has(j))&&same(points[j],q)))continue;
      const score=dist(p,q);if(score<cost){best=q;cost=score;}
    }
    if(best)points[i]=best;
  }
  return points;
}
function simplify(points){
  const out=[];
  for(const p of points){
    const last=out.at(-1);
    if(last&&same(last,p))continue;
    if(out.length>=2){
      const a=minus(last,out.at(-2)),b=minus(p,last);
      if(!cross(a,b)&&dot(a,b)>0)out.pop();
    }
    out.push(p);
  }
  return out;
}
function projection(p,a,b){
  const v=minus(b,a),z=clamp(dot(minus(p,a),v)/(dot(v,v)||1),0,1);
  return dist(p,move(a,v,z));
}
export function gridConnectors(a,b){
  if(same(a,b))return [[a]];
  const [x,y]=minus(b,a),dx=Math.abs(x),dy=Math.abs(y),sx=Math.sign(x),sy=Math.sign(y);
  if(!x||!y||dx===dy)return [[a,b]];
  const t=Math.min(dx,dy),first=[a[0]+t*sx,a[1]+t*sy],last=[b[0]-t*sx,b[1]-t*sy];
  const paths=[first,last,[b[0],a[1]],[a[0],b[1]]].map(elbow=>[a,elbow,b]);
  if(t>2){
    const lead=Math.round((Math.max(dx,dy)-t)/2);
    const p=dx>dy?[a[0]+lead*sx,a[1]]:[a[0],a[1]+lead*sy];
    paths.push([a,p,[p[0]+t*sx,p[1]+t*sy],b]);
  }
  return paths.map(simplify);
}
function connector(a,b,reference){
  const samples=reference.length?reference:[lerp(a,b,.5)];
  const score=ps=>{
    const [,mid,end]=ps,elbow=end?1.15:2;
    let length=0,s=0;
    for(let i=1;i<ps.length;i++)length+=dist(ps[i-1],ps[i]);
    for(const p of samples){
      let closest=Infinity;
      for(let i=1;i<ps.length;i++)closest=Math.min(closest,projection(p,ps[i-1],ps[i]));
      s+=closest**2;
    }
    const begin=ps[0],finish=ps.at(-1);
    const diagonal=ps.some((p,i)=>i&&p[0]!==ps[i-1][0]&&p[1]!==ps[i-1][1]);
    return Math.sqrt(s/samples.length)*2.4+(length-dist(begin,finish))*.24+elbow+(diagonal?.45:0);
  };
  let best=[],cost=Infinity;
  for(const line of gridConnectors(a,b)){
    if(line.length<3)return line;
    const q=score(line);if(q<cost){cost=q;best=line;}
  }
  return best;
}
// The route's endpoints are shared graph vertices. Select a short 0/45/90
// connector following the source alignment rather than stair-stepping its GPS samples.
export function gridPath(ids,indices,positions,grid,pitch){
  const all=[];
  for(let i=1;i<indices.length;i++){
    const l=indices[i-1],r=indices[i],a=grid[ids[l]],b=grid[ids[r]];
    const samples=[],step=Math.max(1,Math.floor((r-l)/7));
    for(let j=l+step;j<r;j+=step)samples.push(positions[ids[j]].map(n=>n/pitch));
    if(!samples.length)samples.push(lerp(positions[ids[l]],positions[ids[r]],.5).map(n=>n/pitch));
    const p=connector(a,b,samples);
    all.push(...(all.length?p.slice(1):p));
  }
  return simplify(all).map(p=>p.map(n=>n*pitch));
}
