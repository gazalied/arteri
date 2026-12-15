import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeNetwork,unzipTables} from '../src/transit/feed.mjs';
import {compileAtlas} from '../src/cartography/atlas.mjs';
import {DiagramView,inkScene} from '../src/maps/diagram.mjs';
import {diagramPoint} from '../src/maps/viewport.mjs';

const [file,out,key]=process.argv.slice(2);
if(!file||!out||!key)throw Error('Pass GTFS ZIP, output directory and dataset key.');
const unzip=createRequire(import.meta.url)('../src/vendor/fflate.js');
const bytes=await readFile(file);
const hash=createHash('sha256').update(bytes).digest('hex');
const start=performance.now();
const feed=makeNetwork(unzipTables(bytes,unzip),file);
const allCounts=feed.counts;
const imports=Math.round(performance.now()-start);
const routeIds=feed.routes.map(r=>r.id);
assert.ok(routeIds.length);
const options={routes:new Map(feed.routes.map(r=>[r.id,r])),hidden:new Set(),labels:true,grid:false,stop:null,focus:null,laneMode:'detailed'};
const w=1200,h=840;
const locations=key==='transjakarta'?[
  ['menteng-gondangdia',[106.838,-6.192],3.1],
  ['bundaran-hi-tosari',[106.8224,-6.198],2.3],
  ['sudirman-thamrin-monas',[106.823,-6.185],4.25],
  ['casablanca-karet',[106.8368,-6.221],3.65],
  ['csw-asean-blok-m',[106.8008,-6.2425],2.25],
  ['simpang-kuningan-mampang',[106.8268,-6.2400],2.10],
  ['senen',[106.8443,-6.1748],2.55],
  ['bundaran-senayan',[106.80094,-6.227869],1.28],
  ['pengendapan-kahfi-ii',[106.80754,-6.35948],1.65],
]:[['portland-central',[-70.255,43.658],5.3]];
const fit=scene=>Math.min((w-95)/(scene.bounds[2]-scene.bounds[0]),(h-95)/(scene.bounds[3]-scene.bounds[1]));
const counts=new Set(routeIds);

function semantic(scene){
  const stops=new Set(scene.stops.flatMap(stop=>stop.stopIds));
  const served=new Set(scene.corridors.flatMap(road=>road.routes));
  const patterns=feed.patterns.filter(p=>counts.has(p.route));
  let broken=0,empty=0,passengerStops=0,unplaced=0,discontinuousPatterns=0,foreignArcs=0,unorderedCalls=0,missingPlatforms=0;
  const stopAt=new Map(scene.stops.flatMap(s=>s.stopIds.map(id=>[id,s])));
  for(const stop of feed.stops)if(stop.routes.some(r=>counts.has(r))){
    passengerStops++;
    if(!stops.has(stop.id))unplaced++;
  }
  for(const p of patterns){
    const arcs=scene.patternPaths[p.key]??[];
    if(p.stops.length>1&&!arcs.length)empty++;
    let last,bad=false;
    const visits=p.stops.map(id=>stopAt.get(id)?.stations.find(s=>s.routes.includes(p.route))?.node);
    missingPlatforms+=visits.filter(node=>node==null).length;
    const ordered=visits.filter((node,i)=>!i||node!==visits[i-1]);
    const nodes=[];
    for(const arc of arcs){
      const edge=scene.corridors[Math.abs(arc)-1];
      if(!edge?.routes.includes(p.route)){foreignArcs++;bad=true;continue;}
      const first=arc>0?edge.a:edge.b,next=arc>0?edge.b:edge.a;
      if(last!==undefined&&last!==first){broken++;bad=true;}
      if(!nodes.length)nodes.push(first);
      last=next;nodes.push(next);
    }
    if(bad)discontinuousPatterns++;
    if(ordered.length>1){
      let i=0;
      for(const node of nodes)if(node===ordered[i])i++;
      if(i!==ordered.length||nodes[0]!==ordered[0]||nodes.at(-1)!==ordered.at(-1))unorderedCalls++;
    }
  }
  return {passengerStops,unplaced,attachedStops:scene.stops.filter(s=>s.attached).length,missingRoutes:routeIds.filter(r=>!served.has(r)).length,
    patterns:patterns.length,empty,broken,discontinuousPatterns,foreignArcs,missingPlatforms,unorderedCalls};
}

function metrics(scene,view,sceneInk){
  const scale=view.k, distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  let octilinear=0,legs=0,short=0,meaningfulBends=0,roadLength=0;
  const inside=([x,y])=>x>=0&&x<w&&y>=0&&y<h;
  const screen=([x,y])=>[x*scale+view.x,y*scale+view.y];
  for(const road of scene.corridors){
    const points=road.points.map(screen);
    let previous=null;
    for(let k=1;k<points.length;k++){
      const a=points[k-1],b=points[k],length=distance(a,b);
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      if(inside([(a[0]+b[0])/2,(a[1]+b[1])/2])){
        roadLength+=length;
        if(length>=6){legs++;if(Math.abs(angle-Math.round(angle/(Math.PI/4))*(Math.PI/4))<.10)octilinear++;}
        else short++;
        if(previous!==null&&Math.abs(Math.sin(previous-angle))>.19)meaningfulBends++;
      }
      previous=angle;
    }
  }
  const ink=sceneInk(scene,options,w,h,view,t=>t.length*6.3);
  return {visibleServices:new Set(ink.lines.flatMap(l=>l.routes)).size,lines:ink.lines.length,
    stops:new Set(ink.stops.map(n=>n.node?.id).filter(x=>x!=null)).size,labels:ink.texts.length,
    segmentsUnder6px:short,bends:meaningfulBends,lengthPx:Math.round(roadLength),
    preferredAnglePercent:legs?Math.round(100*octilinear/legs):null, parallelConflict:parallelConflict(ink.lines),
    transitions:ink.joins.length};
}

function parallelConflict(lines){
  const cell=24,bins=new Map(),segments=[],seen=new Set();
  let length=0,pairs=0;
  for(const line of lines){
    for(let i=1;i<line.points.length;i++){
      const a=line.points[i-1],b=line.points[i],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<9||Math.max(a[0],b[0])<0||Math.min(a[0],b[0])>w||Math.max(a[1],b[1])<0||Math.min(a[1],b[1])>h)continue;
      const axis=[dx/len,dy/len];
      const id=segments.length;
      const before=new Set();
      for(let j=Math.floor(Math.max(-cell,Math.min(a[0],b[0])-5)/cell);j<=Math.floor(Math.min(w+cell,Math.max(a[0],b[0])+5)/cell);j++){
        for(let k=Math.floor(Math.max(-cell,Math.min(a[1],b[1])-5)/cell);k<=Math.floor(Math.min(h+cell,Math.max(a[1],b[1])+5)/cell);k++){
          const label=j+':'+k;let bin=bins.get(label);
          if(!bin)bins.set(label,bin=[]);
          for(const n of bin)before.add(n);
          bin.push(id);
        }
      }
      for(const n of before){
        const segment=segments[n],q=segment.line;
        if(q.segment===line.segment||q.nodeA===line.nodeA||q.nodeB===line.nodeB||q.nodeA===line.nodeB||q.nodeB===line.nodeA)continue;
        if(Math.abs(axis[0]*segment.axis[0]+axis[1]*segment.axis[1])<.975)continue;
        const ax=segment.a[0]-a[0],ay=segment.a[1]-a[1],bx=segment.b[0]-a[0],by=segment.b[1]-a[1];
        const from=ax*axis[0]+ay*axis[1],to=bx*axis[0]+by*axis[1];
        const left=Math.max(0,Math.min(from,to)),right=Math.min(len,Math.max(from,to));
        if(right-left<9)continue;
        const t=((left+right)*.5-from)/(to-from);
        const separation=Math.abs((-ax*axis[1]+ay*axis[0])*(1-t)+(-bx*axis[1]+by*axis[0])*t);
        if(separation<(line.width+q.width)*.5){
          length+=right-left;
          const p=[q.segment,line.segment].sort((a,b)=>a-b).join(':');
          if(!seen.has(p)){seen.add(p);pairs++;}
        }
      }
      segments.push({line,a,b,axis});
    }
  }
  return {pairs,pixels:Math.round(length)};
}

function localityAnchor(layout,center){
  const p=diagramPoint(center,layout.reference);
  const nearest=layout.stops.filter(stop=>stop.attached).map(stop=>({stop,d:Math.hypot(p[0]-stop.ground[0],p[1]-stop.ground[1])}))
    .sort((a,b)=>a.d-b.d).slice(0,12);
  let x=0,y=0,total=0;
  for(const {stop:s,d} of nearest){
    const weight=1/(.35+d)**2;
    x+=(s.pos[0]-s.ground[0])*weight;y+=(s.pos[1]-s.ground[1])*weight;total+=weight;
  }
  return total?[p[0]+x/total,p[1]+y/total]:p;
}

async function evaluate(target,{compileAtlas,DiagramView,inkScene},engine){
  global.gc?.();
  const begin=performance.now(),profile={};
  const layout=await compileAtlas(feed,routeIds,undefined,undefined,null,{engine,profile});
  const compileMs=Math.round(performance.now()-begin);
  const maxRssMiB=Math.round(process.resourceUsage().maxRSS/1024);
  const semanticResult=semantic(layout);
  const stats={compileMs,profile,maxRssMiB,serializedBytes:Buffer.byteLength(JSON.stringify(layout)),
    semantics:semanticResult,diagnostics:layout.design??null,locations:{}};
  assert.equal(semanticResult.missingRoutes,0);
  assert.equal(semanticResult.unplaced,0);
  assert.equal(semanticResult.foreignArcs,0);
  assert.equal(semanticResult.unorderedCalls,0);
  assert.equal(semanticResult.discontinuousPatterns,0);
  assert.equal(semanticResult.missingPlatforms,0);
  const [left,top,right,bottom]=layout.bounds,base=fit(layout);
  for(const [label,center,span] of [['full-network',null,null],...locations]){
    const pos=center?localityAnchor(layout,center):[(left+right)/2,(top+bottom)/2];
    const k=span?w/(span*10):base;
    const cam={x:w/2-pos[0]*k,y:h/2-pos[1]*k,k,ratio:k/base};
    const then=performance.now();
    stats.locations[label]=metrics(layout,cam,inkScene);
    const view={width:w,height:h,layout,cam,base:{k:base},opt:{...options,laneMode:label==='full-network'?'compact':'detailed'},
      ctx:{measureText:t=>({width:t.length*6.3})}};
    const svg=DiagramView.prototype.svg.call(view,key+' / '+label+' / '+target);
    await writeFile(join(out,key+'-'+label+'-'+target+'.svg'),svg);
    stats.locations[label].sceneMs=Math.round((performance.now()-then)*10)/10;
  }
  return stats;
}
await mkdir(out,{recursive:true});
const candidateApi={compileAtlas,DiagramView,inkScene};
let baseline=null,alphaBundle=null;
if(process.env.ARTERI_BASELINE){
  const from=name=>import(pathToFileURL(resolve(process.env.ARTERI_BASELINE,'dist',name+'.mjs')));
  const [atlas,diagram]=await Promise.all([from('atlas'),from('diagram')]);
  baseline=await evaluate('baseline',{...atlas,...diagram},'legacy');
  alphaBundle=await evaluate('alpha-bundle',{...atlas,...diagram},'bundle-v2');
}
const candidate=await evaluate('candidate',candidateApi);
const summary={file,key,hash,allCounts,selectedRoutes:routeIds.length,imports,node:process.version,baseline,alphaBundle,candidate};
await writeFile(join(out,key+'-comparison.json'),JSON.stringify(summary,null,2));
console.log('ARTERI_COMPARISON '+JSON.stringify(summary));
