import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {unzipTables,makeNetwork} from '../dist/feed.mjs';
import {stationIndex,patternGroups,mobileDirections,serviceAt} from '../dist/mobile-network.mjs';
import {compileLayout} from './reference/legacy-layout.mjs';
const require=createRequire(import.meta.url),zip=require('../dist/loom/vendor/fflate.js');
const files=process.argv.slice(2);
for(const p of files.length?files:['dist/demo.zip']){
  const buf=await readFile(p),t=performance.now();
  const feed=makeNetwork(unzipTables(buf,zip),p.split('/').pop()),importMs=performance.now()-t;
  assert.ok(feed.patterns.length>0);assert.ok(feed.geometry.length>0);
  const routes=feed.routes.map(r=>r.id);
  const sets=[routes];
  const blok='1 1W T31 P11 S61 SH2 JAK.31 JAK.102 7Q B13 8D 8E 1C 1E 1M 7B 6W 6U 6N 6M 1P 1Q 1K'.split(' ');
  if(blok.every(r=>routes.includes(r)))sets.push(blok);
  for(const ids of sets){
    const t=performance.now(),l=await compileLayout(feed,ids),layoutMs=performance.now()-t;
    const nodeFor=new Map(l.stops.flatMap(n=>n.stopIds.map(id=>[id,n.id])));
    const edges=new Map();
    for(const c of l.corridors){
      assert.ok(c.points.length>=2);
      for(let i=1;i<c.points.length;i++){const a=c.points[i-1],b=c.points[i];assert.ok(a[0]===b[0]||a[1]===b[1]||Math.abs(a[0]-b[0])===Math.abs(a[1]-b[1]));}
      for(let i=1;i<c.stopIds.length;i++){
        const a=c.stopIds[i-1],b=c.stopIds[i],k=a<b?[a,b].join(':'):[b,a].join(':');
        assert.ok(!edges.has(k),'Edge plotted twice');edges.set(k,c.routes);
      }
    }
    for(const pat of feed.patterns.filter(p=>ids.includes(p.route)))for(let i=1;i<pat.stops.length;i++){
      const a=nodeFor.get(pat.stops[i-1]),b=nodeFor.get(pat.stops[i]),k=a<b?[a,b].join(':'):[b,a].join(':');
      assert.ok(a===b||edges.get(k)?.includes(pat.route),'A GTFS route connection is missing');
    }
    assert.ok(l.stops.every(n=>n.pos.every(Number.isFinite)),'Invalid stop location');
    if(ids.length<9)assert.deepEqual(await compileLayout(feed,ids),l,'Layout must be deterministic');
    console.log(JSON.stringify({file:p.split('/').pop(),importMs:+importMs.toFixed(1),layoutMs:+layoutMs.toFixed(1),...l.stats,hasFallback:feed.hasFallback}));
  }
}

// Mobile station presentation does not invent groups from similar names or nearby coordinates.
{
  const f={groups:[{id:'P',name:'Exchange',xy:[10,10],stationTransfers:['Q']},{id:'Q',name:'Link',xy:[12,10]}],
    stops:[{id:'a',parent:'P',name:'Exchange',xy:[1,1],routes:['1']},{id:'b',parent:'P',name:'Exchange',xy:[1.1,1],routes:['2']},
      {id:'c',name:'Exchange',xy:[1.101,1],routes:['3']},{id:'d',parent:'Q',name:'Link',xy:[1.102,1],routes:['4']}]};
  const {byStop}=stationIndex(f);assert.equal(byStop.get('a'),byStop.get('b'));assert.notEqual(byStop.get('a'),byStop.get('c'));
  assert.deepEqual([...byStop.get('a').routes],['1','2']);assert.deepEqual(byStop.get('a').stationTransfers,['Q']);
  assert.ok(f.stops.some(s=>s.parent==='P'&&s.xy===byStop.get('a').xy));
  const patterns=[{stops:['a','c','d'],access:['00','00','10'],directions:['0']},
    {stops:['d','a','c'],access:['00','10','00'],directions:['1']},
    {stops:['a','c','b'],directions:['0']},{stops:['a','d','c','a'],directions:['0']}];
  assert.equal(patternGroups(patterns,x=>x,x=>byStop.get(x)?.id||x).length,3);
  assert.deepEqual(serviceAt(patterns.slice(0,2),['a']).map(x=>x.board),[true,false]);
  assert.deepEqual(serviceAt(patterns.slice(0,1),['d']).map(x=>x.board),[false]);
}

{
  const outward={directions:['0'],stops:['Cililitan','Cawang','Grogol']};
  const loop={directions:['0'],stops:['Cililitan','Kota Bambu','Cililitan']};
  const returnTrip={directions:['1'],stops:['Grogol','Cawang','Cililitan']};
  const groups=mobileDirections([loop,returnTrip,outward],x=>x);
  assert.deepEqual(groups.map(g=>g.title),['Ke Grogol','Ke Cililitan']);
  assert.deepEqual(groups[0].patterns,[loop,outward]);
  assert.deepEqual(groups[1].patterns,[returnTrip]);
}

// Street alignment is display-only, verified against the complete source line.
{
  const {createHash}=await import('node:crypto');
  const {shapeIdentity,alignedDisplayLine}=await import('../dist/road-alignment.mjs');
  const raw=[[106.1,-6.3],[106.1001,-6.3],[106.1002,-6.3],[106.1003,-6.3]];
  const coords=[[106.1001,-6.30001],[106.10015,-6.3],[106.1002,-6.30001]];
  const rule={routeCode:'X',pointCount:raw.length,shapeDigest:createHash('sha256').update(shapeIdentity(raw)).digest('hex'),
    start:1,end:3,coordinates:coords};
  const feedGeometry={source:true,coords:structuredClone(raw)};
  assert.deepEqual(await alignedDisplayLine(feedGeometry,'X',[rule]),[raw[0],...coords,raw[3]]);
  assert.deepEqual(feedGeometry.coords,raw);
  assert.equal(await alignedDisplayLine(feedGeometry,'Y',[rule]),null);
  assert.equal(await alignedDisplayLine({...feedGeometry,source:false},'X',[rule]),null);
  const changed=structuredClone(feedGeometry);changed.coords[0][0]+=.000001;
  assert.equal(await alignedDisplayLine(changed,'X',[rule]),null);
  assert.equal(await alignedDisplayLine(feedGeometry,'X',[{...rule,coordinates:[[0,0],[1,1]]}]),null);
}

await import('./mobile-focus.mjs');
{
  const {transitMode}=await import('../dist/transit-mode.mjs');
  for(const value of [3,11,'200','700',800])assert.equal(transitMode(value).mode,'bus');
  for(const value of [0,1,2,5,12,'101',400,401,405,900])assert.equal(transitMode(value).mode,'rail');
  for(const value of [4,6,7,null,'',9999,'JAK.46'])assert.equal(transitMode(value).mode,null);
  assert.deepEqual(transitMode(12).railTypes,['monorail']);
}

await import('./osm-alignment.mjs');

await import('./auto-alignment.mjs');
