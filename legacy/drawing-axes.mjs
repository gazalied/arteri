import {gridPath} from './grid-layout.mjs';

const normals=[[0,1],[1,-1],[1,0],[1,1]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const push=(map,k,v)=>{let a=map.get(k);if(!a)map.set(k,a=[]);a.push(v);};

// Remove short shelves left by separate grid fits at adjacent stops.
// Only diagram nodes can move; graph edges and source coordinates are untouched.
export function straightenDrawing(roads,stops,step){
  const base=new Map(),exact=new Map(),allArms=new Map(),byAxis=new Map(),locks=new Set(),rows=[];
  const lattice=c=>c.points.map(p=>p.map(x=>Math.round(x/step)));
  for(const [i,c] of roads.entries()){
    const ps=lattice(c),a=ps[0],b=ps.at(-1);
    base.set(c.a,a);base.set(c.b,b);
    exact.set(c.a,c.points[0]);exact.set(c.b,c.points.at(-1));
    push(allArms,c.a,i);push(allArms,c.b,i);
    if(c.rampTurn||c.terminalStem||c.a===c.b){locks.add(c.a);locks.add(c.b);}
    if(c.estimate||c.rampTurn||c.terminalStem||c.a===c.b)continue;
    const [x,y]=sub(b,a),length=dist(a,b),axis=(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%4;
    const n=normals[axis],along=axis===2?y:x,sides=ps.map(p=>dot(n,p)),range=Math.max(...sides)-Math.min(...sides);
    if(!along||length<3||range>(c.routes.length>1?5:4)||range/length>.24)continue;
    const votes=new Map();let walk=0;
    for(let j=1;j<ps.length;j++){
      const m=dist(ps[j-1],ps[j]);walk+=m;
      if(sides[j]===sides[j-1])votes.set(sides[j],(votes.get(sides[j])||0)+m);
    }
    if(!votes.size||walk>1.25*length)continue;
    const row={...c,i,axis,length,range,votes};rows.push(row);
    push(byAxis,c.a+':'+axis,{row,sign:Math.sign(along)});
    push(byAxis,c.b+':'+axis,{row,sign:-Math.sign(along)});
  }
  const links=new Map();
  for(const arms of byAxis.values()){
    const choices=[];
    for(const a of arms.filter(a=>a.sign<0))for(const b of arms.filter(b=>b.sign>0)){
      const shared=a.row.routes.filter(r=>b.row.routes.includes(r)).length;
      if(shared)choices.push({a:a.row,b:b.row,score:shared*4+Math.min(3,Math.min(a.row.length,b.row.length)*.12)});
    }
    choices.sort((a,b)=>b.score-a.score||a.a.i-b.a.i||a.b.i-b.b.i);
    const used=new Set();
    for(const {a,b} of choices)if(!used.has(a.i)&&!used.has(b.i)){
      used.add(a.i);used.add(b.i);push(links,a,b);push(links,b,a);
    }
  }
  const runs=[],seen=new Set();
  for(const r of rows){
    if(seen.has(r))continue;
    const chain=[r];seen.add(r);
    for(let j=0;j<chain.length;j++)for(const s of links.get(chain[j])||[])if(!seen.has(s)){seen.add(s);chain.push(s);}
    if(!chain.some(s=>s.range)||chain.reduce((n,s)=>n+(s.routes.length>=2?s.length:0),0)<11)continue;
    runs.push({chain,n:normals[r.axis],rank:chain.reduce((m,s)=>m+s.length*Math.min(4,s.routes.length),0)});
  }
  const moved=new Map(),straight=new Set(),point=id=>moved.get(id)??base.get(id);
  for(const {chain,n} of runs.sort((a,b)=>b.rank-a.rank)){
    const nodes=new Set(chain.flatMap(s=>[s.a,s.b])),scores=new Map();
    for(const s of chain)for(const [d,w] of s.votes)scores.set(d,(scores.get(d)||0)+w*Math.min(4,s.routes.length));
    for(const [target] of [...scores].sort((a,b)=>b[1]-a[1]||a[0]-b[0])){
      const next=new Map();let ok=true;
      for(const id of nodes){
        const p=point(id);
        if(dot(p,n)===target){next.set(id,p);continue;}
        if(locks.has(id)){ok=false;break;}
        let best=null,error=5.01;
        for(let x=-5;x<=5;x++)for(let y=-5;y<=5;y++){
          const d=Math.hypot(x,y),q=[p[0]+x,p[1]+y];
          if(d<error&&dot(q,n)===target){best=q;error=d;}
        }
        if(!best){ok=false;break;}
        next.set(id,best);
      }
      if(!ok)continue;
      const at=id=>next.get(id)??point(id);
      const straightHere=new Set(chain.map(s=>s.i));
      for(const i of new Set([...nodes].flatMap(id=>allArms.get(id)))){
        const c=roads[i],{a,b}=c;if(a===b)continue;
        if(dot(sub(at(b),at(a)),sub(base.get(b),base.get(a)))<=0){ok=false;break;}
        // Keep a nearby ramp's own bend instead of making a new shelf on
        // its short end just to satisfy a different through street.
        if(straightHere.has(i)||c.points.length<3)continue;
        const ps=lattice(c);
        for(const [id,u,v] of [[a,ps[0],ps[1]],[b,ps.at(-1),ps.at(-2)]]){
          const shift=sub(at(id),u),tangent=sub(v,u);
          if(Math.abs(shift[0]*tangent[1]-shift[1]*tangent[0])>2.05*Math.hypot(...tangent)){ok=false;break;}
        }
        if(!ok)break;
      }
      if(!ok)continue;
      for(const [id,p] of next){moved.set(id,p);locks.add(id);}
      for(const s of chain)straight.add(s.i);
      break;
    }
  }
  const toPoint=p=>p.map(v=>v*step);
  const drawn=id=>dist(point(id),base.get(id))?toPoint(point(id)):exact.get(id);
  for(const [i,c] of roads.entries()){
    if(straight.has(i)){c.points=[drawn(c.a),drawn(c.b)];continue;}
    const a=point(c.a),b=point(c.b);
    if(!dist(a,base.get(c.a))&&!dist(b,base.get(c.b)))continue;
    const old=lattice(c),middle=old.slice(1,-1).filter(q=>dist(q,a)>2&&dist(q,b)>2),ps=[a,...middle,b];
    const ids=ps.map((_,j)=>j);
    c.points=gridPath(ids,ids,[old[0],...middle,old.at(-1)].map(toPoint),ps,step);
    c.points[0]=drawn(c.a);c.points[c.points.length-1]=drawn(c.b);
  }
  for(const s of stops){
    const primary=s.stations.find(p=>dist(p.pos,s.pos)<1e-6);
    for(const p of s.stations)if(moved.has(p.node))p.pos=drawn(p.node);
    if(primary)s.pos=primary.pos;
  }
  return straight.size;
}
