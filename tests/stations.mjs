import assert from 'node:assert/strict';
import {makeNetwork,unzipTables} from '../src/transit/feed.mjs';
import {resolveStations} from '../src/transit/station-geometry.mjs';
import {displayStopName} from '../src/app/display-names.mjs';
import {combineNetworks} from '../src/transit/layers.mjs';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';

const stops=[
  ['S','Puri Beta',-6.2,106.8,1,'',''],
  ['S1','Puri Beta',-6.2,106.79982,0,'S','A'],
  ['S2','Puri Beta',-6.20002,106.8,0,'S','A'],
  ['S3','Puri Beta',-6.2,106.80019,0,'S','A'],
  ['SD','Puri Beta',-6.2,106.8,0,'S','A'],
  ['S4','Puri Beta',-6.20017,106.79984,0,'S','B'],
  ['S5','Puri Beta',-6.20018,106.80017,0,'S','B'],
  ['R','Puri Beta 2',-6.20005,106.80004,0,'',''],
  ['W','Puri Beta',-6.2,106.9,0,'S','A'],
  ['E','Entrance',-6.19998,106.80002,2,'S',''],
  ['X','Puri Beta',-6.20016,106.80006,0,'NO',''],
];
const rows=stops.filter(r=>r[4]===0).map(([id],i)=>['t',id,i].join(','));
const feed=makeNetwork({
  stops:'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code\n'+stops.map(r=>r.join(',')).join('\n'),
  routes:'route_id,route_short_name\nr,R',
  trips:'trip_id,route_id,service_id\nt,r,day',
  stop_times:'trip_id,stop_id,stop_sequence\n'+rows.join('\n')+'\nt,S1,20\nt,S1,21',
  pathways:'pathway_id,from_stop_id,to_stop_id,pathway_mode,is_bidirectional\np,E,S2,1,1',
});
const before=structuredClone(feed),model=resolveStations(feed),station=model.stations.get('S');
assert.deepEqual(station.stopIds,['S1','S2','S3','SD','S4','S5']);
assert.equal(station.kind,'separated-platforms');
assert.equal(station.extents.length,2);
assert.ok(station.extents.every(e=>e.provenance==='gtfs-boarding-coordinate-extent'&&e.length>=14));
assert.ok(!model.byStop.has('R')&&!model.byStop.has('W')&&!model.byStop.has('X'));
assert.ok(model.rejected.some(r=>r.id==='W'&&r.reason==='parent-distance'));
assert.ok(model.rejected.some(r=>r.id==='X'&&r.reason==='invalid-parent'));
assert.deepEqual(feed.patterns[0].stops.slice(-2),['S1','S1']);
assert.equal(feed.patterns[0].tripIds[0],'t');
assert.equal(feed.facilities[0].type,'2');
assert.equal(feed.pathways[0].from,'E');
assert.ok(feed.stops.every(s=>s.transfers.length===0));
assert.deepEqual(feed,before);
assert.deepEqual(['Puri Beta','PURIBETA','puri Beta 1','Puri Beta 2','XPuriBeta'].map(displayStopName),
  ['Pre Beta','Pre Beta','Pre Beta 1','Pre Beta 2','XPuriBeta']);
const combined=combineNetworks([{id:'base',feed},{id:'second',feed}]);
const merged=resolveStations(combined);
assert.equal(merged.stations.size,2);
assert.notEqual(combined.patterns[0].tripIds[0],combined.patterns[1].tripIds[0]);
assert.notEqual(combined.pathways[0].from,combined.pathways[1].from);
assert.notEqual(merged.byStop.get('S1').id,merged.byStop.get('layer:second/S1').id);
const [snapshot]=process.argv.slice(2);
if(snapshot){
  const unzip=createRequire(import.meta.url)('../src/vendor/fflate.js');
  const jakarta=makeNetwork(unzipTables(await readFile(snapshot),unzip));
  const actual=resolveStations(jakarta),senayan=actual.stations.get('H00023P');
  assert.deepEqual([...senayan.stopIds].sort(),['G00693','G00694','G00695','G00696']);
  assert.ok(senayan.groupExtent?.ring?.length===5);
  for(const id of ['B00221P','B00222P','B06928P'])assert.ok(!actual.byStop.has(id));
  console.log('Senayan',JSON.stringify({ids:senayan.stopIds,length:senayan.groupExtent.length,width:senayan.groupExtent.width}));
}
console.log('Station, platform, pathway, numbered stop, false parent, duplicate boarding and source name assertions passed.');
