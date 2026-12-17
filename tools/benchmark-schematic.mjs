import {designs} from '../src/cartography/design-style.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {makeNetwork,unzipTables} from '../src/transit/feed.mjs';
import {compileAtlas} from '../src/cartography/atlas.mjs';
import {DiagramView,inkScene} from '../src/maps/diagram.mjs';
import {servicesAtStops} from '../src/transit/station-services.mjs';
import {resolveStations} from '../src/transit/station-geometry.mjs';
import {patternSegments} from '../src/transit/pattern-paths.mjs';
import {finalInkAudit} from './final-ink-audit.mjs';
import {envelopeBenchmark, caseEvidence} from './targeted-iii-evidence.mjs';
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
const reform=process.env.ARTERI_REFORM;
const comparison=process.env.ARTERI_REFORM_IV;
const style=designs[process.env.ARTERI_STYLE]??designs.locality;
const experiment=process.env.ARTERI_ENVELOPES==='1';
const w=1200,h=840,serviceIndex=servicesAtStops(feed),stationModel=resolveStations(feed);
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
  ['andara-margasatwa',[106.80356,-6.313577],2.9],
  ['ragunan-jagakarsa',[106.817,-6.314],4.4],
  ['kota-bambu-kemanggisan',[106.7969,-6.1888],2.7],
  ['slipi-petamburan',[106.799804,-6.20118],1.5],
  ['d41-sawangan',null,null,['D41']],
  ['d11-depok-cibubur',null,null,['D11']],
  ['d31-d32-cinere',null,null,['D31','D32']],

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

function metrics(scene,view,ink){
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
  const turnDegrees=ink.lines.reduce((sum,line)=>{
    const p=line.points;let turn=0;
    for(let i=2;i<p.length;i++){
      const a=Math.atan2(p[i-1][1]-p[i-2][1],p[i-1][0]-p[i-2][0]);
      const b=Math.atan2(p[i][1]-p[i-1][1],p[i][0]-p[i-1][0]);
      turn+=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));
    }
    return sum+turn*180/Math.PI;
  },0);
  return {turnDegrees:Math.round(turnDegrees),visibleServices:new Set(ink.lines.flatMap(l=>l.routes)).size,lines:ink.lines.length,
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
  const begin=performance.now(),profile={},stages={};
  const audit=target==='candidate'&&key==='transjakarta'?(stage,data)=>{
    if(stage==='matched')stages.matched=data.edges.map(({a,b,routes,estimate},id)=>({id,a,b,routes:[...routes],estimate,
      points:[data.vertices[a],data.vertices[b]].map(p=>p.map(v=>v/100))}));
    if(stage==='reserves')stages.reserves=data;
    if(stage==='cartographic')stages.cartographic=data.corridors.map(({a,b,points,routes,estimate},id)=>({id,a,b,points,routes,estimate}));
  }:null;
  const layout=await compileAtlas(feed,routeIds,undefined,undefined,null,{engine,profile,audit,design:style,reform:target==='reform-iv'?'channels':target==='candidate'&&reform});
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
  const views=[['full-network',null,null],...locations].map(([label,center,span,codes])=>{
    if(codes){
      const ids=new Set(feed.routes.filter(r=>codes.includes(r.code)).map(r=>r.id));
      if(!layout.movementScene||!ids.size)return null;
      const boxes=layout.movementScene.lanes.filter(p=>ids.has(p.route)).map(p=>p.box);
      if(!boxes.length)return null;
      const bounds=[Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];
      const k=fit({bounds});
      return [label,null,{k,x:w/2-(bounds[0]+bounds[2])*k/2,y:h/2-(bounds[1]+bounds[3])*k/2,ratio:k/base},ids];
    }
    const pos=center?localityAnchor(layout,center):[(left+right)/2,(top+bottom)/2];
    const k=span?w/(span*10):base;
    return [label,center,{x:w/2-pos[0]*k,y:h/2-pos[1]*k,k,ratio:k/base}];
  }).filter(Boolean);
  const traceIds=['1-R07','6M-R07','8D-R05','P11-R09','JAK.102-R04'];
  const selectedPattern=trip=>{
    const p=feed.patterns.find(p=>p.tripIds.includes(trip));
    assert.ok(p,trip);
    const nodeFor=new Map(layout.stops.flatMap(s=>s.stopIds.map(id=>[id,s.id])));
    const arcs=layout.patternPaths[p.key],pattern=p.stops.map(id=>nodeFor.get(id)).filter(id=>id!=null);
    return {focus:p.route,pattern,activePattern:p.key,patternSegments:patternSegments(arcs),
      journeys:[{route:p.route,key:p.key,arcs}],attention:{routes:[p.route],stops:pattern}};
  };
  const exp=experiment&&target==='candidate'?await envelopeBenchmark({
    layout,options:{...options,serviceIndex,stationModel,junctionAudit:'coordinated'},base,w,h,views,key,out,
    traceIds:key==='transjakarta'?traceIds:[],selectedPattern,metrics
  }):null;
  if(exp)stats.envelopes=exp.summary;
  for(const [label,center,cam,foreground] of views){
    const opt={...options,laneMode:label==='full-network'?'compact':'detailed'};
    if(target==='candidate'||target==='reform-iv')Object.assign(opt,{serviceIndex,stationModel,junctionAudit:'coordinated'});
    if(foreground)opt.hidden=new Set(routeIds.filter(r=>!foreground.has(r)));
    const then=performance.now();
    const ink=inkScene(layout,opt,w,h,cam,t=>t.length*6.3);
    const frameMs=Math.round((performance.now()-then)*10)/10;
    const focusAudit=target==='candidate'&&!reform&&label==='csw-asean-blok-m';
    const final=finalInkAudit(ink,w,h,focusAudit);
    const {events:conflicts,stationEvents,...finalInk}=final;
    const view={width:w,height:h,layout,cam,base:{k:base},opt,ctx:{measureText:t=>({width:t.length*6.3})}};
    stats.locations[label]={...metrics(layout,cam,ink),frameMs,finalInk};
    if(target==='candidate'&&center&&!reform){
      const control=inkScene(layout,{...opt,junctionAudit:'independent'},w,h,cam,t=>t.length*6.3);
      assert.deepEqual(control.lines.map(l=>l.points),ink.lines.map(l=>l.points),'fixed corridor geometry');
      const endpoints=scene=>scene.joins.map(l=>[l.audit.node,l.audit.arcs,l.audit.endpoints]);
      assert.deepEqual(endpoints(control),endpoints(ink),'fixed connector endpoints');
      stats.locations[label].fixedPorts={adjusted:ink.joins.filter(l=>l.audit?.adjusted).length,independent:finalInkAudit(control,w,h)};
      const runNormal=(camera)=>inkScene(layout,{...opt,junctionAudit:null},w,h,camera,t=>t.length*6.3);
      const time=(fn)=>{const start=performance.now();fn();return Math.round((performance.now()-start)*10)/10;};
      stats.locations[label].interactiveSceneMs={first:time(()=>runNormal(cam)),pan:time(()=>runNormal({...cam,x:cam.x+14,y:cam.y+7}))};
      if(focusAudit){
        await writeFile(join(out,key+'-'+label+'-independent.svg'),DiagramView.prototype.svg.call(
          {...view,opt:{...opt,junctionAudit:'independent'}},key+' / '+label+' / independent connectors'));
        const shows=points=>points.some(([x,y])=>x>=-100&&x<=w+100&&y>=-100&&y<=h+100);
        const screen=point=>[point[0]*cam.k+cam.x,point[1]*cam.k+cam.y];
        const matched=stages.matched.map(e=>({...e,points:e.points.map(screen)})).filter(e=>shows(e.points));
        const cartographic=stages.cartographic.map(e=>({...e,points:e.points.map(screen)})).filter(e=>shows(e.points));
        const corridorIds=new Set(ink.lines.map(l=>l.segment));
        const corridor=layout.corridors.flatMap((c,id)=>corridorIds.has(id)?[{id,a:c.a,b:c.b,routes:c.routes,points:c.points.map(screen),
          slots:layout.laneSlots.detailed[id]}]:[]);
        const patterns=feed.patterns.filter(p=>layout.patternPaths[p.key]?.some(a=>corridorIds.has(Math.abs(a)-1))).map(p=>({
          key:p.key,route:p.route,code:options.routes.get(p.route)?.code,directions:p.directions,tripIds:p.tripIds,
          calls:p.stops.map((id,i)=>[id,p.access?.[i]]),localArcs:layout.patternPaths[p.key].filter(a=>corridorIds.has(Math.abs(a)-1)),
        }));
        const geography=feed.geometry.map((g,i)=>({id:i,route:g.route,key:g.key,source:g.source,points:g.coords.map(v=>screen(diagramPoint(v,layout.reference)))}))
          .filter(g=>shows(g.points)).map(g=>({...g,points:g.points.filter(p=>shows([p]))}));
        const csw={hash,commit:process.env.ARTERI_AUDIT_COMMIT??null,viewport:[w,h],camera:cam,
          geography,matched,cartographic,corridor,patterns,reserves:stages.reserves,offset:ink.lines,ports:ink.joins.map(l=>({
            ...l.audit,route:l.route,width:l.width,casing:l.casing?ink.separator:0,
          })),connectors:ink.joins,independentConnectors:control.joins,stations:ink.stations,markers:ink.stops,labels:ink.texts,badges:ink.badges,
          separator:ink.separator,offsetConflicts:conflicts.filter(e=>!e.connector),finalConflicts:conflicts,stationContacts:stationEvents};
        const nodeFor=new Map(layout.stops.flatMap(s=>s.stopIds.map(id=>[id,s.id])));
        csw.traceTasks=[];
        for(const trip of traceIds){
          const p=feed.patterns.find(p=>p.tripIds.includes(trip));
          assert.ok(p,trip);
          const arcs=layout.patternPaths[p.key],pattern=p.stops.map(id=>nodeFor.get(id)).filter(id=>id!=null);
          const selection={...opt,focus:p.route,pattern,activePattern:p.key,patternSegments:patternSegments(arcs),
            journeys:[{route:p.route,key:p.key,arcs}],attention:{routes:[p.route],stops:pattern}};
          const trace=inkScene(layout,selection,w,h,cam,t=>t.length*6.3);
          assert.ok(trace.lines.some(l=>l.alpha===1&&l.routes.includes(p.route)),trip);
          const boarding=p.stops.flatMap((id,i)=>nodeFor.has(id)&&ink.stops.some(s=>s.node.id===nodeFor.get(id))?
            [{id,access:p.access[i],visit:i}]:[]);
          csw.traceTasks.push({trip,pattern:p.key,route:p.route,direction:p.directions,boarding,
            localArcs:arcs.filter(a=>corridorIds.has(Math.abs(a)-1)),highlighted:trace.lines.filter(l=>l.alpha===1).length,
            connectors:trace.joins.length});
          await writeFile(join(out,key+'-'+label+'-trace-'+trip+'.svg'),
            DiagramView.prototype.svg.call({...view,opt:selection},'Route tracing / '+trip));
        }
        if(exp)await writeFile(join(out,key+'-'+label+'-cases.json'),JSON.stringify(
          caseEvidence(csw,exp.layout,exp.events,layout,feed.geometry),null,2));
        await writeFile(join(out,key+'-'+label+'-stages.json'),JSON.stringify(csw));
        const dots=conflicts.map(e=>'<circle cx="'+e.at[0]+'" cy="'+e.at[1]+'" r="2.7" fill="'+
          (e.connector?'#853bc1':'#dd4a2f')+'" opacity=".72"/>').join('');
        await writeFile(join(out,key+'-'+label+'-conflicts.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
          ink.lines.map(l=>'<polyline points="'+l.points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#697480" opacity=".42"/>').join('')+dots+'</svg>');
      }
    }
    if(reform&&target==='candidate'&&label==='csw-asean-blok-m'){
      const names=['P00017','G00012','G00087','G00584','G00728','B06578P','B06579P','B08540P'];
      const nodes=new Map(layout.stops.flatMap(s=>s.stopIds.map(id=>[id,s])));
      const anchors=names.map(id=>nodes.get(id)?.pos);
      assert.ok(anchors.every(Boolean));
      const [
        x0,y0,x1,y1
      ]=[Math.min(...anchors.map(p=>p[0])),Math.min(...anchors.map(p=>p[1])),
        Math.max(...anchors.map(p=>p[0])),Math.max(...anchors.map(p=>p[1]))];
      const W=Math.max(w,Math.ceil((x1-x0)*cam.k+420)),H=Math.max(h,Math.ceil((y1-y0)*cam.k+360));
      const expanded={...view,width:W,height:H,cam:{...cam,x:W/2-(x0+x1)*cam.k/2,y:H/2-(y0+y1)*cam.k/2}};
      const all=inkScene(layout,opt,W,H,expanded.cam,t=>t.length*6.3);
      const byStroke=new Map([...all.lines,...all.joins].map(l=>[l.id,l.points]));
      stats.locations[label].expanded={viewport:[W,H],camera:expanded.cam,
        routes:new Set(all.lines.flatMap(l=>l.routes)).size,
        anchors:Object.fromEntries(names.map((id,i)=>[id,anchors[i]])),
        finalInk:finalInkAudit(all,W,H)};
      await writeFile(join(out,key+'-'+label+'-expanded.svg'),
        DiagramView.prototype.svg.call(expanded,key+' / CSW–ASEAN–Blok M'));
      stats.traces=[];
      for(const trip of traceIds){
        const selection=selectedPattern(trip),p=feed.patterns.find(p=>p.tripIds.includes(trip));
        const selected={...opt,...selection};
        const rendered=inkScene(layout,selected,W,H,expanded.cam,t=>t.length*6.3);
        const bright=[...rendered.lines,...rendered.joins].filter(l=>l.routes.includes(p.route)&&l.top>=2);
        assert.ok(bright.length,trip);
        for(const line of bright)assert.deepEqual(line.points,byStroke.get(line.id),trip+' kept geometry');
        stats.traces.push({trip,route:p.route,calls:p.stops.map((id,i)=>[id,p.access[i]]),localStrokes:bright.length});
        await writeFile(join(out,key+'-'+label+'-trace-'+trip+'.svg'),
          DiagramView.prototype.svg.call({...expanded,opt:selected},'Route tracing / '+trip));
      }
    }
    const svg=DiagramView.prototype.svg.call(view,key+' / '+label+' / '+target);
    await writeFile(join(out,key+'-'+label+'-'+target+'.svg'),svg);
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
let preTarget=null;
if(process.env.ARTERI_PRE_TARGET){
  const from=name=>import(pathToFileURL(resolve(process.env.ARTERI_PRE_TARGET,'src',name+'.mjs')));
  const [atlas,diagram]=await Promise.all([from('cartography/atlas'),from('maps/diagram')]);
  preTarget=await evaluate('pre-target',{...atlas,...diagram});
}
let reformIV=null;
if(comparison){
  const from=name=>import(pathToFileURL(resolve(comparison,'src',name+'.mjs')));
  const [atlas,diagram]=await Promise.all([from('cartography/atlas'),from('maps/diagram')]);
  reformIV=await evaluate('reform-iv',{...atlas,...diagram});
}
const candidate=await evaluate('candidate',candidateApi);
const summary={file,key,hash,allCounts,selectedRoutes:routeIds.length,imports,node:process.version,baseline,alphaBundle,preTarget,reformIV,candidate};
await writeFile(join(out,key+'-comparison.json'),JSON.stringify(summary,null,2));
console.log('ARTERI_COMPARISON '+JSON.stringify(summary));
