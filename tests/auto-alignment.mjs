import assert from 'node:assert/strict';
import {jobsFor,matchJob,composePatches,indexGraph,selectGraph,metres} from '../dist/auto-alignment.mjs';
import {packKeys,decodeGraph,makeGraphProvider} from '../dist/osm-graph.mjs';
import {reviewedPatches,mergeDisplayPatches} from '../dist/road-alignment.mjs';
import {shapeIdentity} from '../dist/road-alignment.mjs';
import {createHash} from 'node:crypto';
const p=(n,y=0)=>[2.34+n/75000,48.86+y/111320];
const line=[0,25,50,75,100,125].map(n=>p(n,4));
const route=(id,type)=>({id,type,code:id});
const feed={routes:[route('A',3),route('T',2),route('F',4)],stops:[{id:'a',xy:p(0,5)},{id:'b',xy:p(125,5)}],
 patterns:['A','T','F'].map(id=>({route:id,shapeKeys:[id],stops:['a','b']})),
 geometry:['A','T','F'].map(id=>({source:true,key:id,route:id,coords:line}))};
const make=(id,points,tags,nodes=points.map((_,i)=>id*100+i))=>({type:'way',id,nodes,tags,geometry:points.map(([lon,lat])=>({lon,lat}))});
const road=make(1,[0,50,125].map(n=>p(n)),{highway:'residential'});
const rail=make(2,[0,50,125].map(n=>p(n,8)),{railway:'rail'});
const foot=make(3,[0,50,125].map(n=>p(n,4)),{highway:'footway'});
const graph={elements:[road,rail,foot]},idx=indexGraph(graph);
const provider=async (coords,mode)=>selectGraph(idx,coords,mode);
const jobs=jobsFor(feed);assert.equal(jobs.length,2);assert.deepEqual(jobs.map(j=>j.profile.mode),['bus','rail']);
const raw=JSON.stringify(feed);
for(const j of jobs){
 const r=await matchJob(j,provider);assert.equal(r.patches.length,1);assert.ok(r.acceptedM>100);
 const coords=composePatches(j.coords,r.patches);
 assert.ok(coords.every(q=>Math.abs(q[1]-p(0,j.profile.mode==='bus'?0:8)[1])<1e-6));
}
assert.equal(JSON.stringify(feed),raw);
const none=await matchJob(jobs[0],async()=>({elements:[foot]}));assert.equal(none.patches.length,0);
const noFallback=jobsFor({...feed,geometry:[{...feed.geometry[0],source:false}]});assert.equal(noFallback.length,0);
const disjoint=composePatches(line,[{start:0,end:3,coordinates:[p(0),p(25),p(50)]},{start:3,end:6,coordinates:[p(75),p(100),p(125)]}]);assert.ok(disjoint.every(q=>q[1]===p(0)[1]));
const reviewed={routeCode:'A',pointCount:line.length,shapeDigest:createHash('sha256').update(shapeIdentity(line)).digest('hex'),start:0,end:3,coordinates:[p(0),p(25),p(50)]};
const review2={...reviewed,start:3,end:6,coordinates:[p(75),p(100),p(125)]};
assert.equal((await reviewedPatches(feed.geometry[0],'A',[reviewed,review2],3)).length,2);
assert.equal((await reviewedPatches({...feed.geometry[0],coords:line.map(q=>[q[0]+.001,q[1]])},'A',[reviewed],3)).length,0);
assert.ok(mergeDisplayPatches(line,[reviewed],[{...review2}]).every(q=>q[1]===p(0)[1]));
assert.ok(packKeys(line).length);
const data={tags:[road.tags],edges:[[1,1,2,...p(0).map(n=>Math.round(n*1e7)),...p(125).map(n=>Math.round(n*1e7)),0]]};
const packed=decodeGraph(data);assert.equal(packed.elements[0].nodes[1],2);
let reads=0;const packs=[{tiles:packKeys(line),base:'fake',version:'1'}];
const regional=makeGraphProvider(packs,async()=>{reads++;return packed;});
const r=await matchJob(jobs[0],regional);assert.ok(r.patches.length);const initial=reads;await matchJob(jobs[0],regional);assert.equal(reads,initial);
console.log('Universal matching: bus, rail, no ferry/footway/fallback; unchanged GTFS, disjoint corrections, pack decoding and cache.');

// Tiny synthetic OSM PBF (dense nodes and a real shared node reference).
const {readRegionalPBF}=await import('../dist/osm-pbf.mjs');
const pbf=await readRegionalPBF(new Blob([Buffer.from('AAAADQoJT1NNSGVhZGVyGDsQLxo3eJxT4vMvzg1OzkjNTdQNM9AzU+JySc0rTvXLT0ktbmIUyMlMyi/OzSzN1TfSMzLWMwQAX2cOkwAAAAsKB09TTURhdGEYRRBDGkF4nONi4WLgYhCyFrLkYjnByMSkJcnFzMDAIAQipECEEojQYmZiYHBibzj++yKQ68XRsHOFWENtQ20QSBIA7xoKYwAAAAsKB09TTURhdGEYURBIGk14nONS42LgYs/ITM8oT6zkYsvPSwXR3EWpxZkpqXklmYk5XEx5+VwMQnJSMhxaQkyMTFJMzCxKXBwMAgwSDAoMGqxOLCcYmZgAcRcOCg==','base64')]),jobs);
assert.equal(pbf.elements.length,2);assert.equal(pbf.elements[0].nodes[1],pbf.elements[1].nodes[0]);
assert.equal(pbf.elements[0].tags.highway,'residential');
assert.ok((await matchJob(jobs[0],makeGraphProvider([],async()=>null,pbf))).patches.length);
