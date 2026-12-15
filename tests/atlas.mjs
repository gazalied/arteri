import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {makeNetwork,unzipTables} from '../src/transit/feed.mjs';
import {compileAtlas} from '../src/cartography/atlas.mjs';
import {classifyLanes} from '../src/cartography/service-lanes.mjs';
import {DiagramView,inkScene,contextInk,contextOpacity} from '../src/maps/diagram.mjs';
import {servesScope} from '../src/maps/geographic.mjs';
import {diagramPoint} from '../src/maps/viewport.mjs';
import {patternSegments,stopService,stopServiceSegments} from '../src/transit/pattern-paths.mjs';
import {nearbyStopIndex} from '../src/transit/nearby.mjs';
const zip=createRequire(import.meta.url)('../src/vendor/fflate.js');

const geo=(x,y)=>[106.8+x/110652,-6.2+y/111195];
const route=(id,type='3')=>({id,code:id,type});
const stop=(id,x,y,routes,name=id)=>({id,name,xy:geo(x,y),parent:'',routes,transfers:[]});
const path=(route,points,source=true)=>({route,coords:points.map(p=>geo(...p)),source});
const fixture={
  routes:[route('local'),route('express'),route('cross'),route('rail','2'),route('parallel'),route('unshaped')],
  stops:[stop('w',0,0,['local','express'],'Terminal West 1'),stop('platform',5,11,['local','express'],'Terminal West 2'),
    stop('intermediate',650,0,['local']),stop('e',1300,0,['local','express']),stop('n',650,500,['cross']),stop('s',650,-500,['cross']),
    stop('u',0,38,['parallel']),stop('v',1300,38,['parallel']),stop('a',0,5,['rail']),stop('b',1300,5,['rail']),
    stop('x',200,-30,['unshaped']),stop('y',450,-30,['unshaped'])],
  geometry:[path('local',[[0,0],[490,0],[690,0],[1300,0]]),path('express',[[1300,7],[699,8],[0,10]]),
    path('cross',[[650,-500],[650,500]]),path('parallel',[[0,38],[1300,38]]),path('rail',[[0,5],[1300,5]]),
    path('unshaped',[[200,-30],[450,-30]],false)],
  groups:[],
  patterns:[{route:'local',stops:['w','platform','intermediate','e'],trips:1},{route:'express',stops:['e','platform','w'],trips:1},
    {route:'cross',stops:['n','s'],trips:1},{route:'parallel',stops:['u','v'],trips:1},{route:'rail',stops:['a','b'],trips:1},{route:'unshaped',stops:['x','y'],trips:1}],
};
const ids=fixture.routes.map(r=>r.id),before=structuredClone(fixture);
const schematic=await compileAtlas(fixture,ids);
assert.deepEqual(fixture,before,'Compilation must preserve GTFS calls and coordinates');
const shared=schematic.corridors.filter(c=>c.routes.includes('local')&&c.routes.includes('express'));
assert.ok(shared.reduce((n,c)=>n+Math.abs(c.points.at(-1)[0]-c.points[0][0]),0)>10,'Overlapping shapes for different stop patterns must share their long central stretch');
assert.ok(shared.every(c=>c.routes.length===2),'A crossing, nearby parallel road, separate transport mode, or estimate must not be bundled');
assert.deepEqual(schematic.stops.find(s=>s.stopIds.includes('intermediate')).routes,['local'],'Express did not call at the intermediate stop');
assert.ok(['w','platform'].every(id=>schematic.stops.some(s=>s.stopIds.length===1&&s.stopIds[0]===id)),'Separate platform IDs are preserved');
assert.ok(schematic.corridors.some(c=>c.estimate&&c.routes.length===1&&c.routes[0]==='unshaped'));
assert.deepEqual(await compileAtlas(fixture,ids),schematic,'Same feed and selection must produce the same map');
console.log('Matched express and local shapes; preserved stop order, rail mode, crossing, estimate and platform identity.');

// Sharing the same road alone is insufficient; boarding permissions and
// direction must agree. A straight non-stop section can group in Compact.
const roads=[{a:0,b:1,meters:300,routes:['a','b','c','d']},{a:1,b:2,meters:300,routes:['a','b','c','d']}];
const boards=['west','mid','east'].map((id,node)=>({stopIds:[id],stations:[{node,routes:node===1?['a','b','d']:['a','b','c','d']}]}));
const schedule={
  routes:['a','b','c','d'].map(id=>route(id)),
  patterns:['a','b','c','d'].map(r=>({route:r,stops:r==='c'?['east','west']:['west','mid','east'],access:r==='d'?['00','10','00']:[]}))
};
assert.deepEqual(classifyLanes(roads,boards,schedule)[0],
  {compact:[['a','b','c','d']],detailed:[['a','b'],['c'],['d']]});
assert.deepEqual(classifyLanes([{a:2,b:3,meters:300,routes:['c','d']}],[],schedule)[0],
  {compact:[['c','d']],detailed:[['c'],['d']]});
const rapid={...schedule,routes:schedule.routes.map(r=>r.id==='d'?{...r,service:'BRT'}:r)};
assert.deepEqual(classifyLanes(roads,boards,rapid)[0].compact,[['a','b','c','d']],
  'The same physical alignment and boarding point support one Compact stroke');
const curb=boards.flatMap(s=>[
  {...s,stations:s.stations.map(p=>({...p,routes:p.routes.filter(r=>r!=='d')}))},
  {stopIds:s.stopIds.map(id=>id+'-brt'),stations:s.stations.map(p=>({...p,routes:['d']}))},
]);
assert.deepEqual(classifyLanes(roads,curb,rapid)[0].compact,[['a','b','c'],['d']],
  'Dedicated and regular curbside services stay distinct in Compact');
const nearby=nearbyStopIndex([stop('p',0,0,['local']),stop('q',45,0,['express']),
  {...stop('platform',22,0,['local']),parent:'st'}, {...stop('station',25,0,['local']),parent:'st'}]);
assert.deepEqual(nearby(['p'],['platform','station']),[{id:'q',meters:45}]);
assert.ok(!nearby(['platform']).some(x=>x.id==='station'),'GTFS station partners are not inferred nearby links');
console.log('Lanes: Compact bundles actual corridors; Detailed separates boarding patterns. Proximity is separate from a GTFS station.');

const picked='1 1W T31 P11 S61 SH2 JAK.31 JAK.102 7Q B13 8D 8E 1C 1E 1M 7B 6W 6U 6N 6M 1P 1Q 1K'.split(' ');
const files=process.argv.slice(2);
for(const file of files.length?files:['src/assets/demo.zip']){
  const start=performance.now(),f=makeNetwork(unzipTables(await readFile(file),zip),file.split('/').at(-1));
  const imported=performance.now()-start,all=f.routes.map(r=>r.id);
  const sets=picked.every(r=>all.includes(r))?[all,picked]:[all];
  for(const selection of sets){
    const started=performance.now(),a=await compileAtlas(f,selection),ms=performance.now()-started;
    const allowed=new Set(selection),actual=new Set(a.corridors.flatMap(c=>c.routes)),represented=new Set(a.stops.flatMap(s=>s.stopIds));
    for(const route of selection)if(f.geometry.some(g=>g.route===route))assert.ok(actual.has(route),'Usable route missing: '+route);
    for(const s of f.stops)if(s.routes.some(r=>allowed.has(r)))assert.ok(represented.has(s.id),'Served stop missing: '+s.id);
    for(const c of a.corridors)assert.ok(c.points.length>1&&c.points.every(p=>p.every(Number.isFinite)));
    assert.ok(a.bounds.every(Number.isFinite));
    assertCorridorGeometry(a);
    const scene=networkScene(a,f);
    for(const view of [scene,networkScene(a,f,'detailed')]){
      assert.deepEqual(new Set(view.lines.flatMap(l=>l.routes)),actual,'All routes appear in the widest network view in either mode');
      assert.ok(view.lines.every(l=>l.alpha===1),'No services are dimmed in the unfiltered network overview');
      assert.ok(view.grid?.vertical.length&&view.grid.horizontal.length);
    }
    assertBoardings(a,f,allowed);
    assertPatternWalks(a,f,allowed);
    assertDefaultView(a,f);
    console.log(JSON.stringify({file:file.split('/').at(-1),gtfsMs:Math.round(imported),layoutMs:Math.round(ms),...a.stats,overviewRoutes:scene.displayed}));
  }
}

function assertCorridorGeometry(layout){
  assert.equal(layout.engine,'arteri-default');
  const ports=new Map();
  for(const [j,c] of layout.corridors.entries()){
    for(const mode of ['compact','detailed']){
      assert.deepEqual(c.lanes[mode].flat().sort(),c.routes.slice().sort());
      assert.equal(layout.laneSlots[mode][j].length,c.routes.length);
      assert.ok(layout.laneSlots[mode][j].every(Number.isFinite));
    }
    for(const [i,p] of c.points.entries()){
      if(i)assert.ok(Math.hypot(c.points[i-1][0]-p[0],c.points[i-1][1]-p[1])>.00009);
    }
    for(const [id,point] of [[c.a,c.points[0]],[c.b,c.points.at(-1)]]){
      if(ports.has(id))assert.deepEqual(ports.get(id),point);
      else ports.set(id,point);
    }
  }
}

function assertDefaultView(layout,feed){
  const [minX,minY,maxX,maxY]=layout.bounds;
  const x=(minX+maxX)/2,y=(minY+maxY)/2,w=1120,h=760,k=30;
  const routes=new Map(feed.routes.map(r=>[r.id,r]));
  const opt={routes,hidden:new Set(),focus:null,stop:null,labels:true,laneMode:'detailed'};
  const cam={k,ratio:12,x:w/2-x*k,y:h/2-y*k};
  const scene=inkScene(layout,opt,w,h,cam,(s,n)=>s.length*n*.52);
  assert.ok(scene.lines.every(l=>l.width>=2.55&&l.points.every(p=>p.every(Number.isFinite))));
  const hidden=scene.lines[0]?.routes[0];
  if(hidden){
    const filtered=inkScene(layout,{...opt,hidden:new Set([hidden])},w,h,cam,(s,n)=>s.length*n*.52);
    const shapes=new Map(scene.lines.map(l=>[l.segment+'|'+l.routes.join('|'),l.points]));
    for(const line of filtered.lines)if(shapes.has(line.segment+'|'+line.routes.join('|')))
      assert.deepEqual(line.points,shapes.get(line.segment+'|'+line.routes.join('|')));
  }
}

function networkScene(layout,feed,laneMode='compact'){
  const [x,y,r,b]=layout.bounds,w=1380,h=860,k=Math.min((w-120)/Math.max(1,r-x),(h-120)/Math.max(1,b-y));
  return inkScene(layout,{routes:new Map(feed.routes.map(r=>[r.id,r])),hidden:new Set(),focus:null,labels:true,stop:null,all:false,dark:true,laneMode,grid:true},
    w,h,{k,x:w/2-(x+r)*k/2,y:h/2-(y+b)*k/2,ratio:1},(s,n)=>s.length*n*.50);
}
function assertBoardings(layout,feed,allowed){
  const endpoints=new Map();
  const k=p=>p.join(',');
  for(const c of layout.corridors)for(const p of [c.points[0],c.points.at(-1)]){
    let path=endpoints.get(k(p));if(!path)endpoints.set(k(p),path=new Set());
    for(const route of c.routes)path.add(route);
  }
  for(const n of layout.stops)for(const station of n.stations){
    assert.ok(station.routes.every(r=>endpoints.get(k(station.pos))?.has(r)), 'Stop must touch each of its displayed lines: '+n.name);
  }
  const active=new Set(layout.corridors.flatMap(c=>c.routes)),s=new Map(layout.stops.flatMap(n=>n.stopIds.map(id=>[id,n])));
  const required=new Map();
  for(const p of feed.patterns)if(p.stops.length>1&&allowed.has(p.route)&&active.has(p.route))for(const id of p.stops){
    if(!required.has(id))required.set(id,new Set());required.get(id).add(p.route);
  }
  for(const [id,routes] of required){
    const n=s.get(id),drawn=new Set(n?.stations.flatMap(a=>a.routes));
    for(const r of routes)assert.ok(drawn.has(r),'No floating or missing boarding point: '+(n?.name||id)+' on '+r);
  }
}
function assertPatternWalks(layout,feed,allowed){
  const byStop=new Map(layout.stops.flatMap(s=>s.stopIds.map(id=>[id,s])));
  for(const p of feed.patterns){
    if(!allowed.has(p.route)||p.stops.length<2)continue;
    const idFor=id=>byStop.get(id).stations.find(s=>s.routes.includes(p.route))?.node;
    const visits=p.stops.map(idFor).filter((id,i,seq)=>!i||id!==seq[i-1]);
    const path=layout.patternPaths[p.key],label=p.route+' · '+p.head;
    if(visits.length<2){assert.equal(path.length,0,label);continue;}
    const calls=[visits[0]];
    for(const arc of path){
      const e=layout.corridors[Math.abs(arc)-1];
      assert.ok(e?.routes.includes(p.route),'Path must belong to its service: '+label);
      assert.equal(calls.at(-1),arc>0?e.a:e.b,'Pattern must be connected: '+label);
      calls.push(arc>0?e.b:e.a);
    }
    assert.equal(calls.at(-1),visits.at(-1),'Pattern must end at its last stop: '+label);
    let index=0;
    for(const id of calls)if(visits[index]===id)index++;
    assert.equal(index,visits.length,'All stops appear in trip order: '+label);
  }
}
async function renamedLayout(original,f){
  const ids=f.routes.map(r=>r.id),rename=new Map(ids.map((r,i)=>[r,'service-'+(ids.length-i)]));
  const back=new Map([...rename].map(([a,b])=>[b,a]));
  const stops=new Map(f.stops.map((s,i)=>[s.id,'place-'+(f.stops.length-i)]));
  const renamed={...f,name:'Other feed',routes:f.routes.map((r,i)=>({...r,id:rename.get(r.id),code:'Route '+i,short:'Route '+i,name:'Title '+i})).reverse(),
    geometry:f.geometry.map(g=>({...g,route:rename.get(g.route)})),
    patterns:f.patterns.map(p=>({...p,route:rename.get(p.route),stops:p.stops.map(id=>stops.get(id))})).reverse(),
    stops:f.stops.map((s,i)=>({...s,id:stops.get(s.id),name:'Stop '+i,routes:s.routes.map(r=>rename.get(r))}))};
  const layout=await compileAtlas(renamed,renamed.routes.map(r=>r.id));
  const paths=(v,map)=>v.corridors.map(c=>JSON.stringify([c.points,c.routes.map(map).sort(),c.estimate])).sort();
  assert.deepEqual(paths(original,r=>r),paths(layout,r=>back.get(r)),'Network geometry does not use service or place names and IDs');
  assert.deepEqual(layout.stops.map(s=>s.pos),original.stops.map(s=>s.pos),'Renaming must not move a stop');
  console.log('Renaming every route and stop leaves the full map geometry identical.');
}
