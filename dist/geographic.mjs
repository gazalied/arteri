import {routeColor} from './feed.mjs';
import {reviewedPatches,mergeDisplayPatches} from './road-alignment.mjs';
import {jobsFor} from './auto-alignment.mjs';
import {metersPerPixel,mercatorCamera,onScreen} from './viewport.mjs';
import {contextInk,contextOpacity} from './diagram.mjs';
const STYLES=['https://tiles.openfreemap.org/styles/positron','https://tiles.openfreemap.org/styles/dark'];
const fc=features=>({type:'FeatureCollection',features});
const f=(type,coordinates,properties)=>({type:'Feature',geometry:{type,coordinates},properties});
const background=dark=>({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':dark?'#171d28':'#edf1f7'}}]});
const inList=(key,ids)=>['in',['get',key],['literal',ids]];
const and=(a,b)=>a&&b?['all',a,b]:a??b;
const patternFilter=o=>o?.stopScope?['any',inList('key',o.stopScope.shapeKeys),inList('pattern',o.stopScope.patternKeys)]:
  o?.strictFocus&&o.pattern?['any',inList('key',o.shapeKeys??[]),['==',['get','pattern'],o.pattern]]:
  o?.shapeKeys?.length?inList('key',o.shapeKeys):
  o?.pattern?['any',['==',['get','pattern'],o.pattern],['==',['get','pattern'],'']]:null;
export function servesScope(feature,scope){
  return scope.shapeKeys.includes(feature.key)||scope.patternKeys.includes(feature.pattern);
}
const routeWidth=['interpolate',['linear'],['zoom'],8,2,14,4.5,18,6.5];
export class GeographicView {
  constructor(el,events){Object.assign(this,{el,events,map:null,opening:null,dark:false,needsFit:true,feed:null,revision:0});}
  async open(){
    if(this.opening)return this.opening;
    this.opening=(async()=>{
      const ml=await import('./vendor/maplibre-gl.mjs');
      ml.setWorkerUrl(new URL('./vendor/maplibre-gl-worker.mjs',import.meta.url).href);
      try{
        this.map=new ml.Map({container:this.el,style:background(this.dark),center:[106.82,-6.2],zoom:10,maxZoom:20,renderWorldCopies:false,attributionControl:false,dragRotate:true,pitchWithRotate:false,touchPitch:false,maxPitch:0});
      }catch(err){this.el.querySelectorAll('.maplibregl-canvas-container,.maplibregl-control-container').forEach(e=>e.remove());throw err;}
      this.labels=document.createElement('canvas');this.labels.className='geo-labels';this.labels.setAttribute('aria-hidden','true');
      this.map.getCanvasContainer().append(this.labels);
      this.map.on('render',()=>this.drawLabels());
      this.map.addControl(new ml.AttributionControl(this.events.compactAttribution?{compact:true,
        customAttribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'}:{compact:false}),'bottom-right');
      this.map.on('style.load',()=>{this.layers();if(this.needsFit)this.fit();});
      this.map.on('click',e=>{if(!this.events.tap?.([e.lngLat.wrap().lng,e.lngLat.lat]))this.pick(e.point);});
      this.map.on('mousemove',e=>{if(!this.map.getLayer('arteri-stops'))return;const h=this.map.queryRenderedFeatures(e.point,{layers:[...this.layersForStops(),'arteri-routes','arteri-focus']});this.map.getCanvas().style.cursor=h.length?'pointer':'grab';});
      this.map.on('move',()=>this.events.move?.(this.map.getBearing()));
      this.map.on('moveend',()=>{const c=this.map.getCenter();this.osmWorker?.postMessage({type:'priority',center:[c.lng,c.lat]});});
      this.map.on('zoom',()=>this.events.zoom?.(this.map.getZoom()));
      this.useBasemap();
      return this;
    })();
    return this.opening;
  }
  async useBasemap(){
    const id=++this.revision,dark=this.dark;
    try{
      const response=await fetch(STYLES[Number(dark)],{signal:AbortSignal.timeout(6500)});
      if(!response.ok)throw Error('Basemap unavailable');
      const style=await response.json();
      if(this.revision!==id)return;
      this.map.setStyle(style,{diff:false});
      this.events.basemap?.(true);
    }catch(_){
      if(this.revision!==id)return;
      this.map.setStyle(background(dark),{diff:false});this.events.basemap?.(false);
    }
  }
  setFeed(feed,opt,fit=true){
    if(!fit)this.needsFit=false;
    if(feed!==this.feed){this.feed=feed;this.places=opt.places;this.autoAlign=opt.autoAlign;this.needsFit=fit;this.features();}
    this.options(opt);
    if(fit&&this.needsFit)this.fit();
  }
  features(){
    if(!this.feed)return;
    this.osmWorker?.terminate();this.osmWorker=null;clearTimeout(this.osmTimer);
    const colors=new Map(this.feed.routes.map(x=>[x.id,x.diagramColor]));
    this.shapes=fc(this.feed.geometry.map(g=>f('LineString',g.coords,{rid:g.route,key:g.key||'',pattern:g.pattern||'',source:g.source,color:routeColor(colors.get(g.route),false),night:routeColor(colors.get(g.route),true)})));
    this.points=fc(this.places
      ?[...this.places.places.values()].map(p=>f('Point',p.xy,{sid:p.stops[0],name:p.name,station:p.stops.length>1}))
      :this.feed.stops.map(s=>f('Point',s.xy,{sid:s.id,name:s.name})));
    this.platforms=this.places?fc(this.feed.stops.map(s=>f('Point',s.xy,{sid:s.id,name:s.name}))):this.points;
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    const add=([x,y])=>{a=Math.min(x,a);b=Math.min(y,b);c=Math.max(x,c);d=Math.max(y,d);};
    for(const p of this.feed.stops)add(p.xy);
    if(!Number.isFinite(a))for(const s of this.feed.geometry)for(const p of s.coords)add(p);
    this.bounds=[a,b,c,d];this.layers();
    // Phone geographic display only. The immutable feed, boarding calls,
    // field tools, desktop map and schematic layout never see matched geometry.
    if(this.places){
      const original=this.shapes,routes=new Map(this.feed.routes.map(r=>[r.id,r]));
      const reviewed=Promise.all(this.feed.geometry.map(g=>{const r=routes.get(g.route);return reviewedPatches(g,r?.code,undefined,r?.type);}));
      reviewed.then(rows=>{
        if(this.shapes!==original||!this.places)return;
        const update=(i,automatic=[])=>{
          const raw=this.feed.geometry[i].coords;
          const coords=mergeDisplayPatches(raw,rows[i],automatic);
          if(coords){
            original.features[i].geometry.coordinates=coords;
            original.features[i].properties.roadAligned=true;
          }
        };
        rows.forEach((p,i)=>{if(p.length)update(i);});
        const redraw=()=>{clearTimeout(this.osmTimer);this.osmTimer=null;if(this.shapes===original)this.map?.getSource('arteri-shapes')?.setData(original);};
        if(rows.some(p=>p.length))redraw();
        const jobs=this.autoAlign?jobsFor(this.feed):[];
        if(!jobs.length){this.events.alignment?.({state:'idle',total:0,done:0});return;}
        try{
          const w=new Worker(new URL('./osm-alignment-worker.mjs',import.meta.url),{type:'module'});
          this.osmWorker=w;
          this.events.alignment?.({state:'matching',total:jobs.length,done:0,matched:0});
          w.onmessage=({data})=>{
            if(this.shapes!==original||this.osmWorker!==w)return;
            if(data.type==='patch'&&Number.isInteger(data.i)&&this.feed.geometry[data.i]){
              update(data.i,data.patches);
              if(!this.osmTimer)this.osmTimer=setTimeout(redraw,450);
            }else if(data.type==='status'){
              this.events.alignment?.(data.summary);
              if(data.summary.state!=='matching'){redraw();w.terminate();this.osmWorker=null;}
            }
          };
          w.onerror=()=>{if(this.osmWorker===w){w.terminate();this.osmWorker=null;this.events.alignment?.({state:'error'});}};
          w.postMessage({type:'start',jobs,local:this.localOSM||null});
          const c=this.map?.getCenter();if(c)w.postMessage({type:'priority',center:[c.lng,c.lat]});
        }catch{this.events.alignment?.({state:'error'});}
      }).catch(()=>this.events.alignment?.({state:'error'}));
    }else this.events.alignment?.({state:'idle'});
  }
  layers(){
    const m=this.map;if(!m||!this.shapes||!m.getStyle())return;
    try{
      const source=(id,data,maxzoom)=>{
        const current=m.getSource(id);
        if(current)current.setData(data);else m.addSource(id,{type:'geojson',data,maxzoom});
      };
      source('arteri-shapes',this.shapes,18);source('arteri-points',this.points,18);
      const line=(id,paint)=>{if(!m.getLayer(id))m.addLayer({id,type:'line',source:'arteri-shapes',layout:{'line-cap':'round','line-join':'round'},paint});};
      line('arteri-casing',{'line-color':'#f9faff','line-width':['interpolate',['linear'],['zoom'],8,3,14,6.5,18,8.5]});
      line('arteri-routes',{'line-color':['get','color'],'line-width':routeWidth});
      line('arteri-focus',{'line-color':['get','color'],'line-width':['interpolate',['linear'],['zoom'],8,4,14,6,18,8]});
      if(!m.getLayer('arteri-stops'))m.addLayer({id:'arteri-stops',type:'circle',source:'arteri-points',minzoom:9,paint:{'circle-color':'#fbfdff','circle-radius':['interpolate',['linear'],['zoom'],9,1.5,13,3.1,17,5],'circle-stroke-color':'#26344a','circle-stroke-width':1.1}});
      if(!m.getLayer('arteri-selected'))m.addLayer({id:'arteri-selected',type:'circle',source:'arteri-points',paint:{'circle-color':'#fbfdff','circle-radius':6,'circle-stroke-color':'#d74632','circle-stroke-width':2}});
      if(this.places){
        source('arteri-platforms',this.platforms,18);
        const pixels=new Uint8Array(16*16*4);
        for(let y=1;y<15;y++)for(let x=1;x<15;x++){
          const i=4*(y*16+x),edge=x<3||x>12||y<3||y>12;
          pixels.set(edge?[38,52,74,255]:[250,252,255,255],i);
        }
        if(!m.hasImage('arteri-station-icon'))m.addImage('arteri-station-icon',{width:16,height:16,data:pixels},{pixelRatio:2});
        if(!m.getLayer('arteri-stations'))m.addLayer({id:'arteri-stations',type:'symbol',source:'arteri-points',minzoom:9,layout:{
          'icon-image':'arteri-station-icon','icon-size':['interpolate',['linear'],['zoom'],9,.65,15,1.05,18,1.45],
          'icon-allow-overlap':true,'icon-ignore-placement':true}});
        if(!m.getLayer('arteri-boarding'))m.addLayer({id:'arteri-boarding',type:'circle',source:'arteri-platforms',paint:{
          'circle-color':'#fbfdff','circle-radius':5,'circle-stroke-color':'#d74632','circle-stroke-width':2}});
      }
      this.apply();
    }catch(_){/* A pending style.load will apply the sources. */}
  }
  options(opt){
    const change=this.dark!==opt.dark;this.opt=opt;this.dark=opt.dark;this.autoAlign=opt.autoAlign;
    if(this.map&&change)this.useBasemap();
    if(this.feed&&this.places!==opt.places){this.places=opt.places;this.features();}
    this.apply();
  }
  layersForStops(selected=false){return ['arteri-stops',...(this.map.getLayer('arteri-stations')?['arteri-stations']:[]),...(selected?['arteri-selected',...(this.map.getLayer('arteri-boarding')?['arteri-boarding']:[])]:[])];}
  apply(){
    const m=this.map,o=this.opt;if(!m?.getLayer('arteri-routes')||!o)return;
    const filter=o.hidden.size?['!',inList('rid',[...o.hidden])]:null;
    const {attention}=o,color=['get',o.dark?'night':'color'],gray=contextInk(o.dark);
    const emphasis=attention?and(inList('rid',attention.routes),patternFilter(o)):null;
    m.setFilter('arteri-casing',and(filter,emphasis));
    m.setFilter('arteri-routes',and(filter,emphasis?(o.strictFocus?inList('rid',[]):['!',emphasis]):null));
    m.setFilter('arteri-focus',emphasis?and(filter,emphasis):inList('rid',[]));
    m.setPaintProperty('arteri-routes','line-color',attention&&!o.keepRouteColors?gray:color);
    m.setPaintProperty('arteri-focus','line-color',color);
    m.setPaintProperty('arteri-casing','line-color',o.dark?'#16202d':'#f9faff');
    m.setPaintProperty('arteri-routes','line-opacity',attention?(o.keepRouteColors?.68:contextOpacity.line):.88);
    m.setPaintProperty('arteri-routes','line-width',attention&&!o.keepRouteColors?2:routeWidth);
    m.setPaintProperty('arteri-casing','line-opacity',.86);
    const visibleStops=o.hidden.size
      ?(this.places?[...this.places.places.values()].filter(p=>[...p.routes].some(r=>!o.hidden.has(r))).map(p=>p.stops[0])
      :this.feed.stops.filter(s=>s.routes.some(r=>!o.hidden.has(r))).map(s=>s.id)):null;
    const activeIds=attention?.stops.map(id=>this.places?.byStop.get(id)?.stops[0]||id);
    const activeStops=activeIds?inList('sid',activeIds):null;
    const stopFilter=and(visibleStops?inList('sid',visibleStops):null,o.strictFocus?activeStops:null);
    const isStation=['==',['get','station'],true];
    m.setFilter('arteri-stops',this.places?and(stopFilter,['!',isStation]):stopFilter);
    if(m.getLayer('arteri-stations')){
      m.setFilter('arteri-stations',this.places?and(stopFilter,isStation):inList('sid',[]));
      m.setPaintProperty('arteri-stations','icon-opacity',activeStops?['case',activeStops,1,contextOpacity.stop]:1);
    }
    const withContext=(bright,dim)=>activeStops?['case',activeStops,bright,dim]:bright;
    m.setPaintProperty('arteri-stops','circle-color',withContext('#fbfdff',gray));
    m.setPaintProperty('arteri-stops','circle-stroke-color',withContext('#26344a',gray));
    m.setPaintProperty('arteri-stops','circle-opacity',withContext(1,contextOpacity.stop));
    m.setPaintProperty('arteri-stops','circle-stroke-opacity',withContext(1,contextOpacity.stop));
    m.setLayoutProperty('arteri-stops','circle-sort-key',withContext(1,0));
    m.setFilter('arteri-selected',['==',['get','sid'],this.places?'':o.geoStop||'']);
    if(m.getLayer('arteri-boarding'))m.setFilter('arteri-boarding',['==',['get','sid'],this.places&&!o.stopGroup?o.geoStop||'':'']);
    m.triggerRepaint();
  }
  drawLabels(){
    const m=this.map,canvas=this.labels;if(!canvas)return;
    const show=this.opt?.labels&&m.getZoom()>=14&&m.getLayer('arteri-stops');
    canvas.hidden=!show;if(!show)return;
    const w=this.el.clientWidth,h=this.el.clientHeight,k=Math.min(2,devicePixelRatio||1);
    if(!w||!h)return;
    if(canvas.width!==Math.round(w*k)||canvas.height!==Math.round(h*k)){
      canvas.width=Math.round(w*k);canvas.height=Math.round(h*k);
    }
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,w,h);ctx.font='600 12px "PT Sans", sans-serif';
    ctx.textBaseline='middle';ctx.lineWidth=3;ctx.lineJoin='round';
    ctx.strokeStyle=this.dark?'#171d28':'#fff';ctx.fillStyle=this.dark?'#f5f8ff':'#162237';
    const scoped=this.opt.attention?new Set(this.opt.attention.stops.map(id=>this.places?.byStop.get(id)?.stops[0]||id)):null;
    const features=m.queryRenderedFeatures({layers:this.layersForStops()}),seen=new Set(),boxes=[];
    const selected=this.opt.geoStop;
    if(selected)features.sort((a,b)=>Number(b.properties.sid===selected)-Number(a.properties.sid===selected));
    for(const p of features){
      const {sid,name}=p.properties;if(!name||seen.has(sid)||scoped&&!scoped.has(sid))continue;
      seen.add(sid);
      const {x,y}=m.project(p.geometry.coordinates),width=Math.min(185,ctx.measureText(name).width);
      const left=x+8+width<=w-5?x+8:x-width-8;
      const box=[left-3,y-8,left+width+3,y+8];
      if(left<5||y<12||y>h-12||boxes.some(b=>box[0]<b[2]&&box[2]>b[0]&&box[1]<b[3]&&box[3]>b[1]))continue;
      boxes.push(box);ctx.strokeText(name,left,y,185);ctx.fillText(name,left,y,185);
      if(boxes.length>=100)break;
    }
  }
  pick(point){
    const m=this.map;if(!m?.getLayer('arteri-stops'))return;
    const box=[[point.x-6,point.y-6],[point.x+6,point.y+6]];
    const marks=m.queryRenderedFeatures(box,{layers:this.layersForStops(true)});
    if(marks.length){this.events.pick?.({type:'geoStop',id:marks[0].properties.sid,...(this.opt?.strictFocus&&marks[0].layer?.id==='arteri-boarding'?{boarding:true}:{})});return;}
    const fs=m.queryRenderedFeatures(box,{layers:['arteri-focus','arteri-routes']});
    const ids=[...new Set(fs.map(x=>x.properties.rid))];
    this.events.pick?.(this.opt?.strictFocus&&ids.length===1?{type:'route',id:ids[0]}:ids.length?{type:'bundle',ids,road:true}:null);
  }
  resize(fit=true){this.map?.resize();if(fit&&this.needsFit)this.fit();}
  toScreen(xy){
    if(!this.map||!xy)return null;
    const {x,y}=this.map.project(xy);return [x,y];
  }
  getView(mark){
    if(!this.map||!this.el.clientWidth)return null;
    const {lng,lat}=this.map.getCenter(),zoom=this.map.getZoom();
    const at=mark&&onScreen(this.toScreen(mark.xy),this.el.clientWidth,this.el.clientHeight);
    return {center:[lng,lat],metersPerPixel:metersPerPixel(lat,zoom),stop:at?mark.id:null};
  }
  setView(view){
    if(!this.map||!view)return false;
    this.needsFit=false;
    this.map.jumpTo(mercatorCamera(view));
    this.events.zoom?.(this.map.getZoom());
    return true;
  }
  fit(){
    const m=this.map;if(!m||!this.bounds?.every(Number.isFinite)||!this.el.clientWidth)return;
    const [a,b,c,d]=this.bounds;
    m.fitBounds([[a,b],[c,d]],{duration:0,padding:this.el.clientWidth<500?32:70,maxZoom:17});
    this.needsFit=false;this.events.zoom?.(m.getZoom());
  }
  fitRoute(id){
    this.fitMatches(p=>p.rid===id&&(this.opt?.shapeKeys?.length?this.opt.shapeKeys.includes(p.key):!this.opt?.pattern||!p.pattern||p.pattern===this.opt.pattern));
  }
  fitServingRoutes(){
    const {hidden,attention,stopScope}=this.opt;
    if(!attention||!stopScope)return;
    const routes=new Set(attention.routes);
    this.fitMatches(p=>!hidden.has(p.rid)&&routes.has(p.rid)&&servesScope(p,stopScope));
  }
  fitMatches(match){
    if(!this.map||!this.shapes||!this.el.clientWidth)return;
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    for(const f of this.shapes.features)if(match(f.properties))for(const [x,y] of f.geometry.coordinates){
      a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y);
    }
    if(![a,b,c,d].every(Number.isFinite))return;
    const side=this.el.clientWidth>930?Math.min(370,this.el.clientWidth*.34):0;
    this.map.fitBounds([[a,b],[c,d]],{duration:200,padding:{left:52,right:52+side,top:52,bottom:52},maxZoom:17});
  }
  zoom(delta){if(this.map)this.map.easeTo({zoom:this.map.getZoom()+delta,duration:140});}
  goStop(xy){this.map?.easeTo({center:xy,zoom:Math.max(this.map.getZoom(),15.25),duration:250});}
}
