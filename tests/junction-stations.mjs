import assert from 'node:assert/strict';
import {coordinateConnectors,segmentContact} from '../src/cartography/junction-connectors.mjs';
import {stationSymbol,stationSymbolHit,stationSymbolSvg} from '../src/cartography/station-symbols.mjs';
import {accessLabel,servicesAtStops,stationServices} from '../src/transit/station-services.mjs';
import {stopService} from '../src/transit/pattern-paths.mjs';

const style={width:4,casing:true},options={width:120,height:120,gap:6,separator:1};
const turn={route:'A',from:[40,45],to:[66,65],inward:[22,45],outward:[66,91],style};
const trunk={route:'C',from:[20,80],to:[60,80],inward:[0,80],outward:[80,80],style};
const nearby={width:4,casing:true,points:[[39,45],[48,50]],routes:['B'],alpha:1};
const [before]=coordinateConnectors([turn,trunk],[nearby],{...options,independent:true});
const [after,through]=coordinateConnectors([turn,trunk],[nearby],options);
assert.notDeepEqual(after.points,before.points);
assert.deepEqual([after.points[0],after.points.at(-1)],[turn.from,turn.to]);
assert.deepEqual(through.points,through.original);
assert.deepEqual(after.points,coordinateConnectors([turn,trunk],[nearby],options)[0].points);
assert.ok(after.points.every(p=>p.every(Number.isFinite)));
for(let i=1;i<after.points.length;i++)for(let j=i+2;j<after.points.length;j++)
  assert.equal(segmentContact(after.points[i-1],after.points[i],after.points[j-1],after.points[j])?.crossing,null);

const patterns=[
  {key:'east',route:'A',stops:['P1','P2'],access:['00','11']},
  {key:'west',route:'A',stops:['P2'],access:['10']},
  {key:'express',route:'B',stops:['P1','P2'],access:['11','11']},
  {key:'local',route:'C',stops:['P1','P1'],access:['21','31']},
  {key:'other-feed',route:'layer:other/A',stops:['P2'],access:['01']},
  {key:'terminal',route:'D',stops:['P3'],access:['00']},
];
const feed={patterns},index=servicesAtStops(feed);
const station={id:'S',name:'Puri Beta 2',stopIds:['P1','P2']},services=stationServices(index,station.stopIds);
const routes=new Map(services.map(({id},rank)=>[id,{id,rank,code:id,diagramColor:'#cf4545'}]));
assert.equal(servicesAtStops(feed),index);
assert.deepEqual(services.map(s=>s.id),['A','C','layer:other/A']);
assert.equal(accessLabel(stationServices(index,['P2']).find(s=>s.id==='A')),'Alighting only');
assert.match(accessLabel(services.find(s=>s.id==='C')),/Boarding by request/);
assert.deepEqual(stopService(patterns,['P1']).patternKeys,['east','local']);
const opt={hidden:new Set(),at:[80,65],dark:false,selected:true,maxDots:2,pattern:'west',focus:'A'};
const symbol=stationSymbol(station,services,routes,opt);
assert.equal(symbol.name,'Pre Beta 2');
assert.equal(symbol.overflow,1);
assert.deepEqual(symbol.dots.map(d=>d.id),['A','C']);
assert.equal(symbol.dots[0].alpha,1);
assert.equal(symbol.dots[1].alpha,.32);
assert.equal(stationSymbolHit(symbol,80,65).id,'S');
assert.equal(stationSymbolHit(symbol,80+symbol.dots[0].x,65,true).id,'A');
assert.equal(stationSymbolHit(symbol,0,0),null);
assert.match(stationSymbolSvg(symbol,String),/data-station="S"/);
assert.match(stationSymbolSvg(symbol,String),/\+1<\/text>/);
assert.equal(stationSymbol(station,services,routes,{...opt,hidden:new Set(['A','C','layer:other/A'])}),null);
assert.equal(stationSymbol(station,services,routes,{...opt,at:[80,65],dark:true}).style.fill,'#e9eff6');
console.log('PASS fixed ports, stable through path, deterministic connector clearance, route-scoped station dots, access, selection, overflow and SVG.');
