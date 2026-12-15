import assert from 'node:assert/strict';
import {inkScene} from '../src/maps/diagram.mjs';
import {lateralOrder,occupiedInterval,refineEnvelopes} from '../tools/envelope-refinement.mjs';
import {finalInkAudit} from '../tools/final-ink-audit.mjs';

assert.deepEqual(occupiedInterval([-4,2],[{width:6,casing:true},{width:8,casing:false}],9.5,1.65),[-41.825,23]);
const crossed=lateralOrder([[0,0],[50,0]],[
  {points:[[0,5],[50,-5]]},{points:[[0,-5],[50,5]]}],[-1,1],9.5);
assert.ok(crossed[0].inverted);
assert.ok(!crossed.at(-1).inverted);

const k=53.333333333333336,camera={k,ratio:20,x:60,y:105},w=500,h=340;
const road=(a,b,points,routes)=>({a,b,points,routes,
  lanes:{detailed:routes.map(r=>[r]),compact:[routes]}});
const layout={engine:'arteri-default',laneDetail:true,completeNetwork:true,stops:[],
  bounds:[0,0,8,4],patternPaths:{one:[1],two:[1],other:[2]},patternRoutes:{one:'A',two:'B',other:'C'},
  corridors:[road(0,1,[[.7,.5],[3.3,.53]],['A','B']),road(2,3,[[.7,.75],[3.3,.28]],['C'])],
  laneSlots:{detailed:[[-.5,.5],[0]],compact:[[0,0],[0]]}};
const options={routes:new Map(['A','B','C'].map(id=>[id,{id,diagramColor:'#000000'}])),hidden:new Set(),
  labels:false,focus:null,stop:null,laneMode:'detailed',junctionAudit:'independent'};
const scene=inkScene(layout,options,w,h,camera,s=>s.length*6);
const before=finalInkAudit(scene,w,h);
assert.equal(before.offsetCrossings,2);
const result=refineEnvelopes(layout,scene,camera,w,h,[0,0,w,h]);
const after=inkScene(result.layout,options,w,h,camera,s=>s.length*6);
assert.ok(result.diagnostic.trials>0);
assert.ok(finalInkAudit(after,w,h).offsetCrossings<before.offsetCrossings);
assert.deepEqual(result.layout.laneSlots,layout.laneSlots);
assert.deepEqual(result.layout.patternPaths,layout.patternPaths);
assert.equal(layout.corridors[0].points[0][1],.5);
const again=refineEnvelopes(layout,scene,camera,w,h,[0,0,w,h]);
assert.deepEqual(result.layout.corridors,again.layout.corridors);
console.log('PASS asymmetric occupied interval, sampled inversion, deterministic bounded crossing refinement, frozen lane slots and walks.');
