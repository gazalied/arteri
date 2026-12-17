import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {normalizeDesign,designKey,defaultDesign,designs,movementDimensions} from '../src/cartography/design-style.mjs';
import {optimizeSchematic} from '../src/cartography/schematic-search.mjs';
import {composeGeography} from '../src/cartography/geographic-composition.mjs';
import {connectedBoardingLanes} from '../src/cartography/boarding-composition.mjs';
import {occupiedInk} from '../src/cartography/junction-connectors.mjs';
import {unzipTables,makeNetwork} from '../src/transit/feed.mjs';
import {compileAtlas} from '../src/cartography/atlas.mjs';
import {inkScene} from '../src/maps/diagram.mjs';
import {GeographicView} from '../src/maps/geographic.mjs';
import {diagramPoint} from '../src/maps/viewport.mjs';

const design=normalizeDesign({schemaVersion:1,name:'Example',background:{color:'#ffffff'},routes:{colors:{S1:'#008844'}}});
assert.equal(designKey(design),designKey(defaultDesign),'paint changes keep geometry');
assert.notEqual(designKey(designs.network),designKey(defaultDesign),'layout changes invalidate geometry');
assert.throws(()=>normalizeDesign({schemaVersion:1,name:'bad',routes:{width:25}}),/routes.width/);
assert.throws(()=>normalizeDesign({schemaVersion:1,name:'bad',routes:{casing:.060,gap:.03}}),/Casing/);
assert.ok(movementDimensions(designs.contrast).pitch>movementDimensions(defaultDesign).pitch);
const zigzag=[[0,0],[1,0],[2,1],[3,1],[4,0],[5,0],[6,1],[7,1],[8,0]];
const config={angularSystem:'octilinear',bendPenalty:2.2,tolerance:1.2};
const simplified=optimizeSchematic(zigzag,config);
assert.deepEqual(simplified,[[0,0],[8,0]]);
assert.deepEqual(optimizeSchematic([[0,0],[4,0],[4,4],[0,4],[0,0]],config),[[0,0],[4,0],[4,4],[0,4],[0,0]]);

const station={id:1,name:'Central',stopIds:['platform']};
const makeMark=(route,x)=>({route,p:[x,10],node:station});
const fixtureLine=(route,x)=>({routes:[route],points:[[x,0],[x,20]],width:4,alpha:1});
const lanes=[fixtureLine('A',0),fixtureLine('B',8),fixtureLine('C',16)];
const occupancy=occupiedInk(lanes,1,50,50);
assert.equal(connectedBoardingLanes([makeMark('A',0),makeMark('C',16)],8,occupancy).length,0,'passing B cannot be part of a station');
assert.equal(connectedBoardingLanes([makeMark('A',0),makeMark('B',8)],8,occupancy).length,1);
const crossed=occupiedInk([...lanes,fixtureLine('X',4)],1,50,50);
assert.equal(connectedBoardingLanes([makeMark('A',0),makeMark('B',8)],8,crossed).length,0);

const track=Array.from({length:12},(_,i)=>[10+i*.00022,2]);
const parallel=track.map(([x,y])=>[x,y+.000025]);
const separate=track.map(([x,y])=>[x,y+.00027]);
const shortCross=Array.from({length:12},(_,i)=>[10.001,1.999+i*.00022]);
const feed={routes:['A','B','C','D'].map(id=>({id,type:'3'})),geometry:[track,parallel,separate,shortCross].map((coords,i)=>
  ({coords,route:'ABCD'[i],key:'feed:'+i,source:true}))};
const original=structuredClone(feed);
const resolved=composeGeography(feed,10);
assert.deepEqual(feed,original,'geographic offsets cannot change canonical source data');
assert.ok(resolved[0].displaced&&resolved[1].displaced,'confirmed parallel bank is rendered as separate tracks');
assert.equal(resolved[2],feed.geometry[2],'geometrically distinct parallel road is untouched');
assert.equal(resolved[3],feed.geometry[3],'crossing alone cannot establish a shared corridor');
assert.deepEqual(resolved[0].coords[0],track[0]);
for(const [i,geometry] of resolved.entries())for(const [k,xy] of geometry.coords.entries())
  assert.ok(Math.hypot(...diagramPoint(xy,{origin:feed.geometry[i].coords[k],offset:[0,0],unit:1}))<=10.01);

const workers=[],oldWorker=globalThis.Worker;
try{
  globalThis.Worker=class {
    constructor(){workers.push(this);}
    postMessage(){}
    terminate(){this.stopped=true;}
  };
  const geo=new GeographicView(null,{});
  geo.feed=feed;geo.features=()=>{};
  assert.equal(geo.geographicPaths(defaultDesign),feed.geometry,'source map draws before composition');
  const shapeStyle=normalizeDesign({schemaVersion:1,name:'Different geometry',geographic:{displacement:12}});
  assert.equal(geo.geographicPaths(shapeStyle),feed.geometry);
  assert.ok(workers[0].stopped,'a superseded display job is cancelled');
  workers[0].onmessage({data:[[0,resolved[0].coords]]});
  assert.equal(geo.geographicPaths(shapeStyle),feed.geometry,'stale offsets cannot reach the map');
  workers[1].onmessage({data:[[0,resolved[0].coords]]});
  assert.deepEqual(geo.geographicPaths(shapeStyle)[0],resolved[0]);
}finally{
  if(oldWorker)globalThis.Worker=oldWorker;
  else delete globalThis.Worker;
}

const unzip=createRequire(import.meta.url)('../src/vendor/fflate.js');
const demo=makeNetwork(unzipTables(await readFile(new URL('../src/assets/demo.zip',import.meta.url)),unzip),'demo');
const selected=demo.routes.map(r=>r.id),snap=structuredClone(demo);
const before=await compileAtlas(demo,selected,undefined,undefined,null,{reform:'channels'});
for(const style of Object.values(designs)){
  const layout=await compileAtlas(demo,selected,undefined,undefined,null,{reform:'reform-v',design:style});
  assert.deepEqual(layout.patternPaths,before.patternPaths,'styling keeps directed source walks');
  assert.deepEqual(layout.stops.map(s=>s.stopIds),before.stops.map(s=>s.stopIds));
  assert.deepEqual(layout.styleConfig,style);
  assert.equal(layout.stats.routes,selected.length);
  const [x,y]=layout.bounds;
  const camera={x:160-x*32,y:165-y*32,k:32,ratio:9};
  const options={routes:new Map(demo.routes.map(r=>[r.id,r])),hidden:new Set(),labels:true,laneMode:'detailed'};
  const ink=inkScene(layout,options,800,660,camera,t=>t.length*6);
  assert.equal(ink.T.paper,style.background.color);
  assert.ok(ink.lines.length);
  assert.ok(ink.lines.every(l=>l.points.every(p=>p.every(Number.isFinite))));
}
assert.deepEqual(demo,snap);
console.log('Reform V style, bend search, station membership, geographic separation and three runtime scene variants passed.');
