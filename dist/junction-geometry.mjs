import {gridConnectors} from './grid-layout.mjs';
import {corridorMovements,armPairKey} from './corridor-slots.mjs';

const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const length=p=>Math.hypot(...p);
const unit=p=>{const n=length(p)||1;return p.map(v=>v/n);};
const distance=(a,b)=>length(subtract(a,b));
const equal=(a,b)=>distance(a,b)<1e-7;
const octilinear=(a,b)=>{
  const [x,y]=subtract(b,a).map(Math.abs);
  return x+y>1e-7&&Math.min(x,y,Math.abs(x-y))<1e-7;
};

// Solve the geometry of short junction approaches in the same plane as the
// corridor layout. Stops stay anchored at their existing graph vertices.
export function spaceJunctionApproaches(roads,patterns,pitch,stops=[]){
  const layout={corridors:roads,patternPaths:patterns};
  const {pairs}=corridorMovements(layout),nodes=new Map(),nearby=new Map();
  const cell=8*pitch;
  const cells=(path,visit)=>{
    const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
    for(let x=Math.floor(Math.min(...xs)/cell);x<=Math.floor(Math.max(...xs)/cell);x++)
      for(let y=Math.floor(Math.min(...ys)/cell);y<=Math.floor(Math.max(...ys)/cell);y++)visit(x+':'+y);
  };
  const junction=(node,i,end)=>{
    if(!nodes.has(node))nodes.set(node,[]);
    nodes.get(node).push({i,end,key:i*2+end});
  };
  for(const [i,e] of roads.entries()){
    junction(e.a,i,0);junction(e.b,i,1);
    for(let j=1;j<e.points.length;j++)cells(e.points.slice(j-1,j+1),key=>{
      if(!nearby.has(key))nearby.set(key,new Set());
      nearby.get(key).add(i);
    });
  }
  const facing=(path,end)=>{
    const p=end?path.at(-1):path[0],q=end?path.at(-2):path[1],v=subtract(q,p);
    return {v:unit(v),lead:length(v)};
  };
  function mouth(node,arm,path){
    const neighbors=nodes.get(node);
    if(neighbors.length<3)return 0;
    const {v,lead}=facing(path,arm.end);
    const lanes=roads[arm.i].routes.length;
    let score=0;
    for(const other of neighbors){
      if(other.i===arm.i)continue;
      const w=facing(roads[other.i].points,other.end).v,d=dot(v,w);
      const shared=pairs.get(armPairKey(arm.key,other.key))?.size||0;
      const traffic=Math.min(6,lanes+roads[other.i].routes.length);
      // Two distinct approaches need their own exit bearings. Continuing
      // services favor opposite ports and enough straight lead for a turn.
      if(d>.99)score+=traffic*4;
      else if(d>.69)score+=traffic*.45;
      if(shared)score+=Math.min(4,shared)*(1+d)*1.4;
    }
    const clearance=pitch*(1.5+Math.min(6,lanes)*.65);
    return score+Math.max(0,1-lead/clearance)*Math.min(6,lanes)*2.5;
  }
  function intersects(a,b,c,d){
    const v=subtract(b,a),w=subtract(d,c),z=subtract(c,a),k=cross(v,w);
    if(Math.abs(k)<1e-8){
      if(Math.abs(cross(v,z))>1e-8)return false;
      const lo=dot(v,z),hi=dot(v,subtract(d,a)),end=dot(v,v);
      return Math.min(end,Math.max(lo,hi))-Math.max(0,Math.min(lo,hi))>1e-8;
    }
    const t=cross(z,w)/k,u=cross(z,v)/k;
    return t>1e-7&&t<1-1e-7&&u>=0&&u<=1 || u>1e-7&&u<1-1e-7&&t>=0&&t<=1;
  }
  function clashes(index,path,candidates){
    const hit=new Set();
    for(const i of candidates){
      if(i===index)continue;
      const other=roads[i].points;
      outer:for(let j=1;j<path.length;j++)for(let k=1;k<other.length;k++)
        if(intersects(path[j-1],path[j],other[k-1],other[k])){hit.add(i);break outer;}
    }
    return hit;
  }
  // Slide crowded, unboarded forks along a certified straight through
  // corridor. Both ends of the through corridor stay put; the branch is
  // reconnected on the same grid and keeps its original boarding endpoint.
  const boarding=new Set(stops.flatMap(stop=>stop.stations.map(mark=>mark.node)));
  const pinned=new Set(roads.filter(edge=>edge.rampTurn||edge.terminalStem).flatMap(edge=>[edge.a,edge.b]));
  const placed=new Set();
  let shifted=0;
  const turns=[...nodes].filter(([node,arms])=>arms.length===3&&!boarding.has(node)&&!pinned.has(node));
  turns.sort(([,a],[,b])=>{
    const start=arms=>roads[arms[0].i].points[arms[0].end?roads[arms[0].i].points.length-1:0];
    const p=start(a),q=start(b);return p[0]-q[0]||p[1]-q[1];
  });
  for(const [node,arms] of turns){
    if(arms.some(arm=>placed.has(arm.i)||roads[arm.i].estimate||roads[arm.i].a===roads[arm.i].b))continue;
    const first=roads[arms[0].i].points;
    const at=first[arms[0].end?first.length-1:0];
    let best=null;
    for(const branch of arms){
      const spine=arms.filter(arm=>arm!==branch),e=roads[branch.i];
      if(!pairs.get(armPairKey(spine[0].key,spine[1].key))?.size||e.points.length>3)continue;
      if(spine.some(arm=>roads[arm.i].points.length!==2))continue;
      const [left,right]=spine.map(arm=>roads[arm.i].points[1-arm.end]);
      const v=unit(subtract(left,at)),w=unit(subtract(right,at));
      if(dot(v,w)>-.9999)continue;
      const end=e.points[branch.end?0:e.points.length-1],toward=unit(subtract(end,at));
      // Very tight consecutive forks need a longer straight lead. Slide
      // away from the short side without passing another graph vertex.
      const dl=distance(left,at),dr=distance(right,at),need=pitch*(3+Math.min(6,e.routes.length));
      if(Math.min(dl,dr)>=need||Math.max(dl,dr)<need*1.5)continue;
      const direction=dl<dr?w:v,step=direction.map(x=>Math.sign(x)*pitch);
      const cellPoint=p=>p.map(x=>Math.round(x/pitch));
      const nearbyRoads=new Set();
      cells([left,right,end,at],key=>{for(const id of nearby.get(key)||[])nearbyRoads.add(id);});
      const excluded=new Set(spine.map(arm=>arm.i));
      const old=clashes(branch.i,e.points,nearbyRoads);
      for(const scale of [1,2,3]){
        const p=at.map((x,k)=>x+step[k]*scale);
        if(distance(p,left)<pitch*2||distance(p,right)<pitch*2||
          dot(subtract(p,left),subtract(p,right))>=0||dot(subtract(end,p),toward)<=0)continue;
        if(!octilinear(left,p)||!octilinear(right,p))continue;
        for(const options of gridConnectors(cellPoint(p),cellPoint(end))){
          if(options.length<2||options.length>e.points.length+1)continue;
          const path=options.map(q=>q.map(x=>x*pitch));path[0]=p;path[path.length-1]=end;
          if(path.slice(1).some((q,j)=>!octilinear(path[j],q)))continue;
          const lead=unit(subtract(path[1],p));
          if(Math.abs(dot(lead,v))>.9999||path.slice(1).some((q,j)=>
            intersects(path[j],q,left,p)||intersects(path[j],q,p,right)))continue;
          if([...clashes(branch.i,path,nearbyRoads)].some(id=>!excluded.has(id)&&!old.has(id)))continue;
          const travel=path.slice(1).reduce((sum,q,j)=>sum+distance(path[j],q),0);
          const oldLength=e.points.slice(1).reduce((sum,q,j)=>sum+distance(e.points[j],q),0);
          if(travel>oldLength+2.5*pitch)continue;
          const gain=(Math.min(need,distance(p,left),distance(p,right))-Math.min(dl,dr))/pitch
            -(travel-oldLength)/pitch*.48-(path.length-e.points.length)*.6;
          if(gain>1&&(!best||gain>best.gain))best={branch,spine,p,path,gain};
        }
      }
    }
    if(!best)continue;
    const {branch,spine,p,path}=best;
    for(const arm of spine){
      const e=roads[arm.i];e.points=e.points.slice();e.points[arm.end]=p;
    }
    roads[branch.i].points=branch.end?path.reverse():path;
    for(const arm of arms){
      placed.add(arm.i);
      cells(roads[arm.i].points,key=>{
        if(!nearby.has(key))nearby.set(key,new Set());
        nearby.get(key).add(arm.i);
      });
    }
    shifted++;
  }
  // Two access legs can leave one spine and converge at the same branch.
  // Choose their shapes together so a bend never occupies the other turn.
  function splitSpine(arm){
    const edge=roads[arm.i],node=arm.end?edge.a:edge.b;
    const others=nodes.get(node).filter(other=>other.i!==arm.i);
    if(others.length!==2||others.some(other=>roads[other.i].points.length!==2))return null;
    const [a,b]=others.map(other=>facing(roads[other.i].points,other.end).v);
    if(dot(a,b)>-.99999)return null;
    const joins=pairs.get(armPairKey(others[0].key,others[1].key));
    if(!joins?.size)return null;
    return {node,arms:others,direction:a,point:edge.points[arm.end?0:edge.points.length-1]};
  }
  function straightSpan(a,b){
    let node=a.node,previous=-1;
    for(let k=0;k<7;k++){
      const steps=nodes.get(node).filter(arm=>arm.i!==previous&&
        roads[arm.i].points.length===2&&dot(facing(roads[arm.i].points,arm.end).v,a.direction)>.99999);
      if(steps.length!==1)return false;
      const arm=steps[0],edge=roads[arm.i];
      previous=arm.i;node=arm.end?edge.a:edge.b;
      if(node===b.node)return true;
    }
    return false;
  }
  let spread=0;
  const toGrid=p=>p.map(x=>Math.round(x/pitch));
  for(const arms of nodes.values()){
    if(arms.length!==3)continue;
    for(const onward of arms){
      const [a,b]=arms.filter(arm=>arm!==onward);
      if([a,b].some(arm=>placed.has(arm.i)||roads[arm.i].estimate||roads[arm.i].rampTurn||
        roads[arm.i].points.length>5||!pairs.get(armPairKey(arm.key,onward.key))?.size))continue;
      const legA=splitSpine(a),legB=splitSpine(b);
      if(!legA||!legB||legA.node===legB.node)continue;
      const between=subtract(legB.point,legA.point),axis=unit(between);
      if(Math.abs(dot(axis,legA.direction))<.99999||Math.abs(dot(axis,legB.direction))<.99999||
        distance(legA.point,legB.point)>pitch*22)continue;
      if(legA.arms.some(arm=>arm.i===onward.i)||legB.arms.some(arm=>arm.i===onward.i)||
        !straightSpan({...legA,direction:axis},legB))continue;
      const common=roads[a.i].points[a.end?roads[a.i].points.length-1:0];
      if(distance(common,legA.point)>pitch*25||distance(common,legB.point)>pitch*25)continue;
      const along=dot(subtract(common,legA.point),axis),wide=Math.abs(cross(subtract(common,legA.point),axis));
      if(along<0||along>length(between)||wide<pitch*3)continue;
      const ids=new Set();
      cells([legA.point,legB.point,common],key=>{for(const id of nearby.get(key)||[])ids.add(id);});
      ids.delete(a.i);ids.delete(b.i);
      const oldA=clashes(a.i,roads[a.i].points,ids),oldB=clashes(b.i,roads[b.i].points,ids);
      const ends=arm=>arm.end?roads[arm.i].points.slice().reverse():roads[arm.i].points;
      const old=[ends(a),ends(b)],out=facing(roads[onward.i].points,onward.end).v;
      function options(arm,leg,existing){
        return gridConnectors(toGrid(leg.point),toGrid(common)).map(row=>{
          const p=row.map(q=>q.map(x=>x*pitch)).reverse();p[0]=common;p[p.length-1]=leg.point;return p;
        }).filter(p=>p.length>=2&&p.slice(1).every((q,i)=>octilinear(p[i],q))&&
          ![...clashes(arm.i,p,ids)].some(id=>!existing.has(id)));
      }
      function score(p,q){
        let cost=0;
        for(const row of [p,q]){
          cost+=(row.length-2)*2;
          cost+=(1+dot(facing(row,0).v,out))*1.4;
          for(let j=1;j<row.length;j++)cost+=distance(row[j-1],row[j])/pitch*.8;
        }
        const angle=dot(facing(p,0).v,facing(q,0).v);
        if(angle>.99)cost+=15;else if(angle>.69)cost+=2;
        for(let i=1;i<p.length;i++)for(let j=1;j<q.length;j++)
          if(intersects(p[i-1],p[i],q[j-1],q[j]))cost+=30;
        return cost;
      }
      let best=null,cost=score(...old)-.2;
      for(const p of options(a,legA,oldA))for(const q of options(b,legB,oldB)){
        const trial=score(p,q);if(trial<cost){best=[p,q];cost=trial;}
      }
      if(!best)continue;
      for(const [i,arm] of [a,b].entries()){
        const path=arm.end?best[i].slice().reverse():best[i];
        roads[arm.i].points=path;placed.add(arm.i);
        cells(path,key=>{
          if(!nearby.has(key))nearby.set(key,new Set());
          nearby.get(key).add(arm.i);
        });
      }
      spread+=2;
      break;
    }
  }
  let adjusted=shifted+spread;
  const compare=(a,b)=>a[0]-b[0]||a[1]-b[1];
  const ordered=roads.map((edge,i)=>({edge,i,ends:[edge.points[0],edge.points.at(-1)].sort(compare)}));
  ordered.sort((a,b)=>compare(a.ends[0],b.ends[0])||compare(a.ends[1],b.ends[1]));
  for(const {i,edge} of ordered){
    const p=edge.points;
    if(placed.has(i)||edge.estimate||edge.rampTurn||edge.terminalStem||p.length<3||p.length>9||
      Math.max(nodes.get(edge.a).length,nodes.get(edge.b).length)<3)continue;
    const a=p[0],b=p.at(-1);
    const chord=distance(a,b),travel=p.slice(1).reduce((sum,q,j)=>sum+distance(p[j],q),0);
    if(chord<pitch||chord>pitch*32||travel>chord*1.8+pitch*4)continue;
    const options=gridConnectors(a.map(v=>Math.round(v/pitch)),b.map(v=>Math.round(v/pitch)))
      .map(line=>line.map(q=>q.map(v=>v*pitch))).filter(q=>q.length>1);
    const arms=[{i,end:0,key:i*2},{i,end:1,key:i*2+1}];
    const score=q=>mouth(edge.a,arms[0],q)+mouth(edge.b,arms[1],q)+
      q.slice(1).reduce((sum,r,j)=>sum+distance(q[j],r)/pitch,0)*.21+(q.length-2)*.9;
    let best=p,cost=score(p);
    const candidates=new Set();
    for(const q of [p,...options])cells(q,key=>{for(const id of nearby.get(key)||[])candidates.add(id);});
    const existing=clashes(i,p,candidates);
    for(const q of options){
      // Keep the new elbow close to the route already supported by its source.
      if(!equal(q[0],a)||!equal(q.at(-1),b))continue;
      q[0]=a;q[q.length-1]=b;
      if(q.slice(1).some((point,j)=>!octilinear(q[j],point)))continue;
      const deviations=p.slice(1,-1).map(point=>Math.min(...q.slice(1).map((to,j)=>{
        const from=q[j],v=subtract(to,from),delta=subtract(point,from);
        const t=Math.max(0,Math.min(1,dot(delta,v)/(dot(v,v)||1)));
        return distance(point,from.map((n,k)=>n+v[k]*t));
      })));
      const deviation=Math.max(...deviations);
      if(deviation>pitch*(p.length>3?4.2:3.5))continue;
      const loss=score(q)+deviation/pitch*.7;
      if(loss>=cost-.15||[...clashes(i,q,candidates)].some(id=>!existing.has(id)))continue;
      best=q;cost=loss;
    }
    if(best===p)continue;
    edge.points=best;adjusted++;
    cells(best,key=>{
      if(!nearby.has(key))nearby.set(key,new Set());
      nearby.get(key).add(i);
    });
  }
  return adjusted;
}
