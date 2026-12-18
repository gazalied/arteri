import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {compileAtlas} from '../src/cartography/atlas.mjs';
import {makeNetwork,unzipTables} from '../src/transit/feed.mjs';
import {project} from '../src/maps/viewport.mjs';

const [zip,out]=process.argv.slice(2);
if(!zip||!out)throw Error('Pass the pinned TransJakarta ZIP and a JSON output path.');
const bytes=await readFile(zip);
const hash=createHash('sha256').update(bytes).digest('hex');
assert.equal(hash,'6f0c4f9161f3e930efe72d0cefc205dcbcb5fd74d9b8f013a3343d23131fc297');
const unzip=createRequire(import.meta.url)('../src/vendor/fflate.js');
const feed=makeNetwork(unzipTables(bytes,unzip),'transjakarta.zip');
const route='L13E',segment=2294,arc=segment+1;
const stages={}, rewrites=[];
const graphStages=['passenger','carriageways','topology'];
const simplify=({a,b,i,routes,estimate})=>({a,b,i,routes,estimate});
const audit=(stage,data)=>{
  if(stage==='matched')stages.matched={tracks:data.trackEvidence.filter(t=>t.route===route),
    vertices:data.vertices.slice(),edges:data.edges.filter(e=>e.routes.includes(route)).map(simplify)};
  if(stage==='passenger-route'&&data.route===route)stages.passengerRoute={master:data.master,edges:data.edges.map(simplify)};
  if(stage==='carriageway-rewrite'&&data.edge.routes.includes(route))rewrites.push({
    before:[data.edge.a,data.edge.b],after:data.vertices,routes:data.edge.routes
  });
  if(graphStages.includes(stage))stages[stage]=data.edges.filter(e=>e.routes.includes(route)).map(simplify);
  if(stage==='cartographic')stages.corridor=data.corridors[segment];
};
const layout=await compileAtlas(feed,feed.routes.map(r=>r.id),undefined,undefined,null,{trace:true,audit});
const {vertices,raw,routes,a,b}=stages.corridor;
assert.deepEqual([a,b],[7307,25154]);
assert.ok(routes.includes('8D')&&routes.includes(route));
const hopKey=(a,b)=>Math.min(a,b)+':'+Math.max(a,b);
const requested=vertices.slice(1).map((b,i)=>[vertices[i],b]);
const near=new Set(vertices), desired=new Set(requested.map(([a,b])=>hopKey(a,b)));
const stagesNear=Object.fromEntries(graphStages.map(stage=>[stage,stages[stage].filter(e=>near.has(e.a)||near.has(e.b))]));
const describe=(a,b)=>({nodes:[a,b],samples:[stages.matched.vertices[a],stages.matched.vertices[b]]});
const rewritesNear=rewrites.filter(r=>r.after.some(v=>near.has(v))||r.before.some(v=>near.has(v)));
const patterns=feed.patterns.filter(p=>p.route===route);
const shapes=feed.geometry.filter(g=>g.route===route);
const nearest=(target,path)=>{
  let best={distance:Infinity},from=0;
  for(let j=1;j<path.length;j++){
    const [a,b]=[path[j-1],path[j]], dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    const t=Math.max(0,Math.min(1,((target[0]-a[0])*dx+(target[1]-a[1])*dy)/(length*length||1)));
    const distance=Math.hypot(target[0]-a[0]-t*dx,target[1]-a[1]-t*dy);
    if(distance<best.distance)best={distance,along:from+t*length,shapeLeg:j-1};
    from+=length;
  }
  return best;
};
const arcWalk=walk=>walk.map(a=>{
  const c=layout.corridors[Math.abs(a)-1];return {arc:a,from:a>0?c.a:c.b,to:a>0?c.b:c.a};
});
const probes=raw.flatMap((a,i)=>{
  const b=raw[i+1];
  return b?[a,...[.25,.5,.75].map(t=>a.map((v,d)=>v+(b[d]-v)*t))]:[a];
});
const result={hash,route,segment,arc,vertices,preDeformationMetres:raw,corridorRoutes:routes,
  sourceShapes:shapes.map(shape=>{
    const path=shape.coords.map(xy=>project(...xy,layout.reference.origin));
    const trace=stages.matched.tracks.find(t=>t.key===shape.key);
    const hits=trace.links.filter(([a,b])=>desired.has(hopKey(a,b))).map(([a,b])=>describe(a,b));
    const touching=trace.links.filter(([a,b])=>near.has(a)||near.has(b)).map(([a,b])=>describe(a,b));
    return {key:shape.key,observations:shape.coords.length,sourceProvided:shape.source,
      trips:patterns.filter(p=>p.shapeKeys.includes(shape.key)).flatMap(p=>p.tripIds),
      closestAtQuarterSpan:probes.map(p=>nearest(p,path)),exactMatchedLinks:hits,touchingMatchedLinks:touching};
  }),
  passengerFamily:stages.passengerRoute.master,
  passengerRouteEdges:stages.passengerRoute.edges.filter(e=>near.has(e.a)||near.has(e.b)),
  graphStages:stagesNear,carriagewayEdges:rewritesNear,
  exactSupportByStage:requested.map(([a,b])=>{
    const k=hopKey(a,b);
    return {link:[a,b],matched:stages.matched.edges.some(e=>hopKey(e.a,e.b)===k),
      passenger:stages.passenger.some(e=>hopKey(e.a,e.b)===k),
      carriageways:stages.carriageways.some(e=>hopKey(e.a,e.b)===k),
      topology:stages.topology.some(e=>hopKey(e.a,e.b)===k)};
  }),
  orderedWalks:patterns.map(p=>{
    const walk=arcWalk(layout.patternPaths[p.key]),indices=new Set();
    walk.forEach(({from,to},i)=>{
      if(near.has(from)||near.has(to))for(let k=Math.max(0,i-3);k<=Math.min(walk.length-1,i+3);k++)indices.add(k);
    });
    return {tripIds:p.tripIds,shapeKeys:p.shapeKeys,directions:p.directions,
      orderedCallCount:p.stops.length,pattern:p.key,walkArcCount:walk.length,usesSegment:walk.some(a=>Math.abs(a.arc)===arc),
      localWalk:[...indices].map(i=>walk[i]),usingNearbyArcs:walk.filter(({arc})=>
        [2286,2287,2293,2294,2295,2309,2311,2312,2313,2314,2315,2316].includes(Math.abs(arc)))};
  })};
assert.equal(result.sourceShapes.length,5);
assert.ok(result.orderedWalks.every(p=>!p.usesSegment));
await writeFile(out,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({segment,shapes:shapes.length,passengerFamily:result.passengerFamily,
  recordedSupport:result.exactSupportByStage,walks:result.orderedWalks.map(p=>({trips:p.tripIds,usesSegment:p.usesSegment}))}));
