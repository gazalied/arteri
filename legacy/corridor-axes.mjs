import {throughTrails} from '../src/cartography/carriageways.mjs';

const axes=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const basis=axes.map(([x,y])=>{const d=Math.hypot(x,y);return [x/d,y/d];});
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const add=(a,v,n)=>[a[0]+v[0]*n,a[1]+v[1]*n];
const mag=p=>Math.hypot(p[0],p[1]);
const distance=(a,b)=>mag(sub(a,b));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const intersection=(a,b)=>{
  const [x,y]=a.normal,[u,v]=b.normal,d=x*v-y*u;
  if(Math.abs(d)<.01)return null;
  return [(a.side*v-y*b.side)/d,(x*b.side-a.side*u)/d];
};

// Fit a whole through trail on a small number of axes before splitting it
// at stops and route changes. This lets a stop, ramp or route label sit on
// a long stroke without forcing a new elbow there.
export function fitCorridorAxes(graph,design,step,pitch){
  const {vertices,anchored,pinned}=graph,positions=design.slice(),placed=new Set(pinned);
  const cell=880,stations=new Map(),hash=(x,y)=>x+':'+y;
  for(const id of anchored){
    const p=vertices[id],key=hash(Math.floor(p[0]/cell),Math.floor(p[1]/cell));
    let list=stations.get(key);if(!list)stations.set(key,list=[]);
    list.push({id,p});
  }
  const trails=throughTrails(graph).filter(t=>t.ids.length>=5&&t.ids[0]!==t.ids.at(-1)&&!t.legs[0].estimate);
  for(const t of trails){
    t.walk=[0];let shared=0;
    for(const [i,e] of t.legs.entries()){
      const m=distance(vertices[t.ids[i]],vertices[t.ids[i+1]]);
      t.walk.push(t.walk.at(-1)+m);shared+=m*Math.log1p(e.routes.length-1);
    }
    t.m=t.walk.at(-1);t.rank=t.m+shared*.39;
  }
  trails.sort((a,b)=>b.rank-a.rank||a.ids[0]-b.ids[0]||a.legs[0].i-b.legs[0].i);
  let fitted=0;
  for(const {ids,walk,m} of trails){
    if(m<420)continue;
    const own=new Set(ids),raw=ids.map(id=>vertices[id]),clearance=new Float64Array(ids.length);
    for(const [i,p] of raw.entries()){
      const x=Math.floor(p[0]/cell),y=Math.floor(p[1]/cell);
      let near=1760;
      for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
        for(const s of stations.get(hash(x+u,y+v))||[])if(!own.has(s.id)){
          near=Math.min(near,distance(s.p,p));
        }
      }
      const safety=anchored.has(ids[i])?170:205;
      clearance[i]=safety+clamp((near-285)*.70,0,anchored.has(ids[i])?245:1070);
    }
    const knots=[0],spacing=Math.max(112,step*3.4);
    for(let i=1;i<ids.length;i++){
      if(walk[i]-walk[knots.at(-1)]>=spacing||i===ids.length-1||placed.has(ids[i]))knots.push(i);
    }
    const cost=new Float64Array(knots.length).fill(Infinity),via=[];
    cost[0]=0;
    for(let s=0;s<knots.length-1;s++){
      const a=knots[s];
      // Complex turns and close stations can retain the local layout.
      if(cost[s]+2.75<cost[s+1]){cost[s+1]=cost[s]+2.75;via[s+1]={s,a,b:knots[s+1]};}
      for(let t=s+1;t<knots.length&&t<=s+90;t++){
        const b=knots[t],span=walk[b]-walk[a];
        if(span<Math.min(270,m*.4))continue;
        const delta=sub(raw[b],raw[a]),bearing=Math.atan2(delta[1],delta[0]),
          z=(8+Math.round(bearing/(Math.PI/4)))%8,u=basis[z],normal=[-u[1],u[0]],forward=dot(delta,u);
        if(forward<span*.78)continue;
        const interval=pitch/(z%2?Math.SQRT2:1);
        let minimum=-Infinity,maximum=Infinity,sum=0,sq=0,count=0,room=0,wrong=0,previous=dot(raw[a],u);
        for(let i=a;i<=b;i++){
          const p=raw[i],t=dot(p,u),side=dot(p,normal),h=clearance[i];
          if(t<previous)wrong+=previous-t;
          previous=t;
          minimum=Math.max(minimum,side-h);maximum=Math.min(maximum,side+h);
          if(minimum>maximum||wrong>Math.max(step*1.45,span*.036))break;
          if(placed.has(ids[i])){
            const want=dot(positions[ids[i]],normal);
            minimum=Math.max(minimum,want-pitch*.53);maximum=Math.min(maximum,want+pitch*.53);
          }
          sum+=side;sq+=side*side;room+=h;count++;
        }
        if(count!==b-a+1||minimum>maximum)continue;
        const low=Math.ceil(minimum/interval-1e-9),high=Math.floor(maximum/interval+1e-9);
        if(low>high)continue;
        const side=clamp(Math.round(sum/count/interval),low,high)*interval;
        const meanError=Math.sqrt(Math.max(0,sq/count-2*side*sum/count+side*side));
        const scale=Math.max(162,room/count*.59);
        const loss=cost[s]+1.49+(meanError/scale)**2*(span/2750)+(z%2?.08:0);
        if(loss<cost[t]){
          cost[t]=loss;via[t]={s,a,b,u,normal,side,span,forward};
        }
      }
    }
    const runs=[];
    for(let k=knots.length-1;k>0;){const t=via[k];runs.push(t);k=t.s;}
    runs.reverse();
    // A slight sideways drift can make two long parallel fits with a short
    // shelf between them. If one axis fits the full strip, keep that axis.
    for(let i=0;i<runs.length-1;i++){
      const a=runs[i];if(!a.u)continue;
      let j=i+1;
      while(j<runs.length&&runs[j].u!==a.u&&walk[runs[j].b]-walk[a.b]<1720)j++;
      const b=runs[j];if(!b||b.u!==a.u)continue;
      const aLen=a.span,bLen=b.span,gap=walk[b.a]-walk[a.b];
      if(aLen<680||bLen<680||gap>Math.min(1720,(aLen+bLen)*.29))continue;
      const {u,normal}=a,forward=dot(sub(raw[b.b],raw[a.a]),u),span=walk[b.b]-walk[a.a];
      if(forward<span*.85||Math.abs(a.side-b.side)>880)continue;
      let low=-Infinity,high=Infinity,wrong=0,last=dot(raw[a.a],u);
      for(let k=a.a;k<=b.b;k++){
        const p=raw[k],id=ids[k],t=dot(p,u),s=dot(p,normal),room=clearance[k];
        if(t<last)wrong+=last-t;last=t;
        low=Math.max(low,s-room);high=Math.min(high,s+room);
        if(placed.has(id)){
          const lock=dot(positions[id],normal);
          low=Math.max(low,lock-pitch*.45);high=Math.min(high,lock+pitch*.45);
        }
      }
      const interval=pitch/(u[0]&&u[1]?Math.SQRT2:1),l=Math.ceil(low/interval-1e-9),r=Math.floor(high/interval+1e-9);
      if(l>r||wrong>Math.max(step*1.9,span*.035))continue;
      const mean=(a.side*aLen+b.side*bLen)/(aLen+bLen);
      const side=clamp(Math.round(mean/interval),l,r)*interval;
      runs.splice(i,j-i+1,{a:a.a,b:b.b,u,normal,side,span,forward});
      i--;
    }
    const on=(p,t)=>add(p,t.normal,t.side-dot(p,t.normal));
    for(const [i,t] of runs.entries()){
      if(!t.u)continue;
      t.start=on(raw[t.a],t);t.end=on(raw[t.b],t);
      const last=runs[i-1];if(!last?.u||placed.has(ids[t.a]))continue;
      const corner=intersection(last,t);
      if(corner&&distance(corner,raw[t.a])<=clearance[t.a]*1.32&&
        dot(sub(corner,last.start),last.u)>last.forward*.46&&dot(sub(t.end,corner),t.u)>t.forward*.46){
        last.end=corner;t.start=corner;
      }
    }
    for(const t of runs){
      if(!t.u)continue;
      const reach=dot(sub(t.end,t.start),t.u);if(reach<=0)continue;
      const moved=[];let last=-Infinity,ok=true;
      for(let i=t.a;i<=t.b;i++){
        const id=ids[i],rawRun=clamp(dot(sub(raw[i],t.start),t.u),0,reach);
        const fraction=(walk[i]-walk[t.a])/t.span;
        const v=i===t.a?0:i===t.b?reach:Math.max(last,rawRun*.72+reach*fraction*.28);
        const q=add(t.start,t.u,v);last=v;
        if(distance(q,raw[i])>clearance[i]*1.2){ok=false;break;}
        if(placed.has(id)){
          if(distance(positions[id],q)>pitch*2.1&&i>t.a&&i<t.b){ok=false;break;}
        }else moved.push([id,q]);
      }
      if(!ok||moved.length<2)continue;
      for(const [id,q] of moved){positions[id]=q;placed.add(id);}
      fitted++;
    }
  }
  return {positions,fitted};
}
