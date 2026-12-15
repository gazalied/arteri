import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {solveBundleGraph,envelope,orderByBranches,validateBundleScene} from '../src/cartography/bundle-layout.mjs';
import {ribbonTurn} from '../src/cartography/lane-ink.mjs';
import {inkScene} from '../src/maps/diagram.mjs';
import {makeNetwork,unzipTables} from '../src/transit/feed.mjs';
import {compileAtlas} from '../src/cartography/atlas.mjs';

const road=(a,b,points,routes)=>({a,b,points,routes});
const lanes=(...ids)=>({compact:[ids],detailed:ids.map(id=>[id])});
const base=Array.from({length:12},(_,i)=>'r'+i);
const nearby=[road(0,1,[[0,0],[0,6]],base),road(2,3,[[.6,0],[.6,6]],['other'])];
assert.ok(envelope(12)>envelope(1)+1);
const solved=await solveBundleGraph(nearby,[],[lanes(...base),lanes('other')]);
assert.ok(solved.clearance.before>0&&solved.clearance.after<solved.clearance.before*.75);
assert.deepEqual(solved.points,(await solveBundleGraph(nearby,[],[lanes(...base),lanes('other')])).points);
assert.ok(solved.points[0][0][0]<solved.points[1][0][0]);
const sameCoordinate=[road(0,1,[[0,0],[0,0]],['one']),road(1,2,[[0,0],[1,0]],['one'])];
const ports=await solveBundleGraph(sameCoordinate,[],[lanes('one'),lanes('one')]);
assert.equal(ports.clearance.seeded,1);
assert.notDeepEqual(ports.nodes.get(0),ports.nodes.get(1));

for(const end of [[100,100],[200,100],[0,100]]){
  const inner=ribbonTurn([0,0],[100,0],end,5,5,10),outer=ribbonTurn([0,0],[100,0],end,-5,5,10);
  assert.ok(inner?.length>2);
  assert.equal(inner.length,outer.length);
  for(const [i,p] of inner.entries())assert.ok(Math.abs(Math.hypot(p[0]-outer[i][0],p[1]-outer[i][1])-10)<1e-9);
}
assert.equal(ribbonTurn([0,0],[2,0],[2,2],10,5,10),null);

const junction=[
  road(0,1,[[0,0],[0,2]],['b','a']),
  road(1,2,[[0,2],[0,4]],['b','a']),
  road(2,3,[[0,4],[2,4]],['a']),
  road(2,4,[[0,4],[-2,4]],['b']),
];
const orders=[lanes('b','a'),lanes('b','a'),lanes('a'),lanes('b')];
const patterns=[{route:'a',key:'a'},{route:'b',key:'b'}];
const result=orderByBranches(junction,orders,{a:[1,2,3],b:[1,2,4]},patterns);
assert.deepEqual(result.ordered[0].detailed,[['a'],['b']]);
assert.ok(result.unsatisfied<result.originalConflicts);
const ambiguous=orderByBranches(junction,orders,{a:[1,2,3],b:[1,2,4],a2:[1,2,4]},[...patterns,{route:'a',key:'a2'}]);
assert.deepEqual(ambiguous.ordered[0].detailed,orders[0].detailed);

const all=['a','b','c','d','e'],called=['a','c','e'];
const crossing=road(0,1,[[0,0],[10,0]],all);
crossing.lanes=lanes(...all);
const stop={id:0,name:'Board here',pos:[0,0],ground:[0,0],stopIds:['real-id'],routes:called,attached:true,
  stations:[{node:0,pos:[0,0],routes:called}]};
const fixture={engine:'arteri-default',laneDetail:true,completeNetwork:true,corridors:[crossing],bounds:[0,-1,10,1],stops:[stop],patternPaths:{}};
validateBundleScene(fixture);
const ink=inkScene(fixture,{routes:new Map(all.map(id=>[id,{code:id,diagramColor:'#032248'}])),hidden:new Set(),
  labels:true,focus:null,stop:null,laneMode:'detailed'},800,460,{k:44,x:70,y:180,ratio:12},s=>s.length*7);
assert.deepEqual([...new Set(ink.stops.map(s=>s.route))].sort(),called);
assert.equal(ink.bars.length,0);
assert.throws(()=>validateBundleScene({...fixture,corridors:[crossing,road(0,2,[[.5,0],[.5,3]],all)]}),/Disconnected/);

const unzip=createRequire(import.meta.url)('../src/vendor/fflate.js');
const feed=makeNetwork(unzipTables(await readFile('src/assets/demo.zip'),unzip),'demo.zip');
const routes=feed.routes.map(r=>r.id);
const layout=await compileAtlas(feed,routes);
assert.equal(layout.stats.stops,feed.stops.length);
assert.equal(layout.stats.routes,feed.routes.length);
assert.deepEqual(new Set(layout.stops.flatMap(s=>s.stopIds)),new Set(feed.stops.map(s=>s.id)));
for(const p of feed.patterns){
  const path=layout.patternPaths[p.key];
  assert.ok(path.length>0,p.key);
  let last;
  for(const arc of path){
    const r=layout.corridors[Math.abs(arc)-1];
    assert.ok(r.routes.includes(p.route));
    if(last!==undefined)assert.equal(last,arc>0?r.a:r.b);
    last=arc>0?r.b:r.a;
  }
}
console.log('PASS bundle clearance, deterministic placement, coordinated 45°/90° turns, downstream ordering, variant ambiguity, exact stop marks and continuous synthetic feed.');
