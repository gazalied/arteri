import assert from 'node:assert/strict';
import {lanePlan,lanePoints} from '../dist/lane-ink.mjs';
import {stationInk,placeLocalNames} from '../dist/stop-presentation.mjs';

const road=(a,b,points,ids)=>({a,b,points,routes:ids,lanes:{detailed:ids.map(id=>[id])}});
const layout={corridors:[
  road(0,1,[[0,0],[1,0]],['a','b','c']),
  road(1,2,[[1,0],[2,0]],['a','c']),
  road(1,3,[[1,0],[1,1]],['b']),
  road(2,4,[[2,0],[3,0]],['a','c','d']),
  road(5,2,[[2,-1],[2,0]],['d']),
],patternPaths:Object.fromEntries(Object.entries({a:[1,2,4],b:[1,3],c:[1,2,4],d:[5,4]}).
  map(([r,arcs])=>[JSON.stringify([r,[]]),arcs]))};
const plan=lanePlan(layout,'detailed');
for(const id of ['a','c']){
  const segments=[0,1,3].map(i=>lanePoints(plan,i,id,layout.corridors[i].points.map(p=>p.map(n=>n*100)),6));
  assert.ok(segments.flat().every(p=>p[1]===segments[0][0][1]),'A through service stays in its lane through both a split and a merge');
}
assert.notEqual(plan.slot(1,'a'),plan.slot(1,'c'),'Distinct service lines do not collapse into one');

const colorMark=(id,name,route,p,ground,axis,arrow,hub=false)=>({
  node:{id,name,ground,pos:ground,routes:[route],parent:hub?name:'',verified:hub,stopIds:['stop-'+id]},
  route,p,axis,arrow,main:hub,hub,rank:10,radius:3,
});
const marks=[
  colorMark(1,'Central','a',[160,151],[0,0],[0,1],[0,1],true),
  colorMark(2,'Central','b',[168,151],[.04,0],[0,1],[0,1],true),
  colorMark(3,'Central','c',[176,151],[.08,0],[0,1],[0,1],true),
  colorMark(4,'Riverside','x',[250,201],[1.12,.85],[1,0],[1,0],true),
  colorMark(5,'Riverside','y',[250,210],[1.12,.91],[1,0],[1,0],true),
  colorMark(6,'Library','shuttle',[315,170],[3,.2],[0,1],[0,-1]),
  colorMark(7,'Library East','shuttle',[330,172],[3.3,.22],[0,1],[0,1]),
  colorMark(8,'Library South','shuttle',[337,184],[3.6,.37],[0,1],[0,1]),
  colorMark(9,'Side street','local',[185,259],[1.02,1.26],[1,0],[1,0]),
];
const styled=stationInk(marks,plan,80,7);
const bar=styled.bars.find(b=>b.caption==='Central');
assert.deepEqual(bar.ids,[1,2,3],'One station bar preserves three separately addressable GTFS platforms');
assert.equal(styled.labels.filter(l=>l.name==='Central').length,1);
assert.ok(styled.bars.some(b=>b.kind==='nearby'&&b.points.length===3&&b.caption.includes('Riverside')),
  'Nearby hubs on separate alignments can use an elbow');
assert.ok(styled.labels.some(l=>l.name==='Library / Library East'));
assert.ok(styled.labels.some(l=>l.name==='Library South'),'A nearby stop going the same way is not paired');
assert.ok(styled.labels.some(l=>l.name==='Side street'),'Another nearby transit service remains independent');
assert.equal(styled.platforms.get(marks[5]).role,'opposite');
assert.equal(styled.platforms.get(marks[6]).role,'opposite');
const occupied=[],collides=b=>occupied.some(a=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3]);
const labels=placeLocalNames(styled.labels,marks,styled.bars,470,340,(s,n)=>s.length*n*.5,b=>occupied.push(b),collides);
assert.ok(labels.some(l=>l.text==='Side street'),'A minor stop can get a full local label');
console.log('Continuous lane slots, independent platforms, opposite-side pairs, nearby elbows, and minor stop labels.');

const {inkScene}=await import('../dist/diagram.mjs');
const services=Array.from({length:14},(_,i)=>'R'+i);
const stack={corridors:[road(0,1,[[0,0],[10,0]],services)],stops:[],
  bounds:[0,-1,10,1],laneDetail:true,completeNetwork:true};
let scene=inkScene(stack,{routes:new Map(services.map(id=>[id,{id,diagramColor:'#216db8'}])),hidden:new Set(),laneMode:'detailed'},
  900,700,{k:36,x:35,y:350,ratio:12},()=>0);
assert.equal(scene.lines.length,services.length);
assert.ok(scene.lines.every(line=>line.width===4.11));
const lanes=scene.lines.map(l=>l.points[0][1]).sort((a,b)=>a-b);
assert.ok(lanes.slice(1).every((y,i)=>Math.abs(y-lanes[i]-4.11-scene.separator)<1e-6),
  'A busy detailed corridor preserves the full separator between every pair of lines');
const edgeRoutes=Array.from({length:28},(_,i)=>'edge-'+i);
const offscreen={...stack,corridors:[road(0,1,[[0,-2],[10,-2]],edgeRoutes)]};
const edgeScene=inkScene(offscreen,{routes:new Map(edgeRoutes.map(id=>[id,{id,diagramColor:'#216db8'}])),
  hidden:new Set(),laneMode:'detailed'},900,700,{k:36,x:35,y:0,ratio:12},()=>0);
assert.ok(edgeScene.lines.some(line=>line.points.some(p=>p[1]>0)),
  'A visible lane survives when the corridor centerline lies beyond the viewport');

const {orderJunctionLanes}=await import('../dist/junction-order.mjs');
const at=(i,end,out)=>({i,end,out,key:2*i+end});
const laneRow=(n,order)=>({n,groups:order.map(r=>[r]),slots:new Map(order.map((r,i)=>[r,i])),
  fixed:new Map(order.map((r,i)=>[r,i-.5]))});
const fixtureLanes=[laneRow([0,1],['a','b']),laneRow([1,2],['b','a']),laneRow([2,3],['b','a'])];
const middleIn=at(1,0,[1,0]),middleOut=at(1,1,[-1,0]),right=at(2,0,[1,0]);
const junctions=new Map([[1,[at(0,1,[-1,0]),middleIn]],[2,[middleOut,right]]]);
const runs=new Map([[3,right],[4,middleOut]]);
const moves=new Map(['1:2','3:4'].map(key=>[key,new Set(['a','b'])]));
assert.deepEqual(orderJunctionLanes(fixtureLanes,junctions,runs,moves),{before:1,after:0});
assert.equal(fixtureLanes[1].fixed.get('a'),fixtureLanes[2].fixed.get('a'),'The continuing pair keeps its order across the run');
const name={id:1,name:'Small stop',p:[130,95],axis:[1,0],rank:1};
const clear=placeLocalNames([name],[],[],280,220,(s,n)=>s.length*n*.5,()=>{},()=>false,
  box=>box[1]<102&&box[3]>88);
assert.equal(clear.length,1);
assert.ok(clear[0].box[3]<=88||clear[0].box[1]>=102,'Name moves clear of the route ink');

const {spaceJunctionApproaches}=await import('../dist/junction-geometry.mjs');
const fixtureRoad=(a,b,points)=>({a,b,points,routes:['r']});
const mouths=[fixtureRoad(0,1,[[0,0],[4,0],[6,2]]),
  fixtureRoad(0,2,[[0,0],[5,0]]),fixtureRoad(0,3,[[0,0],[0,-3]])];
assert.equal(spaceJunctionApproaches(mouths,{},1),1);
assert.deepEqual([mouths[0].points[0],mouths[0].points.at(-1)],[[0,0],[6,2]]);
assert.ok(mouths[0].points[1][1]>0,'Open an independent exit');
const obstacle=[fixtureRoad(0,1,[[0,0],[4,0],[6,2]]),
  fixtureRoad(0,2,[[0,0],[5,0]]),fixtureRoad(0,3,[[0,0],[0,-3]]),fixtureRoad(4,5,[[-1,1],[2,1]])];
assert.equal(spaceJunctionApproaches(obstacle,{},1),0,'Do not introduce a crossing at an unrelated road');

const fork=[fixtureRoad(0,1,[[0,0],[1,0]]),fixtureRoad(0,2,[[0,0],[-12,0]]),fixtureRoad(0,3,[[0,0],[0,7]])];
const certified={'["r",0]':[-1,2]};
const protectedFork=structuredClone(fork);
spaceJunctionApproaches(fork,certified,1);
assert.ok(fork[0].points[0][0]<0,'A tight fork gets more room on its fixed through axis');
assert.deepEqual(fork.map(edge=>edge.points.at(-1)),[[1,0],[-12,0],[0,7]]);
spaceJunctionApproaches(protectedFork,certified,1,[{stations:[{node:0}]}]);
assert.deepEqual(protectedFork.map(edge=>edge.points[0]),[[0,0],[0,0],[0,0]],'A boarding junction remains anchored');

const {bundleJunctionApproaches}=await import('../dist/junction-bundles.mjs');
const spanRoad=(a,b,points,id)=>({a,b,points,raw:points.map(p=>p.map(x=>x*18)),
  routes:[id],meters:40,estimate:false});
const approaches=[
  spanRoad(0,1,[[0,0],[1,0]],'a'),spanRoad(1,2,[[1,0],[2,0]],'a'),
  spanRoad(0,3,[[0,0],[1,1]],'b'),spanRoad(3,2,[[1,1],[2,0]],'b'),
  spanRoad(0,4,[[0,0],[-1,0]],'a'),spanRoad(2,5,[[2,0],[3,0]],'a')
];
const approachPaths={north:[5,-5,1,2,6],south:[-6,-4,-3]};
const bundled=bundleJunctionApproaches(approaches,[],approachPaths,(a,b)=>a.localeCompare(b));
assert.equal(bundled.count,1);
assert.deepEqual(bundled.roads.at(-1).routes,['a','b']);
assert.deepEqual(bundled.paths,{north:[1,-1,3,2],south:[-2,-3]},'Both directions use the shared approach');
const called=bundleJunctionApproaches(approaches,[{stations:[{node:1}]}],approachPaths,()=>0);
assert.equal(called.count,0,'A stop on an intermediate leg protects that alignment');

const {serviceDrawing}=await import('../dist/corridor-slots.mjs');
const walked={corridors:[road(0,1,[[0,0],[1,0]],['a']),road(0,1,[[0,0],[0,1],[1,1],[1,0]],['a'])],
  stops:[{stations:[{node:1,routes:['a']}]}],patternPaths:{'["a",0]':[1]}};
assert.deepEqual(serviceDrawing(walked).corridors.map(c=>c.routes),[['a'],[]]);
assert.deepEqual(serviceDrawing({...walked,patternPaths:{...walked.patternPaths,'["a",1]':[]}}).corridors.map(c=>c.routes),[['a'],['a']]);
const incompleteWalk={...walked,stops:[{stations:[{node:3,routes:['a']}]}]};
assert.deepEqual(serviceDrawing(incompleteWalk).corridors.map(c=>c.routes),[['a'],['a']]);
const disconnected={...walked,corridors:[...walked.corridors,road(2,3,[[2,0],[3,0]],['a'])],
  patternPaths:{'["a",0]':[1,3]}};
assert.deepEqual(serviceDrawing(disconnected).corridors.map(c=>c.routes),[['a'],['a'],['a']],
  'A disconnected walk keeps fallback ink for its route');

const paired=[
  road(0,1,[[0,-10],[0,0]],['r','a']),
  road(1,2,[[0,0],[0,10]],['r']),
  road(2,3,[[0,10],[0,20]],['r','b']),
  road(1,4,[[0,0],[8,0],[8,8]],['a']),
  road(2,4,[[0,10],[4,6],[6,6],[8,8]],['b']),
  road(4,5,[[8,8],[14,14]],['a','b'])
];
const pairedPaths={'["r",0]':[1,2,3],'["a",0]':[1,4,6],'["b",0]':[-3,5,6]};
const fixedStops=[1,2,4].map(node=>({stations:[{node}]}));
assert.ok(spaceJunctionApproaches(paired,pairedPaths,1,fixedStops)>=2);
assert.deepEqual(paired.slice(0,3).map(edge=>edge.points),[[[0,-10],[0,0]],[[0,0],[0,10]],[[0,10],[0,20]]]);
assert.ok(paired[3].points.length+paired[4].points.length<7,'The two legs lose their unnecessary bends as one decision');
assert.deepEqual(paired.slice(3,5).map(edge=>edge.points.at(-1)),[[8,8],[8,8]]);
