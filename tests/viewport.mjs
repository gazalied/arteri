import assert from 'node:assert/strict';
import {DiagramView} from '../dist/diagram.mjs';
import {GeographicView} from '../dist/geographic.mjs';
import {boundDiagramCamera,captureDiagram,diagramPoint,mercatorCamera,metersPerPixel,placeDiagram} from '../dist/viewport.mjs';

const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,`${a} must be within ${t} of ${b}`);
const same=(a,b,t)=>{near(a[0],b[0],t);near(a[1],b[1],t);};
const camera={center:[106.84455,-6.282492],metersPerPixel:13};
const ref={origin:[106.8964,-6.1382],offset:[17,-23],unit:100};
const shifted={xy:[106.846,-6.285],pos:[-58.1,161.2]};
for(const bounds of [ref,{...ref,origin:[106.79,-6.18],offset:[-1124,270],unit:29.4},{...ref,origin:[106.78,-6.25],offset:[0,0],unit:400}]){
  for(const match of [shifted,null]){
    const logical=placeDiagram(camera,bounds,match);
    const actual=captureDiagram(logical,bounds,match);
    same(actual.center,camera.center);near(actual.metersPerPixel,13);
  }
}
const worldView={center:[-179.96,25.14],metersPerPixel:512},worldRef={origin:[179.83,25.1],offset:[0,0],unit:100};
assert.ok(Math.abs(diagramPoint(worldView.center,worldRef)[0])<300,'World wrap should follow the short path');
same(captureDiagram(placeDiagram(worldView,worldRef),worldRef).center,worldView.center);
const m=mercatorCamera(camera);
assert.ok(m.zoom>12&&m.zoom<13);
near(metersPerPixel(m.center[1],m.zoom),camera.metersPerPixel);
assert.equal(placeDiagram(camera,{}),null);

const mark={id:'platform-A',index:0,xy:shifted.xy};
const testDiagram=ref=>{
  const d=Object.create(DiagramView.prototype);
  Object.assign(d,{layout:{reference:ref,stops:[{pos:shifted.pos}],overview:{stops:[{id:0,pos:[-55,160]}]}},opt:{all:false,hidden:new Set()},
    canvas:{clientWidth:1000},width:1000,height:800,base:{k:2},cam:{k:2,x:500,y:400},resize(){},draw(){}});
  return d;
};
const d=testDiagram(ref);
const geo=new GeographicView({clientWidth:1000,clientHeight:800},{});
let geocenter=camera.center,z=m.zoom;
geo.map={getCenter(){return {lng:geocenter[0],lat:geocenter[1]};},getZoom(){return z;},
  jumpTo({center,zoom}){geocenter=center;z=zoom;},project(){return {x:505,y:405};}};
const frame=geo.getView(mark);
assert.equal(frame.stop,mark.id);
assert.ok(d.setView(frame,mark));
const stationOnDiagram=d.toScreen(d.stopPosition(0));
near(stationOnDiagram[0],500+diagramPoint(shifted.xy,ref)[0]*d.cam.k-diagramPoint(camera.center,ref)[0]*d.cam.k);
const back=d.getView(mark);
assert.equal(back.stop,mark.id);
assert.ok(geo.setView(back));
same(geocenter,camera.center);near(z,m.zoom);
d.cam.x-=100000;
assert.equal(d.getView(mark).stop,null,'An off-screen station must not move the new map');
const extent=[-320,-180,280,420],fit=1.1;
for(const from of [{k:.4,x:1600,y:-400},{k:fit,x:-1600,y:1200}]){
  const c=boundDiagramCamera(from,extent,1000,800,fit);
  near(c.k,fit);
  near(c.x+(extent[0]+extent[2])*c.k/2,500);
  near(c.y+(extent[1]+extent[3])*c.k/2,400);
}
const dragged=boundDiagramCamera({k:5,x:50000,y:50000},extent,1000,800,fit);
assert.ok(dragged.x+extent[0]*dragged.k<=936&&dragged.y+extent[1]*dragged.k<=736,
  'Even when panned far away, the network must remain in reach');
console.log('Viewport: ground scale, shared center, selected stop, antimeridian, fallback and overview framing verified.');

const closeup=testDiagram(ref);
closeup.layout.laneDetail=true;
closeup.cam={k:31,x:500,y:400};
closeup.keepOnMap=()=>{};
const cursor=[233,185],detailAnchor=cursor.map((v,i)=>(v-(i?closeup.cam.y:closeup.cam.x))/closeup.cam.k);
closeup.zoom(2,...cursor);
near(closeup.cam.k,62);
same(closeup.toScreen(detailAnchor),cursor);
