import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {makeNetwork,unzipTables} from '../dist/feed.mjs';
import {compileAtlas} from '../dist/atlas.mjs';
import {classifyLanes} from '../dist/service-lanes.mjs';
import {DiagramView,inkScene,contextInk,contextOpacity} from '../dist/diagram.mjs';
import {servesScope} from '../dist/geographic.mjs';
import {diagramPoint} from '../dist/viewport.mjs';
import {patternSegments,stopService,stopServiceSegments} from '../dist/pattern-paths.mjs';
import {nearbyStopIndex} from '../dist/nearby.mjs';
const zip=createRequire(import.meta.url)('../dist/loom/vendor/fflate.js');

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
const sharedThenSeparate=classifyLanes(roads,[...boards.slice(0,2),{
  stopIds:['east'],stations:[{node:2,routes:['a']}]
}],{
  ...schedule,
  patterns:schedule.patterns.map(p=>p.route==='b'?{...p,stops:['west','mid']}:p)
});
assert.deepEqual(sharedThenSeparate.map(lane=>lane.detailed),[
  [['a','b'],['c'],['d']],[['a'],['b'],['c'],['d']]
], 'A common pair of calls can share ink before the boarding patterns diverge');
const throughSchedule={routes:['a','b'].map(id=>route(id)),patterns:[
  {route:'a',key:'east',stops:['a-west','a-east']},
  {route:'b',key:'also-east',stops:['b-west','b-east']}
]};
const unboardedRun=roads.map(edge=>({...edge,routes:['a','b']}));
assert.deepEqual(classifyLanes(unboardedRun,[],throughSchedule,{east:[1,2],'also-east':[1,2]})[0].detailed,[['a','b']]);
assert.deepEqual(classifyLanes(unboardedRun,[],throughSchedule,{east:[1,2],'also-east':[-2,-1]})[0].detailed,[['a'],['b']],
  'Verified opposite-direction services retain different Detailed lanes');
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
for(const file of files.length?files:['dist/demo.zip']){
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
    assertGrid(a);
    const scene=networkScene(a,f);
    for(const view of [scene,networkScene(a,f,'detailed')]){
      assert.deepEqual(new Set(view.lines.flatMap(l=>l.routes)),actual,'All routes appear in the widest network view in either mode');
      assert.ok(view.lines.every(l=>l.alpha===1),'No services are dimmed in the unfiltered network overview');
      assert.ok(view.grid?.vertical.length&&view.grid.horizontal.length);
    }
    assertBoardings(a,f,allowed);
    assertPatternWalks(a,f,allowed);
    if(selection===all&&['B51','T31','7A','S31','S12','S14'].every(r=>actual.has(r))){
      checkJakarta(a,f);
      if(['B07269P','B07287P','G00654','G00615'].every(id=>represented.has(id))){
        checkCakung(a,f);
        checkFeedback(a,f);
      }
      await renamedLayout(a,f);
    }
    console.log(JSON.stringify({file:file.split('/').at(-1),gtfsMs:Math.round(imported),layoutMs:Math.round(ms),...a.stats,overviewRoutes:scene.displayed}));
  }
}

function checkJakarta(layout,feed){
  const nodes=new Map(layout.stops.flatMap(s=>s.stopIds.map(id=>[id,s.id])));
  const paths=route=>layout.corridors.filter(c=>c.routes.includes(route));
  assert.ok(paths('S31').some(c=>c.routes.includes('S12')&&c.routes.includes('S14')&&
    Math.hypot(c.points[0][0]-c.points.at(-1)[0],c.points[0][1]-c.points.at(-1)[1])>4),
  'S31, S12 and S14 still share a continuous toll section');

  const B51=layout.stops.filter(s=>s.routes.includes('B51')),cafe=B51.find(s=>s.name==='Cafe Walk');
  assert.equal(B51.filter(s=>s.name==='Cafe Walk').length,1);
  assert.equal(B51.filter(s=>/Industri Raya [12]$/.test(s.name)).length,2,'Different boarding stops stay distinct');
  const stops=new Map(layout.stops.flatMap(s=>s.stopIds.map(id=>[id,s])));
  const raw=new Map(feed.stops.map(s=>[s.id,diagramPoint(s.xy,layout.reference)]));
  const drift=layout.stops.map(s=>100*Math.hypot(s.pos[0]-raw.get(s.stopIds[0])[0],s.pos[1]-raw.get(s.stopIds[0])[1])).sort((a,b)=>a-b);
  assert.ok(drift[Math.floor(drift.length*.95)]<275&&drift.at(-1)<550,
    'Street layout stays near boarding geography across the entire network');
  const find=name=>layout.stops.find(s=>s.name===name);
  const northOf=(first,second)=>{
    assert.ok(find(first).pos[1]<find(second).pos[1],first+' must stay north of '+second);
  };
  northOf('Graha Pejaten','Jati Padang');
  northOf('UNAS','Plaza Oleos');
  northOf('Jln. Pejaten Barat XI','Jati Padang');

  const bliss=find('Flavor Bliss');
  assert.ok(bliss.routes.includes('S61')&&!bliss.routes.includes('S11'));
  const S11=paths('S11'),crossDistance=(p,a,b)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
    return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
  };
  assert.ok(S11.every(c=>c.points.slice(1).every((p,i)=>crossDistance(bliss.pos,c.points[i],p)>.30)),
    'Flavor Bliss must not visually touch S11');
  const sharedToll=layout.corridors.filter(c=>['T11','T12','S11','S61'].every(r=>c.routes.includes(r)));
  assert.ok(sharedToll.some(c=>c.lanes.compact.length===1&&
    c.points.some((p,i)=>i&&Math.hypot(p[0]-c.points[i-1][0],p[1]-c.points[i-1][1])>25)),
    'The four toll services use one sustained centreline in Compact');

  const start=B51.find(s=>s.name==='Cawang Sentral 2').pos,[x,y]=start,[b,c]=cafe.pos;
  const industrial=B51.find(s=>s.name==='Jln. Industri Raya 1').pos,living=B51.find(s=>s.name==='Living Plaza Cikarang').pos;
  const hollywood=B51.find(s=>s.name==='Hollywood Junction').pos;
  assert.ok(living[1]<industrial[1]-8&&hollywood[0]>living[0]+10,'Cikarang keeps the northbound approach, then the eastbound leg');
  assert.ok(paths('B51').some(c=>c.points.some((p,i)=>i&&Math.abs(p[1]-c.points[i-1][1])<.0001&&Math.abs(p[0]-c.points[i-1][0])>25)),
    'B51 has a long horizontal toll leg');
  for(const mode of ['compact','detailed'])assert.ok(networkScene(layout,feed,mode).lines.some(l=>l.routes.includes('T31')),'PIK 2 is in both full-network views');
  const S=paths('S31').find(r=>r.lanes.compact.some(g=>['S12','S14','S31'].every(id=>g.includes(id))));
  assert.ok(S,'The three services from the sketch share a stroke only on their compatible stretch');
  const bintaro=layout.stops.find(s=>s.name==='Bintaro Xchange');
  const leg=paths('S31').filter(c=>c.points.some(p=>samePoint(p,bintaro.pos)));
  assert.equal(leg.length,1,'The terminus has one approach rather than a ramp loop');
  assert.ok(leg[0].routes.includes('S31R'),'Equivalent services keep both IDs on the same short branch');
  assert.ok(networkScene(layout,feed).lines.some(l=>l.routes.includes('T31')),'PIK 2 is visible without selecting the route');

  const routes=new Map(feed.routes.map(r=>[r.id,r])),cent=[(x+b)/2,(y+c)/2],k=5.1,w=1000,h=650;
  const render=(ratio,code,head)=>{
    const p=feed.patterns.find(p=>p.route===code&&p.head===head),picked=patternSegments(layout.patternPaths[p.key]);
    const bounds=layout.bounds;
    const camera=code==='B51'?{k,ratio,x:w/2-cent[0]*k,y:h/2-cent[1]*k}:
      {k:1.25,ratio,x:w/2-(bounds[0]+bounds[2])*.625,y:h/2-(bounds[1]+bounds[3])*.625};
    const scene=inkScene(layout,{routes,hidden:new Set(),focus:code,labels:true,stop:null,all:false,dark:true,
      pattern:p.stops.map(id=>nodes.get(id)),patternSegments:picked},w,h,camera,(s,n)=>s.length*n*.50);
    return {scene,picked};
  };
  const before=render(2.54,'B51','Cikarang').scene,after=render(7,'B51','Cikarang').scene,back=render(7,'B51','Cawang').scene;
  const focus=scene=>scene.lines.filter(l=>l.route==='B51'&&l.top===2).map(l=>l.points);
  assert.ok(focus(before).length);
  assert.deepEqual(focus(before),focus(after),'The route must not move when switching zoom detail');
  assert.ok(after.arrows.some(a=>a.points[1][0]>a.points[0][0]));
  assert.ok(back.arrows.some(a=>a.points[1][0]<a.points[0][0]));
  const to=render(1,'9A','Grogol'),returning=render(1,'9A','Cililitan');
  assert.notDeepEqual(to.picked,returning.picked,'Inbound and outbound paths must differ where their geometry differs');
  assert.equal(to.scene.lines.filter(l=>l.top===2).length,to.picked.size,'Only corridors belonging to the selected 9A pattern are highlighted');
  assert.ok(to.scene.lines.some(l=>l.routes.includes('9A')&&l.alpha<.3),'Other 9A variants remain in the dimmed context');
  console.log('TransJakarta: Pejaten keeps its geography, the highway is shared, Bintaro is a single stub, and 9A highlights one trip.');

}


function checkCakung(layout,feed){
  const stops=new Map(layout.stops.flatMap(n=>n.stopIds.map(id=>[id,n])));
  const routes=new Map(feed.routes.map(r=>[r.id,r]));
  const base={routes,hidden:new Set(),focus:null,stop:null,labels:true,laneMode:'detailed',grid:true};
  const w=1440,h=880,k=37;
  function view([x,y],opt=base){
    return inkScene(layout,opt,w,h,{k,x:w/2-x*k,y:h/2-y*k,ratio:12},(s,n)=>s.length*n*.52);
  }
  const axisIds=['G00654','G00655','B07269P','B07270P','G00648','G00649','G00764','G00763','G00647','G00646','G00656','G00657','G00615','G00614'];
  const p=axisIds.flatMap(id=>stops.get(id).stations.filter(a=>a.routes.includes('2B')).map(a=>a.pos));
  assert.equal(p.length,axisIds.length);
  assert.ok(p.slice(0,10).every(a=>a[1]===p[0][1]),'The 2B corridor has a single eastbound and westbound trunk');
  for(let i=0;i<p.length;i+=2)assert.ok(Math.abs(p[i][1]-p[i+1][1])<=.6,'Opposite 2B platforms travel on the same corridor');
  const east=feed.patterns.find(p=>p.route==='2B'&&p.stops[0]!==p.stops.at(-1)&&p.stops.includes('G00654'));
  const mid=east.stops.slice(east.stops.indexOf('G00654'),east.stops.indexOf('G00615')+1);
  assert.ok(mid.every((id,i)=>!i||stops.get(id).stations.find(s=>s.routes.includes('2B')).pos[0]>=stops.get(mid[i-1]).stations.find(s=>s.routes.includes('2B')).pos[0]),
    'Stops along the straightened route retain their eastbound order');
  const ti=stops.get('B07269P'),ti2=stops.get('B07270P'),detail=view(ti.pos);
  const a=detail.stops.filter(s=>s.node===ti),b=detail.stops.filter(s=>s.node===ti2);
  assert.deepEqual(new Set(a.map(m=>m.route)),new Set(['2B','2F','11D']));
  assert.deepEqual(new Set(b.map(m=>m.route)),new Set(['2B','2F','11D']));
  assert.equal(new Set(a.map(m=>m.p[1])).size,3,'Tipar uses separate lanes in the local view');
  assert.ok(a.every(m=>b.some(n=>n.route===m.route&&Math.hypot(n.p[0]-m.p[0],n.p[1]-m.p[1])>7)));
  const journey=feed.patterns.find(p=>p.route==='JAK.100'&&p.stops.length===55&&p.stops.includes('B03287P'));
  const inset=new Set([...journey.stops.slice(15,34),...journey.stops.slice(42,45)]);
  const pin=stops.get('B07283P'),scene=view(pin.pos);
  const marks=scene.stops.filter(s=>s.route==='JAK.100'&&inset.has(s.node.stopIds[0]));
  assert.equal(marks.length,22,'All boarding points in the audited inset are visible');
  assert.equal(new Set(marks.map(m=>m.p.map(v=>v.toFixed(2)).join(','))).size,22);
  const arrow=id=>marks.find(s=>s.node.stopIds[0]===id);
  const A=arrow('B07285P'),B=arrow('B07287P');
  assert.ok(A.arrow&&B.arrow&&A.arrow[0]*B.arrow[0]+A.arrow[1]*B.arrow[1]<-.9,'Agathis platforms show opposite directions');
  for(const m of [A,B])assert.equal(DiagramView.prototype.hit.call({scene},...m.p).id,m.node.id,'Each Agathis platform can be selected');
  const T=view(ti.pos,{...base,hidden:new Set(['11D'])});
  for(const m of a.filter(s=>s.route!=='11D'))assert.deepEqual(T.stops.find(s=>s.node===ti&&s.route===m.route).p,m.p,
    'Switching a lane off must not move the other boarding symbols');
  const svg=DiagramView.prototype.svg.call({width:w,height:h,cam:{k,x:w/2-pin.pos[0]*k,y:h/2-pin.pos[1]*k},
    base:{k:k/12},layout,opt:base,ctx:{measureText:text=>({width:text.length*6})}},'Cakung');
  for(const id of inset)assert.ok(svg.includes('data-stop="'+id+'" data-route="JAK.100"'),'SVG keeps original stop ID '+id);
  console.log('Cakung: both 2B directions align, three Tipar lanes, 22 distinct Pinus Elok markers and working selection/export.');
}

function checkFeedback(layout,feed){
  const byId=new Map(layout.stops.flatMap(n=>n.stopIds.map(id=>[id,n])));
  const source=new Map(feed.stops.map(s=>[s.id,diagramPoint(s.xy,layout.reference)]));
  const distance=(a,b)=>100*Math.hypot(a[0]-b[0],a[1]-b[1]);
  const leg=(route,head,first,last)=>{
    const patterns=feed.patterns.filter(p=>p.route===route&&(!head||p.head===head)).filter(p=>{
      const names=p.stops.map(id=>byId.get(id)?.name);
      return names.indexOf(first)>=0&&names.lastIndexOf(last)>names.indexOf(first);
    }).sort((a,b)=>b.stops.length-a.stops.length);
    const p=patterns[0],find=name=>p.stops.find(id=>byId.get(id).name===name);
    const a=find(first),b=find(last),node=id=>byId.get(id).stations.find(s=>s.routes.includes(route)).node;
    const roads=layout.patternPaths[p.key].map(i=>layout.corridors[Math.abs(i)-1]);
    const signed=layout.patternPaths[p.key],at=roads.findIndex((e,j)=>(signed[j]>0?e.a:e.b)===node(a)),
      end=roads.findIndex((e,j)=>j>=at&&(signed[j]>0?e.b:e.a)===node(b));
    assert.ok(at>=0&&end>=at,route+' must connect '+first+' to '+last);
    const ink=roads.slice(at,end+1).flatMap((e,i)=>{
      const points=signed[at+i]>0?e.points:e.points.slice().reverse();
      return i?points.slice(1):points;
    });
    const axes=ink.slice(1).map((q,i)=>Math.round(Math.atan2(q[1]-ink[i][1],q[0]-ink[i][0])*4/Math.PI));
    return {meters:ink.slice(1).reduce((m,q,i)=>m+distance(q,ink[i]),0),ground:distance(source.get(a),source.get(b)),
      turns:axes.filter((n,i)=>i>0&&(n-axes[i-1])%8!==0).length};
  };
  for(const [route,head,a,b] of [
    ['6','Ragunan','Jati Padang','Simpang Ragunan Ar-Raudhah'],
    ['5N','Ragunan','Univ. Tarumanegara Cilandak KKO','Jln. Kampung Utan Cilandak KKO'],
    ['D11',null,'D Mall','Kedondong'],
  ]){
    const span=leg(route,head,a,b);
    assert.equal(span.turns,0,route+' should use one line along the straight segment');
    assert.ok(span.meters>span.ground*.78&&span.meters<span.ground*1.2,route+' should keep useful geographic spacing');
  }
  const tb=leg('D21','Lebak Bulus','Plaza Oleos','Ampera 2');
  assert.ok(tb.turns<=2&&tb.meters<tb.ground*1.16,'D21 follows the long through street with at most two bends');
  for(const [a,b,stretch] of [
    ['Cawang Sentral','Simpang Cawang',1.50],['Simpang Cawang','Halim',1.08],
    ['Halim','Kebon Nanas',1.1],['Kebon Nanas','Pedati Prumpung',1.30],
  ]){
    const span=leg('10','Tanjung Priok',a,b);
    assert.ok(span.meters<=span.ground*stretch,a+' → '+b+' should not acquire another ramp loop');
  }
  for(const [route,name] of [['B51','Cafe Walk'],['B41','Komsen']]){
    const station=layout.stops.find(s=>s.name===name&&s.routes.includes(route));
    const leader=new Map(),parent=u=>{
      while(leader.has(u))u=leader.get(u);return u;
    };
    for(const c of layout.corridors)if(c.routes.includes(route)&&c.points.every(p=>distance(p,station.pos)<900)){
      const a=parent(c.a),b=parent(c.b);
      assert.notEqual(a,b,name+' should not have a local vehicle loop');
      leader.set(a,b);
    }
  }
  const widya=layout.stationGroups.find(g=>g.name==='Widya Chandra Telkomsel');
  const marks=widya.members.map(id=>layout.stops[id]);
  assert.ok(widya.directional&&marks.some(n=>n.name.endsWith('Timur'))&&marks.some(n=>n.name.endsWith('Barat')));
  assert.ok(marks.every(a=>marks.every(b=>distance(a.pos,b.pos)<155)),'Widya Chandra platforms should remain close enough to read together');
  assert.equal(new Set(marks.map(n=>n.parent)).size,2,'Paired platform labels must not merge different GTFS stations');
  const terin=layout.stops.find(s=>s.name==='Jln. H. Terin Pangkalan Jati'&&s.routes.includes('JAK.44'));
  const serving=stopService(feed.patterns,terin.stopIds);
  assert.deepEqual(new Set(serving.routes),new Set(['JAK.31','JAK.44']));
  const all=stopServiceSegments(layout,serving.patterns);
  for(const p of serving.patterns)for(const k of layout.patternPaths[p.key]){
    assert.ok(all.get(Math.abs(k)-1)?.has(p.route),'Stop selection shows the full trip, including its terminus');
  }
  const east=byId.get('B05457P'),west=byId.get('B05458P'),w=920,h=660,k=34;
  const opt={routes:new Map(feed.routes.map(r=>[r.id,r])),hidden:new Set(),focus:null,stop:null,labels:false,grid:true};
  const cam={k,x:w/2-k*east.pos[0],y:h/2-k*east.pos[1],ratio:14};
  const details=inkScene(layout,{...opt,laneMode:'detailed'},w,h,cam,()=>0);
  const street=details.stops.filter(m=>m.route==='JAK.74'&&(m.node===east||m.node===west));
  assert.ok(street.length===2&&street.every(m=>m.arrow)&&street[0].arrow[0]*street[1].arrow[0]<-.5&&
    Math.abs(street[0].p[1]-street[1].p[1])>=15,'Opposite curb stops should show on their own side with opposing arrows');
  const bundles=new Map();
  for(const l of details.lines.filter(l=>l.side!==null&&l.routes.some(r=>r==='JAK.74'||r==='11'))){
    const key=l.nodeA+':'+l.nodeB;let row=bundles.get(key);if(!row)bundles.set(key,row=[]);row.push(l);
  }
  assert.ok([...bundles.values()].some(row=>row.length===3&&row.some(l=>l.side===0&&l.routes.includes('11'))&&
    row.filter(l=>l.routes.includes('JAK.74')).length===2),'The dedicated service must run between two curb tracks');
  checkStopFocus(layout,feed,byId);
  checkAccess(layout);
  console.log('Feedback: tested straightness and spacing, ramp loops, platform pairs, stop selection and the three-track corridor.');
}

function checkStopFocus(layout,feed,byId){
  const stop=layout.stops.find(s=>s.name==='Bumiputera'&&s.routes.includes('1B')),
    focus=stopService(feed.patterns,stop.stopIds);
  assert.deepEqual(new Set(focus.routes),new Set(['1B','1P','1T','4C','9D']));
  const segments=stopServiceSegments(layout,focus.patterns);
  for(const p of focus.patterns){
    const path=layout.patternPaths[p.key];
    assert.ok(path.length>1&&[path[0],path.at(-1)].every(k=>segments.get(Math.abs(k)-1)?.has(p.route)),
      'The selected stop lights both ends of each serving pattern');
  }
  const routes=new Map(feed.routes.map(r=>[r.id,r])),opts={routes,hidden:new Set(),labels:false,
    focus:null,stop:stop.id,attention:{routes:focus.routes,stops:[stop.id]},stopSegments:segments,dark:true};
  const [x,y,r,b]=layout.bounds,k=Math.min(1200/(r-x),720/(b-y)),cam={k,x:690-(x+r)*k/2,y:430-(y+b)*k/2,ratio:1};
  for(const laneMode of ['compact','detailed']){
    const view=inkScene(layout,{...opts,laneMode},1380,860,cam,()=>0);
    assert.ok(view.lines.some(l=>l.alpha===1),'Serving corridors must be visible at network scale');
    const context=view.lines.filter(l=>l.alpha!==1);
    assert.ok(context.length>500&&context.every(l=>l.alpha===contextOpacity.line&&l.color===contextInk(true)),
      'Unselected corridors are dim neutral gray in both modes');
    const fit=Object.create(DiagramView.prototype);
    Object.assign(fit,{cam,layout,opt:opts,width:1380,height:860,draw(){}});
    fit.fitServingRoutes();
    for(const [i,set] of segments)if(set.size)for(const [x,y] of layout.corridors[i].points)
      assert.ok(fit.cam.x+x*fit.cam.k>=0&&fit.cam.x+x*fit.cam.k<1020&&fit.cam.y+y*fit.cam.k>=0&&fit.cam.y+y*fit.cam.k<860,
        'Fit serving routes brings the complete branch union into view');
  }
  const short=feed.patterns.find(p=>p.route==='1B'&&p.stops.length===10);
  assert.ok(short&&short.shapeKeys.every(key=>!servesScope({key,pattern:short.key},focus)),
    'The short 1B variant that skips Bumiputera is not highlighted on the geographic map');
  const pattern=focus.patterns.find(p=>p.route==='1B'),walk=patternSegments(layout.patternPaths[pattern.key]),center=stop.pos,scale=55;
  const selected=inkScene(layout,{...opts,focus:'1B',laneMode:'compact',patternSegments:walk,stopSegments:null,attention:null,
    pattern:pattern.stops.map(id=>byId.get(id).id)},1100,950,{k:scale,x:500-center[0]*scale,y:780-center[1]*scale,ratio:18},()=>0);
  const ports=new Map(),lit=selected.lines.filter(l=>l.route==='1B'&&l.alpha===1);
  assert.ok(lit.length>=6);
  for(const l of lit)for(const [node,xy] of [[l.nodeA,l.points[0]],[l.nodeB,l.points.at(-1)]]){
    assert.ok(!ports.has(node)||samePoint(ports.get(node),xy),'A single highlighted route must not break when its shared stroke changes');
    ports.set(node,xy);
  }
  const arcs=layout.patternPaths[pattern.key];
  const from=pattern.stops.findIndex(id=>byId.get(id).name==='Latuharhary 1'),node=id=>byId.get(id).stations.find(a=>a.routes.includes('1B')).node;
  const terminal=node(pattern.stops[from]),a=arcs.findIndex(k=>{
    const e=layout.corridors[Math.abs(k)-1];return (k>0?e.b:e.a)===terminal;
  });
  assert.ok(a>=0&&a+1<arcs.length&&arcs[a]!==-arcs[a+1],
    'The distinct 1B return leg from Latuharhary must not retrace the incoming street');
  const detailed=inkScene(layout,{...opts,focus:'1B',laneMode:'detailed',patternSegments:walk,stopSegments:null,attention:null,
    journeys:[{route:'1B',arcs}],pattern:pattern.stops.map(id=>byId.get(id).id)},1100,950,
    {k:scale,x:500-center[0]*scale,y:780-center[1]*scale,ratio:18},()=>0);
  assert.ok(detailed.joins.every(join=>join.routes.length===1&&join.routes[0]==='1B'),
    'A lane transition joins only the selected journey');
  const stroke=arc=>{
    const lines=detailed.lines.filter(l=>l.segment===Math.abs(arc)-1&&l.alpha===1&&l.routes.includes('1B'));
    return lines.find(l=>l.side===Math.sign(arc))??lines.find(l=>!l.side);
  };
  let continuous=0;
  for(let i=1;i<arcs.length;i++){
    const a=arcs[i-1],b=arcs[i],from=stroke(a),to=stroke(b);
    if(!from||!to)continue;
    const x=a>0?from.points.at(-1):from.points[0],y=b>0?to.points[0]:to.points.at(-1);
    assert.ok(Math.hypot(x[0]-y[0],x[1]-y[1])<.31||
      detailed.joins.some(l=>samePoint(x,l.points[0])&&samePoint(y,l.points.at(-1))||
        samePoint(y,l.points[0])&&samePoint(x,l.points.at(-1))),
      'Consecutive sections of a selected local journey share a port or have a connector');
    continuous++;
  }
  assert.ok(continuous>2);
  console.log('Bumiputera: all five services light from end to end; other routes are gray; 1B stroke remains continuous.');
}

function checkAccess(layout){
  const gal=layout.stops.filter(s=>s.name==='Galunggung'),terminal=gal.flatMap(s=>s.stations),feeder=layout.stops.find(s=>s.name==='Dukuh Atas 5');
  const together=[...terminal,...feeder.stations],nodes=new Set(together.map(s=>s.node)),y=together[0].pos[1];
  const access=layout.corridors.filter(c=>nodes.has(c.a)||nodes.has(c.b));
  assert.equal(gal.length,4,'The four original Galunggung platform records remain in the feed');
  assert.equal(access.length,nodes.size,'One stem and one mouth; no terminal loop');
  assert.ok(access.every(c=>c.points.every(p=>p[1]===y)),'Galunggung and the nearby feeder have one horizontal access stem');
  assert.deepEqual(feeder.routes,['6Q'],'Simple geometry does not add services to a stop');
  const komsen=layout.stops.find(s=>s.name==='Komsen'),node=komsen.stations.find(a=>a.routes.includes('B41')).node;
  const turn=layout.corridors.find(e=>e.rampTurn&&e.routes.includes('B41')&&(e.a===node||e.b===node));
  assert.equal(turn?.points.length,3,'B41 follows one curve instead of a stop-free triangular turn');
  const [a,b,c]=turn.points;
  assert.ok(a[1]===b[1]&&b[0]===c[0]&&c[1]>a[1], 'The ramp turns directly from the shared corridor to the south');
  console.log('Galunggung: single stem with all calls; B41: one southbound turn instead of two ramp arms.');
}

function samePoint(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])<1e-8;}
function assertGrid(layout){
  const step=layout.grid.step;
  const integer=x=>Math.abs(x-Math.round(x))<1e-7;
  for(const c of layout.corridors){
    for(const mode of ['compact','detailed'])assert.deepEqual(c.lanes[mode].flat().sort(),c.routes.slice().sort());
    for(const [i,p] of c.points.entries()){
      assert.ok(p.every(x=>integer(x/step)));
      if(!i)continue;
      const dx=Math.abs(c.points[i-1][0]-p[0]),dy=Math.abs(c.points[i-1][1]-p[1]);
      assert.ok(dx+dy>0&&Math.min(dx,dy,Math.abs(dx-dy))<1e-7,'A nonzero line on a supported grid axis');
    }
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
