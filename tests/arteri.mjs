import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {unzipTables,makeNetwork} from '../src/transit/feed.mjs';
import {compileLayout} from './reference/legacy-layout.mjs';
const require=createRequire(import.meta.url),zip=require('../src/vendor/fflate.js');
const files=process.argv.slice(2);
for(const p of files.length?files:['src/assets/demo.zip']){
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
