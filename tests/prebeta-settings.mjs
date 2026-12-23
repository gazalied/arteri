import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {GeographicView} from '../dist/geographic.mjs';
const src=fs.readFileSync('dist/arteri.mjs','utf8'),field=fs.readFileSync('dist/field.mjs','utf8'),html=fs.readFileSync('dist/index.html','utf8'),css=fs.readFileSync('dist/mobile-prebeta.css','utf8');
assert.match(html,/<title>Arteri · Pre-Beta<\/title>/);
assert.match(html,/class="version">PRE-BETA</);
assert.match(html,/<h2>Arteri <span>Pre-Beta<\/span>/);
assert.doesNotMatch(html,/id="mobileMapType(Dialog)?"|Alpha 0\.0\.16/);
assert.match(html,/id="settingsActions"><section id="mobileMapTypePanel"/);
assert.equal((html.match(/data-mobile-map-mode=/g)||[]).length,2);
assert.match(field,/const items=\[\$\('mobileMapTypePanel'\),appearance,summary\]/);
assert.match(field,/which==='layers'&&api.mobile\?\.\(\)\?'Pengaturan':head/);
assert.match(field,/if\(changed\)\$\('fieldBody'\).scrollTop=0/);
assert.match(src,/\$\('mobileSettings'\).onclick=e=>\{e.stopPropagation\(\);togglePanel\(false\);field\?\.open\('layers'\)/);
assert.doesNotMatch(src,/mobileMapTypeDialog|\$\('mobileMapType'\)/);
assert.match(css,/\.mobile-prebeta \.prebeta-map-panel/);
// Simulate the real Settings open/render from Record. The panel must switch
// heading, active tool, body content and scroll position, not reuse Record.
const ui=new Map(),panel={name:'map-type'},exportNode={name:'export'};
function element(id){if(!ui.has(id))ui.set(id,{dataset:{},scrollTop:0,hidden:false,children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},querySelectorAll(){return []},setAttribute(k,v){this[k]=v}});return ui.get(id);}
ui.set('mobileMapTypePanel',panel);ui.set('exportMenu',exportNode);
element('fieldBody').scrollTop=300;
const fc={tool:'record',edit:{},title:{record:['record','Route workspace','Record a route'],layers:['settings','Arteri','Settings']},api:{mobile:()=>true,closeMapPanels(){}},$:element,toolState(){},info(){},closeLens(){},setPurpose(){},glyph:x=>x,fold(){},overlay(){},rideView:()=>['ride'],recordView:()=>['Build a route'],lensView:()=>['lens'],layerView:()=>[panel,'GTFS layers']};
vm.createContext(fc);vm.runInContext(field.slice(field.indexOf('  function open(which)'),field.indexOf('  function setPurpose(')),fc);
fc.open('layers');assert.equal(fc.tool,'layers');assert.equal(element('fieldHeading').textContent,'Pengaturan');assert.equal(element('fieldSheet').dataset.tool,'layers');assert.deepEqual(element('fieldBody').children,[panel,'GTFS layers']);assert.equal(element('fieldBody').scrollTop,0);
fc.open('record');assert.deepEqual(element('fieldBody').children,['Build a route']);fc.open('layers');assert.deepEqual(element('fieldBody').children,[panel,'GTFS layers']);
// Actual GeographicView method: disabling/re-enabling a feed never fits now or on style load.
const view=new GeographicView({},{});let fits=0,features=0,center=[106.821,-6.32],zoom=16,bearing=29;
view.features=()=>{features++};view.options=()=>{};view.fit=()=>{fits++;center=[0,0];zoom=4;bearing=0;view.needsFit=false};
view.feed={id:'original'};view.needsFit=true;
for(const id of ['layer-off','layer-on']){
  view.setFeed({id},{},false);assert.equal(view.needsFit,false);if(view.needsFit)view.fit();
  assert.deepEqual(center,[106.821,-6.32]);assert.equal(zoom,16);assert.equal(bearing,29);
}
assert.equal(fits,0);assert.equal(features,2);
view.setFeed({id:'new-import'},{},true);assert.equal(fits,1,'new imports may still fit');
// Exercise the real loadFeed code with both camera paths and repeated toggles during compilation.
const sample=id=>({name:id,file:id,routes:[{id:'route'}],stops:[{id:'stop',name:'stop',routes:['route']}],patterns:[],counts:{routes:1,stops:1}});
const initial=sample('initial'),camera={center:[106.82,-6.32],metersPerPixel:3.4,stop:null};
const nodes=new Map(),calls=[];
const c={state:{feed:initial,mode:'diagram',nodeForStop:new Map(),fallback:false},viewTransfer:null,lastSelection:null,clearFlash(){},diagram:{getView(){return camera},setLayout(...args){calls.push(['diagram',...args])}},drawFallback:{getView:()=>camera,setView:v=>calls.push(['fallback',v])},geo:{map:{},setFeed:(feed,opt,fit)=>calls.push(['geo',feed.name,fit])},nearbyStopIndex:()=>null,stationIndex:()=>null,number:String,$:id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)},diagramOptions:()=>({}),geoOptions:()=>({}),renderList(){},renderInspector(){},resultState(){},field:{refresh(){}},buildFallback(){calls.push(['fallback-build'])}};
vm.createContext(c);vm.runInContext(src.slice(src.indexOf('function loadFeed('),src.indexOf('function setLayout(')),c);
let next=sample('off');c.loadFeed(next,false,{preserveCamera:true});
assert.equal(c.viewTransfer.feed,next);assert.equal(c.viewTransfer.silent,true);assert.deepEqual(c.viewTransfer.center,camera.center);assert.equal(c.viewTransfer.metersPerPixel,camera.metersPerPixel);
assert.deepEqual(calls.find(a=>a[0]==='geo'),['geo','off',false]);
c.diagram.getView=()=>null;next=sample('on');c.loadFeed(next,false,{preserveCamera:true});assert.equal(c.viewTransfer.feed,next);assert.equal(c.viewTransfer.metersPerPixel,camera.metersPerPixel);
c.state.mode='geo';c.state.fallback=true;c.loadFeed(sample('fallback-off'),false,{preserveCamera:true});assert.ok(calls.some(x=>x[0]==='fallback-build'));assert.deepEqual(calls.find(x=>x[0]==='fallback')[1],camera);
c.loadFeed(sample('new-import'),false);assert.deepEqual(calls.filter(a=>a[0]==='geo').at(-1),['geo','new-import',true]);assert.equal(c.viewTransfer,null);
assert.match(src,/data.type==='preview'&&!state.layout&&!viewTransfer\?\.silent/);
assert.match(src,/toggleLayer:id=>updateLayers\([^\n]*preserveCamera:true/);
console.log('Unified built-in settings, Pre-Beta labels and exact geographic/schematic camera preservation on layer toggles passed.');
