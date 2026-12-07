import {routeColor} from './feed.mjs';
import {lanePlan,lanePoints,localMarks,boardingTriangle,boardingTracks,boardingTrackPoints,laneReach} from './lane-ink.mjs';
import {corridorMovements,serviceDrawing} from './corridor-slots.mjs';
import {placeLocalNames,segmentDistance,stationInk} from './stop-presentation.mjs';
import {boundDiagramCamera,captureDiagram,placeDiagram,onScreen} from './viewport.mjs';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const boxIntersects=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
const theme=dark=>dark?{ink:'#eef1f8',muted:'#a9b6ca',paper:'#171d28',grid:'#253143',outline:'#acb7c9',bundle:'#8796ae'}:
  {ink:'#1b263b',muted:'#4a576e',paper:'#f8faff',grid:'#e5ebf4',outline:'#28384e',bundle:'#657894'};
export const contextInk=dark=>dark?'#a0a0a0':'#666666';
export const contextOpacity={line:.085,stop:.11};
function bbox(points){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const p of points){x=Math.min(x,p[0]);y=Math.min(y,p[1]);r=Math.max(r,p[0]);b=Math.max(b,p[1]);}
  return [x,y,r,b];
}
function fitBounds(bounds,w,h,padding=58){
  const [x,y,r,b]=bounds,spanX=Math.max(1,r-x),spanY=Math.max(1,b-y);
  const k=Math.min(Math.max(1,w-padding*2)/spanX,Math.max(1,h-padding*2)/spanY,80);
  return {k,x:w/2-(x+r)*k/2,y:h/2-(y+b)*k/2};
}
const boundsCache=new WeakMap();
const stationIndex=new WeakMap(),boardingIndex=new WeakMap();
const inRegionalView=(layout,opt,ratio)=>!!(layout.completeNetwork||layout.overview)&&!opt.all&&ratio<2.55;
function lattice(layout,cam,w,h){
  if(!layout.grid?.step)return null;
  let pitch=layout.grid.step*cam.k;
  if(!(pitch>0&&Number.isFinite(pitch)))return null;
  while(pitch<17)pitch*=2;
  const vertical=[],horizontal=[];
  for(let j=Math.ceil(-cam.x/pitch);j*pitch+cam.x<w;j++)vertical.push([j*pitch+cam.x,j%4===0]);
  for(let j=Math.ceil(-cam.y/pitch);j*pitch+cam.y<h;j++)horizontal.push([j*pitch+cam.y,j%4===0]);
  return {vertical,horizontal};
}
const rapid=r=>/^(?:brt|bus rapid transit)$/i.test(r?.service?.trim()||'')||[1,2,12].includes(Number(r?.type));
const asRoute=(ids,focus)=>focus&&ids.includes(focus)?focus:ids.length===1?ids[0]:null;
const inPattern=(c,i,opt)=>opt.patternSegments?opt.patternSegments.has(i):
  opt.shapes?.length?opt.shapes.includes(c.shapeKey):!opt.fallbackPattern||!c.pattern||c.pattern===opt.fallbackPattern;
function servesSelection(c,i,opt){
  if(opt.stopSegments)return opt.stopSegments.has(i);
  if(opt.stopShapes||opt.stopPatterns)return opt.stopShapes?.has(c.shapeKey)||opt.stopPatterns?.has(c.pattern);
  return true;
}
function compactStations(layout,candidates,attention){
  let index=stationIndex.get(layout);
  if(!index){
    index=new Map((layout.stationGroups||[]).flatMap(g=>g.members.map(id=>[id,g])));
    stationIndex.set(layout,index);
  }
  const buckets=new Map();
  for(const n of candidates){
    const g=index.get(n.node.id),key=g||n.node.id;
    let a=buckets.get(key);if(!a)buckets.set(key,a=[]);
    a.push(n);
  }
  return [...buckets].map(([g,list])=>{
    list.sort((a,b)=>Number(b.selected)-Number(a.selected)||
      Number(a.dim)-Number(b.dim)||Number(b.main)-Number(a.main)||b.rank-a.rank);
    const n=list[0],main=list.some(s=>s.main),active=list.some(s=>!s.dim);
    if(typeof g!=='object')return {...n,main};
    return {...n,main,hub:true,group:g.members,caption:g.name,radius:n.selected?5.9:main?4.25:3.25,
      stroke:n.stroke,alpha:attention&&!active?contextOpacity.stop:1,dim:attention&&!active};
  });
}
export function inkScene(layout,opt,w,h,cam,measure){
  const {routes,hidden,focus,stop,labels,dark}=opt,T=theme(dark);
  const mode=opt.laneMode==='detailed'?'detailed':'compact';
  const visible=id=>!hidden.has(id),xform=p=>[p[0]*cam.k+cam.x,p[1]*cam.k+cam.y];
  const ratio=cam.ratio||1,overview=inRegionalView(layout,opt,ratio);
  const district=!!(layout.completeNetwork||layout.overview)&&!overview&&(ratio<6.4||cam.k<22)&&!opt.all;
  const level=overview?'Network':district?'Area':'Local';
  const locality=!!layout.laneDetail&&mode==='detailed'&&!overview&&!district&&!opt.all;
  const drawing=locality?serviceDrawing(layout):layout;
  const plan=layout.laneDetail&&!opt.all?lanePlan(drawing,mode,locality):null;
  // FDTJ-style local linework: one pen for each service, with a fixed
  // proportion of paper between parallel services. Keep overview density.
  const paperScale=clamp(cam.k/36,.8,1);
  const localStroke=4.11*paperScale;
  const separator=locality?1.56*paperScale:1.6;
  const gap=locality?localStroke+separator:mode==='detailed'?(overview?1.45:district?3.3:clamp(cam.k*.2,4.5,7.2)):clamp(cam.k*.20,3.2,7.2);
  const tracks=plan&&locality?boardingTracks(drawing):null;
  const grid=opt.grid&&!opt.all?lattice(layout,cam,w,h):null;
  const roads=drawing.corridors,pattern=opt.pattern,callIds=new Set(pattern||[]);
  const attention=!!opt.attention||!!focus||stop!=null,gray=contextInk(dark);
  const emphasis=new Set(opt.attention?.routes??(focus?[focus]:layout.stops[stop]?.routes??[]));
  const brightStops=opt.attention?new Set(opt.attention.stops):stop!=null?new Set([stop]):pattern?callIds:null;
  const calls=pattern?.map(id=>layout.stops[id]).filter(Boolean).map(s=>xform(s.stations?.find(p=>p.routes.includes(focus))?.pos??s.pos));
  const directionCandidates=[];
  const view=[(-26-cam.x)/cam.k,(-26-cam.y)/cam.k,(w+26-cam.x)/cam.k,(h+26-cam.y)/cam.k];
  const lines=[],stops=[],texts=[],badges=[],badgeCandidates=[],seenRoutes=new Set(),endpoints=new Map(),activeInk=new Map(),networkInk=new Map();
  const journeys=locality?corridorMovements(drawing).journeys:null;
  const joinsFor=attention?opt.journeys:journeys;
  let boarding=boardingIndex.get(layout);
  if(locality&&!boarding){
    boarding=new Set(layout.stops.flatMap(stop=>(stop.stations||[]).map(mark=>mark.node)));
    boardingIndex.set(layout,boarding);
  }
  const tint=id=>routeColor(routes.get(id)?.diagramColor,dark);
  for(const [segment,c] of roads.entries()){
    let ext=boundsCache.get(c);if(!ext){ext=bbox(c.points);boundsCache.set(c,ext);}
    if(!boxIntersects(ext,view)){
      if(!locality)continue;
      // A lane near the edge can be on-screen while its centerline is outside.
      const r=(laneReach(plan,segment,gap,tracks)+localStroke)/cam.k;
      if(!boxIntersects(ext,view.map((v,i)=>v+(i<2?-r:r))))continue;
    }
    const active=c.routes.filter(visible);if(!active.length)continue;
    const allowed=focus?inPattern(c,segment,opt):servesSelection(c,segment,opt);
    const inFocus=id=>allowed&&emphasis.has(id)&&(!opt.stopSegments||opt.stopSegments.get(segment)?.has(id));
    const p=c.points.map(xform),front=active.find(inFocus),dim=attention&&!front;
    const stroke=overview?(mode==='detailed'?1.2:1.7):district?2.25:3.15,isEstimate=c.estimate===true;
    const side=tracks?.rows.get(segment);
    const center=side?plan.rows[segment].groups.map(ids=>ids.filter(id=>side.main.includes(id))).
      filter(ids=>ids.length).map(ids=>[ids,0]):[];
    const strokes=side?[...center,[side.forward,1],[side.reverse,-1]].filter(([ids])=>ids.length):
      (plan?plan.rows[segment].groups:[c.routes]).map(ids=>[ids,null]);
    const shapes=[];
    for(const [ids,signed] of strokes){
      const members=ids.filter(visible);if(!members.length)continue;
      members.forEach(id=>seenRoutes.add(id));
      const direction=opt.patternSegments?.get(segment);
      const lit=members.find(r=>inFocus(r)&&(!signed||!direction||signed===direction)),muted=attention&&!lit;
      const id=lit??members[0],group=members.length>1;
      const rapidMembers=members.filter(r=>rapid(routes.get(r))),main=rapidMembers.length>0;
      const palettes=new Set((main?rapidMembers:members).map(tint));
      const color=muted?gray:lit?tint(lit):mode==='compact'&&palettes.size>1?T.bundle:(palettes.values().next().value??tint(id));
      // The lane slot comes from the full bundle. At a junction, use the
      // selected service's own port, even if its bundle changes there.
      const points=signed?boardingTrackPoints(tracks,plan,segment,ids,signed,p,gap):
        signed===0?boardingTrackPoints(tracks,plan,segment,ids,0,p,gap):plan?lanePoints(plan,segment,focus&&lit?lit:ids[0],p,gap):p;
      const memberWidth=lit?(overview?3.15:4.25):mode==='compact'?
        stroke+(main?(overview?.58:1.04):overview?-.18:-.67):stroke+(main?.36:0);
      const width=locality?localStroke:muted?Math.min(memberWidth,1.7):group?memberWidth+Math.min(.42,Math.log2(members.length)*.19):memberWidth;
      if(plan)for(const [node,point,travel] of [[c.a,points[0],p[1].map((v,i)=>v-p[0][i])],
        [c.b,points.at(-1),p.at(-1).map((v,i)=>v-p.at(-2)[i])]]){
        if(!endpoints.has(node))endpoints.set(node,new Map());
        for(const r of members){
          const end=endpoints.get(node);
          let port=end.get(r);if(!port)end.set(r,port={point,priority:0,sides:[]});
          const priority=ids.length+(signed===0?100:0);
          if(signed){
            const len=Math.hypot(...travel)||1;
            port.sides.push({point,dir:travel.map(v=>signed*v/len),priority});
          }else if(port.priority<priority){port.point=point;port.priority=priority;port.central=signed===0;}
        }
      }
      const line={segment,points,color,width,alpha:muted?contextOpacity.line:1,route:asRoute(members,focus),routes:members,
        top:lit?2:0,side:signed,bend:c.rampTurn?Math.min(49,14+cam.k*.47):locality?Math.min(33,16*paperScale):12,estimate:isEstimate,casing:!muted&&(strokes.length===1||ratio>2),nodeA:c.a,nodeB:c.b};
      lines.push(line);
      if(locality&&journeys?.length){
        let row=networkInk.get(segment);if(!row)networkInk.set(segment,row=[]);
        row.push({line,serving:members});
      }
      if(plan&&(!attention||lit)&&joinsFor?.length){
        let row=activeInk.get(segment);if(!row)activeInk.set(segment,row=[]);
        row.push({line,serving:attention?members.filter(inFocus):members});
      }
      shapes.push({points,ids:members,muted});
      if(focus&&lit&&calls?.length>1&&!isEstimate&&direction!==0)for(let i=1;i<points.length;i++){
        const head=clipMidpoint(points[i-1],points[i],w,h,27,12);
        if(head)directionCandidates.push({...head,direction});
      }
    }
    if(!labels||dim)continue;
    const ids=[...new Set(shapes.filter(s=>!s.muted).flatMap(s=>front?s.ids.filter(id=>emphasis.has(id)):s.ids))];
    const codes=ids.map(id=>({id,text:routes.get(id)?.code??id,color:tint(id)}));
    if(!codes.length)continue;
    const centered=front?shapes.find(s=>s.ids.includes(front))?.points??p:p;
    let best=null;
    for(let i=1;i<centered.length;i++){
      const hit=clipMidpoint(centered[i-1],centered[i],w,h,38,overview?15:district?24:32);
      if(hit?.len>(best?.len??0))best=hit;
    }
    if(best)badgeCandidates.push({...best,
      codes,routes:ids,id:ids[0],room:front?gap+8:Math.max(9,strokes.length*gap*.5+9)});
  }
  if(attention)lines.sort((a,b)=>a.top-b.top);
  let candidates=[];
  const [left,top,right,bottom]=layout.bounds;
  const rim=p=>Math.max(Math.abs(2*p[0]-left-right)/Math.max(1,right-left),Math.abs(2*p[1]-top-bottom)/Math.max(1,bottom-top));
  if(plan){
    const symbols=new Map();
    for(const m of localMarks(layout,plan,xform,gap,visible,w,h,endpoints)){
      const {p,node:n,route:r}=m,isSelected=stop===n.id;
      if(p[0]<-8||p[1]<-8||p[0]>w+8||p[1]>h+8)continue;
      const focused=attention&&(!brightStops||brightStops.has(n.id))&&(!focus||focus===r);
      const dim=attention&&!focused&&!isSelected;
      const main=n.routes.some(id=>visible(id)&&rapid(routes.get(id)));
      const hub=n.verified||n.stopIds.length>1||main,terminal=n.terminal,
        rank=(isSelected?10000:0)+(focused?900:0)+(terminal?160:0)+(hub?80:0)+(main&&mode==='compact'?235:0)+n.routes.length*7;
      if(overview&&!focused&&!isSelected&&!terminal&&!hub&&n.routes.length<3)continue;
      if(district&&!locality&&!focused&&!isSelected&&!terminal&&!hub&&n.routes.length<2)continue;
      const arrow=locality&&!m.central?m.arrow:null,radius=isSelected?5.6:arrow?3.2:main&&mode==='compact'?4.25:hub?3.3:2.5;
      let point={...m,rank,main,hub,terminal,focused,selected:isSelected,radius,arrow,
        stroke:dim?gray:tint(r),alpha:dim?contextOpacity.stop:1,dim};
      const key=n.id+'|'+Math.round(p[0]*2)+':'+Math.round(p[1]*2);
      const previous=symbols.get(key);
      if(previous&&(!previous.dim||dim))continue;
      symbols.set(key,point);
    }
    candidates.push(...symbols.values());
  }else for(const n of layout.stops){
    const isSelected=stop===n.id;
    const marks=n.stations??[{routes:n.routes,pos:n.pos}];
    // Keep a boarding point on each serving alignment. The inspector and the
    // source GTFS still refer to one stop ID even where alignments draw apart.
    for(const mark of isSelected&&!marks.length?[{routes:n.routes,pos:n.pos}]:marks){
      const r=mark.routes.filter(visible);
      const focused=attention&&(!brightStops||brightStops.has(n.id))&&(!focus||r.includes(focus));
      const dim=attention&&!focused&&!isSelected;
      if(!r.length&&!isSelected)continue;
      const p=xform(mark.pos);if(p[0]<-8||p[1]<-8||p[0]>w+8||p[1]>h+8)continue;
      const hub=n.verified||n.inferred||n.stopIds.length>1||r.length>=3;
      const terminal=n.terminal??n.degree===1;
      if(overview&&!focused&&!isSelected&&!terminal&&!hub)continue;
      if(district&&!focused&&!isSelected&&!terminal&&!hub&&r.length<2)continue;
      const rank=(isSelected?10000:0)+(focused?900:0)+(terminal?200+(overview?Math.pow(clamp(rim(mark.pos),0,1),3)*340:0):0)+(n.verified?80:0)+r.length*7;
      const radius=isSelected?6.8:hub?clamp(2.9+r.length*.14,3.3,5.2):terminal?3.1:2.3;
      candidates.push({node:n,p,rank,hub,terminal,focused,selected:isSelected,radius,stroke:dim?gray:hub?T.outline:tint(focus&&focused?focus:r[0]),alpha:dim?contextOpacity.stop:1,dim});
    }
  }
  // Locality marks stay visible. Reduce station symbols at overview scales.
  if(plan&&mode==='compact')candidates=compactStations(layout,candidates,attention);
  candidates.sort((a,b)=>b.rank-a.rank||a.node.id-b.node.id);
  const dotCells=new Map(),near=overview?23:district?18:9;
  if(locality)stops.push(...candidates);
  else for(const n of candidates){
    const [x,y]=n.p,cx=Math.floor(x/near),cy=Math.floor(y/near);
    let clash=false;
    for(let i=-1;i<=1&&!clash;i++)for(let j=-1;j<=1&&!clash;j++){
      const other=dotCells.get((cx+i)+':'+(cy+j));
      if(other&&Math.hypot(x-other[0],y-other[1])<near)clash=true;
    }
    if(n.selected||!clash||mode==='compact'&&!overview&&!district&&n.main&&!n.dim){
      stops.push(n);dotCells.set(cx+':'+cy,n.p);
    }
  }
  stops.reverse();
  if(networkInk.size)reserveTransitionSpace(networkInk,journeys,boarding,gap);
  const joins=activeInk.size?joinJourneys(activeInk,joinsFor,locality?gap:0):[];
  const drawn=[...lines,...joins];
  const local=locality&&plan?stationInk(stops,plan,cam.k,gap,boardingContact(drawn)):null;
  const bars=local?platformBars(local.bars,drawn):[];
  if(local)for(const [m,visual] of local.platforms)m.visual=visual;
  if(labels||stop!==null){
    const spatial=new Map(),cell=48;
    const visit=(rect,fn)=>{
      for(let x=Math.floor(rect[0]/cell);x<=Math.floor(rect[2]/cell);x++)for(let y=Math.floor(rect[1]/cell);y<=Math.floor(rect[3]/cell);y++)if(fn(x+':'+y))return true;
      return false;
    };
    const push=rect=>visit(rect,k=>{if(!spatial.has(k))spatial.set(k,[]);spatial.get(k).push(rect);return false;});
    const hit=rect=>visit(rect,k=>spatial.get(k)?.some(b=>boxIntersects(b,rect)));
    const inkCells=new Map();
    if(local)for(const line of drawn){
      if(line.alpha<.5)continue;
      for(let i=1;i<line.points.length;i++){
        const a=line.points[i-1],b=line.points[i],pad=line.width/2+2;
        const box=[Math.max(0,Math.min(a[0],b[0])-pad),Math.max(0,Math.min(a[1],b[1])-pad),
          Math.min(w,Math.max(a[0],b[0])+pad),Math.min(h,Math.max(a[1],b[1])+pad)];
        visit(box,key=>{
          if(!inkCells.has(key))inkCells.set(key,[]);
          inkCells.get(key).push({a,b,pad});
          return false;
        });
      }
    }
    const inkHit=box=>visit(box,key=>inkCells.get(key)?.some(({a,b,pad})=>segmentHitsBox(a,b,box,pad)));
    if(local){
      const visibleNames=labels?local.labels:local.labels.filter(l=>l.ids.includes(stop));
      texts.push(...placeLocalNames(visibleNames,stops,bars,w,h,measure,push,hit,inkHit));
    }else{
    for(const {p:[x,y],radius:r,dim} of stops)if(!dim)push([x-r-1,y-r-1,x+r+1,y+r+1]);
    const limit=clamp(Math.floor(w*h/(overview?32000:district?27000:14500)),12,90);
    const namedStops=new Set(),namedPlaces=new Map();
    for(let i=stops.length-1;i>=0;i--){
      const n=stops[i];
      if(texts.length>=limit&&!n.selected)break;
      if(!n.selected&&(!labels||n.dim||overview&&!n.terminal&&!n.hub&&!n.focused||district&&!n.hub&&!n.terminal&&!n.focused))continue;
      if(namedStops.has(n.node.id))continue;
      const place=n.node.parent||n.node.name;
      const nearLabel=(namedPlaces.get(place)||[]).some(p=>Math.hypot(p[0]-n.p[0],p[1]-n.p[1])<56);
      if(nearLabel&&!n.selected)continue;
      const [cx,cy]=n.p,full=n.caption||n.node.name,tag=full.length>42?full.slice(0,40)+'…':full;
      const bold=n.hub||n.selected||n.terminal,font=bold?13:12,tw=measure(tag,font,bold),pad=n.radius+5;
      const places=[[cx+pad,cy-pad-2],[cx-tw-pad,cy-pad-2],[cx+pad,cy+pad+2],[cx-tw-pad,cy+pad+2],[cx+pad,cy],[cx-tw-pad,cy]];
      for(const [x,y] of places){
        const b=[x-2,y-8,x+tw+2,y+8];
        if(b[0]<11||b[1]<15||b[2]>w-11||b[3]>h-16||hit(b))continue;
        push(b);texts.push({x,y,text:tag,font,bold,id:n.node.id});namedStops.add(n.node.id);
        if(!namedPlaces.has(place))namedPlaces.set(place,[]);namedPlaces.get(place).push(n.p);break;
      }
    }
    }
    const named=new Set(),limitBadges=clamp(Math.round(w*h/(overview?31500:20500)),12,48);
    badgeCandidates.sort((a,b)=>b.len*Math.pow(b.routes.length,-.08)-a.len*Math.pow(a.routes.length,-.08));
    for(const c of badgeCandidates){
      const signature=JSON.stringify(c.routes);
      if(named.has(signature)||badges.length>=limitBadges)continue;
      const size=overview?11:12,parts=c.codes.map(c=>({...c,width:measure(c.text,size,true)}));
      const gutter=9,total=parts.reduce((w,p)=>w+p.width,0)+(parts.length-1)*gutter;
      if(total>Math.min(w*.75,c.len+45))continue;
      let [dx,dy]=c.v;
      if(dx<-.01||Math.abs(dx)<.01&&dy<0){dx=-dx;dy=-dy;}
      const r=Math.atan2(dy,dx),rw=Math.abs(dx)*(total/2+4)+Math.abs(dy)*8,rh=Math.abs(dy)*(total/2+4)+Math.abs(dx)*8;
      const offset=Math.min(c.room,61);
      const space=Math.max(0,(c.len-total-12)*.38);
      const slides=local&&space>12?[0,-space,space]:[0];
      place:for(const shift of slides)for(const o of [offset,-offset,offset+13,-offset-13]){
        const x=c.p[0]+dy*o+dx*shift,y=c.p[1]-dx*o+dy*shift;
        const b=[x-rw,y-rh,x+rw,y+rh];
        if(b[0]<8||b[2]>w-8||b[1]<20||b[3]>h-18||hit(b)||local&&inkHit(b))continue;
        let from=-total/2;
        const tags=parts.map(p=>{const label={...p,from};from+=p.width+gutter;return label;});
        push(b);named.add(signature);badges.push({...c,box:b,x,y,r,dx,dy,size,tags});break place;
      }
    }
  }
  const arrows=pickArrows(directionCandidates,calls,stops,texts,badges,tint(focus),w,h);
  return {T,separator,lines,joins,stops,bars,texts,badges,arrows,grid,mode,level,overview,district,locality,displayed:seenRoutes.size};
}
function boardingContact(lines){
  const supporting=new Map();
  for(const line of lines){
    if(line.alpha<.5)continue;
    for(const route of line.routes){
      let parts=supporting.get(route);if(!parts)supporting.set(route,parts=[]);
      parts.push(line.points);
    }
  }
  return (route,point)=>(supporting.get(route)||[]).some(path=>path.some((b,i)=>
    i>0&&segmentDistance(point,path[i-1],b)<1.8));
}
// A platform bar links actual boarding marks. Leave a gap wherever an
// unrelated through route would otherwise look like it serves that platform.
function platformBars(bars,lines){
  const ink=lines.filter(line=>line.alpha>.5).map(line=>({line,bounds:bbox(line.points)}));
  return bars.filter(bar=>bar.kind==='station').flatMap(bar=>{
    const active=ink.filter(({line,bounds})=>boxIntersects(bounds,bbox(bar.points))&&
      !line.routes.some(route=>bar.routes.has(route)));
    if(!active.length)return [bar];
    const parts=[];
    let start=bar.boarding[0];
    for(let j=1;j<bar.boarding.length;j++){
      const a=bar.boarding[j-1],b=bar.boarding[j],dx=b[0]-a[0],dy=b[1]-a[1];
      const blocked=active.some(({line,bounds})=>boxIntersects(bounds,bbox([a,b]))&&
        line.points.some((d,i)=>{
          if(!i)return false;
          const c=line.points[i-1],ux=d[0]-c[0],uy=d[1]-c[1];
          const den=dx*uy-dy*ux;
          if(Math.abs(den)<1e-7)return false;
          const px=c[0]-a[0],py=c[1]-a[1],t=(px*uy-py*ux)/den,s=(px*dy-py*dx)/den;
          return t>.06&&t<.94&&s>=0&&s<=1;
        }));
      if(!blocked)continue;
      if(start!==a)parts.push({...bar,points:[start,a]});
      start=b;
    }
    const end=bar.boarding.at(-1);
    if(start!==end)parts.push({...bar,points:[start,end]});
    return parts;
  });
}
function segmentHitsBox(a,b,box,pad){
  let from=0,to=1;
  for(let axis=0;axis<2;axis++){
    const low=box[axis]-pad,high=box[axis+2]+pad,delta=b[axis]-a[axis];
    if(Math.abs(delta)<1e-6){
      if(a[axis]<low||a[axis]>high)return false;
      continue;
    }
    const t=(low-a[axis])/delta,u=(high-a[axis])/delta;
    from=Math.max(from,Math.min(t,u));to=Math.min(to,Math.max(t,u));
    if(from>to)return false;
  }
  return true;
}
// Match the approach tangents without moving either boarding endpoint.
function junctionTurn(from,to,inward,outward,gap){
  const a=[from[0]-inward[0],from[1]-inward[1]],b=[outward[0]-to[0],outward[1]-to[1]];
  const da=Math.hypot(...a),db=Math.hypot(...b),span=Math.hypot(to[0]-from[0],to[1]-from[1]);
  if(!gap||span<2||!da||!db)return [from,to];
  const reach=Math.min(gap*2,span*.42,da*.68,db*.68);
  const p=from.map((v,i)=>v+a[i]*reach/da),q=to.map((v,i)=>v-b[i]*reach/db);
  const points=[from];
  for(let j=1;j<8;j++){
    const t=j/8,u=1-t;
    points.push(from.map((v,i)=>u**3*v+3*u*u*t*p[i]+3*u*t*t*q[i]+t**3*to[i]));
  }
  points.push(to);
  return points;
}
// Only consecutive arcs from a supported trip can make a lane transition.
function tripStrokes(ink,journeys,visit){
  const stroke=(r,k)=>{
    const row=ink.get(Math.abs(k)-1),sign=Math.sign(k);
    return row?.find(x=>x.line.side===sign&&x.serving.includes(r))?.line??
      row?.find(x=>!x.line.side&&x.serving.includes(r))?.line;
  };
  for(const {route,arcs} of journeys){
    if(!arcs?.length)continue;
    let inLine=null;
    for(let i=0;i<arcs.length;i++){
      const a=arcs[i-1],b=arcs[i],next=stroke(route,b),prev=inLine;
      inLine=next;
      if(!prev||!next||(a>0?prev.nodeB:prev.nodeA)!==(b>0?next.nodeA:next.nodeB))continue;
      visit(prev,next,a>0,b<0,route);
    }
  }
}
const endOf=(line,end)=>end?line.points.at(-1):line.points[0];
const insideEnd=(line,end)=>end?line.points.at(-2):line.points[1];

// A lateral shift between parallel through lanes needs longitudinal room.
// Reserve it only at crossings without boarding and inside the existing arms.
function reserveTransitionSpace(ink,journeys,boarding,gap){
  const reserved=new Map();
  const add=(line,end,amount)=>{
    let limits=reserved.get(line);if(!limits)reserved.set(line,limits=[0,0]);
    limits[Number(end)]=Math.max(limits[Number(end)],amount);
  };
  tripStrokes(ink,journeys,(prev,next,arrive,leave)=>{
    if(prev===next||boarding.has(arrive?prev.nodeB:prev.nodeA))return;
    const a=endOf(prev,arrive),b=endOf(next,leave),p=insideEnd(prev,arrive),q=insideEnd(next,leave);
    const ux=a[0]-p[0],uy=a[1]-p[1],vx=q[0]-b[0],vy=q[1]-b[1];
    const span=Math.hypot(ux,uy),tail=Math.hypot(vx,vy);
    if(Math.min(span,tail)<gap*.9||(ux*vx+uy*vy)/(span*tail)<.88)return;
    const dx=b[0]-a[0],dy=b[1]-a[1],lateral=Math.abs(dx*uy-dy*ux)/span,forward=(dx*ux+dy*uy)/span;
    if(lateral<gap*.35||forward>lateral*.6)return;
    const room=Math.min(lateral*.72+Math.max(0,-forward)*.5,gap*3);
    add(prev,arrive,Math.min(room,span*.31));add(next,leave,Math.min(room,tail*.31));
  });
  for(const [line,ends] of reserved){
    const points=line.points.slice();
    for(const [end,amount] of ends.entries()){
      if(!amount)continue;
      const a=endOf(line,end),b=insideEnd(line,end),d=Math.hypot(a[0]-b[0],a[1]-b[1]);
      points[end?points.length-1:0]=a.map((v,i)=>v+(b[i]-v)*amount/d);
    }
    line.points=points;
  }
}
function joinJourneys(ink,journeys,gap){
  const out=[],seen=new Set();
  tripStrokes(ink,journeys,(prev,next,arrive,leave,route)=>{
      const from=endOf(prev,arrive),to=endOf(next,leave);
      const d=Math.hypot(from[0]-to[0],from[1]-to[1]);
      // Both arcs meet at a verified path node. A wider detailed stack can
      // place the curb and central port more than five slots apart.
      if(d<.3)return;
      const key=[route,...[from,to].map(p=>p.map(x=>x.toFixed(1)).join(':')).sort()].join('|');
      if(seen.has(key))return;seen.add(key);
      const style={...next,width:Math.min(prev.width,next.width),routes:[route],estimate:prev.estimate||next.estimate};
      const points=junctionTurn(from,to,insideEnd(prev,arrive),insideEnd(next,leave),gap);
      if(prev.color===next.color)out.push({...style,points});
      else{
        if(points.length===2)points.splice(1,0,from.map((v,i)=>(v+to[i])/2));
        const mid=Math.floor(points.length/2);
        out.push({...style,color:prev.color,points:points.slice(0,mid+1)},{...style,points:points.slice(mid)});
      }
  });
  return out;
}
// Use the visible part of a segment, so a long line remains labelled and
// directional even when both of its endpoints are outside the current view.
function clipMidpoint(a,b,w,h,pad=27,minimum=34){
  const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);
  if(n<minimum)return null;
  let lo=0,hi=1;
  for(const [v,d,min,max] of [[a[0],dx,pad,w-pad],[a[1],dy,pad,h-pad]]){
    if(!d){if(v<min||v>max)return null;continue;}
    const t=(min-v)/d,u=(max-v)/d;
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
  }
  if((hi-lo)*n<minimum)return null;
  const t=(lo+hi)/2;return {p:[a[0]+dx*t,a[1]+dy*t],len:(hi-lo)*n,v:[dx/n,dy/n]};
}
function pickArrows(candidates,calls,stops,texts,badges,color,w,h){
  if(!calls?.length||!candidates.length)return [];
  const chosen=[],limit=Math.max(2,Math.min(6,Math.round(Math.hypot(w,h)/195)));
  for(const {p,v,direction} of candidates.sort((a,b)=>b.len-a.len)){
    if(chosen.length>=limit)break;
    const [x,y]=p;
    if(chosen.some(s=>Math.hypot(s.p[0]-x,s.p[1]-y)<125))continue;
    const blocked=(x,y)=>stops.some(s=>Math.hypot(s.p[0]-x,s.p[1]-y)<s.radius+8)||
      badges.some(({box:[a,b,c,d]})=>x>a-9&&x<c+9&&y>b-8&&y<d+8)||
      texts.some(t=>t.box?x>t.box[0]-7&&x<t.box[2]+7&&y>t.box[1]-7&&y<t.box[3]+7:
        Math.abs(y-t.y)<12&&x>t.x-9&&x<t.x+t.text.length*7+3);
    const offset=[0,-10,10].find(o=>!blocked(x-v[1]*o,y+v[0]*o));if(offset==null)continue;
    let closest=Infinity,sign=direction||0;
    for(let i=1;!direction&&i<calls.length;i++){
      const a=calls[i-1],b=calls[i],dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);
      if(n<14)continue;
      const along=(dx*(x-a[0])+dy*(y-a[1]))/n,k=(dx*v[0]+dy*v[1])/n;
      if(along<-20||along>n+20||Math.abs(k)<.67)continue;
      const error=Math.abs((x-a[0])*dy-(y-a[1])*dx)/n;
      if(error>Math.min(96,26+.18*n)||error>=closest)continue;
      closest=error;sign=Math.sign(k);
    }
    if(!sign)continue;
    const [dx,dy]=v.map(n=>n*sign),pos=(a,b)=>[x+dx*a-dy*b-v[1]*offset,y+dy*a+dx*b+v[0]*offset];
    chosen.push({p,color,points:[pos(-6,-4.8),pos(5.5,0),pos(-6,4.8)]});
  }
  return chosen;
}
function bends(ps,radius=12){
  const lengths=ps.slice(1).map((b,i)=>Math.hypot(b[0]-ps[i][0],b[1]-ps[i][1]));
  const fraction=radius>12?.56:.38;
  const wanted=ps.map((p,i)=>{
    if(!i||i===ps.length-1)return 0;
    const a=ps[i-1],b=ps[i+1],m=lengths[i-1],n=lengths[i];
    const size=Math.min(radius,m*fraction,n*fraction);
    const turn=Math.abs((p[0]-a[0])*(b[1]-p[1])-(p[1]-a[1])*(b[0]-p[0]));
    return size>=1&&turn>=m*n*.11?size:0;
  });
  // Two corners on the same short segment must leave room for one another.
  const room=lengths.map((length,i)=>Math.min(1,length*.94/(wanted[i]+wanted[i+1]||1)));
  const out=[];
  for(let i=1;i<ps.length-1;i++){
    const a=ps[i-1],p=ps[i],b=ps[i+1],r=wanted[i]*Math.min(room[i-1],room[i]);
    if(r<1){out.push([p]);continue;}
    out.push([p.map((v,j)=>v+(a[j]-v)*r/lengths[i-1]),p,p.map((v,j)=>v+(b[j]-v)*r/lengths[i])]);
  }
  if(ps.length>1)out.push([ps.at(-1)]);
  return out;
}
function trace(ctx,ps,round=true,begin=true,radius=12){
  if(begin)ctx.beginPath();
  ctx.moveTo(...ps[0]);
  if(!round){for(let i=1;i<ps.length;i++)ctx.lineTo(...ps[i]);return;}
  for(const [a,p,b] of bends(ps,radius)){ctx.lineTo(...a);if(b)ctx.quadraticCurveTo(...p,...b);}
}
function pathD(ps,round=true,radius=12){
  const f=p=>p.map(v=>v.toFixed(2)).join(' ');
  let d='M'+f(ps[0]);
  if(!round)return d+ps.slice(1).map(p=>'L'+f(p)).join('');
  for(const [a,p,b] of bends(ps,radius)){d+='L'+f(a);if(b)d+='Q'+f(p)+' '+f(b);}
  return d;
}
const ent=v=>String(v).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[x]);
function font(ctx,n,bold){ctx.font=(bold?'700 ':'400 ')+n+'px "PT Sans", Arial, sans-serif';}

export class DiagramView {
  constructor(canvas,events){
    this.canvas=canvas;this.events=events;this.ctx=canvas.getContext('2d');
    this.width=0;this.height=0;this.cam=null;this.base=null;this.layout=null;this.scene=null;this.opt=null;
    this.frame=0;this.touches=new Map();this.dragged=false;
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
    this.bind();
  }
  resize(){
    const {clientWidth:w,clientHeight:h}=this.canvas;if(!w||!h)return;
    const first=!this.width,pixel=Math.min(2,window.devicePixelRatio||1);
    if(this.width===w&&this.height===h&&this.pixel===pixel)return;
    if(this.cam&&!first){this.cam.x+=(w-this.width)/2;this.cam.y+=(h-this.height)/2;}
    this.width=w;this.height=h;this.pixel=pixel;
    this.canvas.width=Math.round(w*pixel);this.canvas.height=Math.round(h*pixel);
    if(this.layout){
      if(first||!this.cam)this.fit();
      else{
        this.base=fitBounds(this.extent(),this.width,this.height,this.width<510?30:68);
        this.keepOnMap();this.draw();
      }
    }
  }
  setLayout(layout,opt,keepCamera=false){
    const changed=this.layout!==layout;
    this.layout=layout;this.opt=opt;
    if(!layout){this.scene=null;this.draw();return;}
    if(changed&&!keepCamera)this.cam=null;
    this.resize();
    if(!this.cam&&this.width&&this.canvas.clientWidth)this.fit();
    this.draw();
  }
  setOptions(opt){this.opt=opt;this.draw();}
  extent(){
    return this.layout.stable?this.layout.bounds:(!this.opt.all&&!this.opt.hidden.size&&this.layout.overview?.bounds)||this.layout.bounds;
  }
  fit(){
    if(!this.layout||!this.width||!this.height)return;
    const pad=this.width<510?30:68;
    this.base=fitBounds(this.extent(),this.width,this.height,pad);this.cam={...this.base};this.draw();
  }
  keepOnMap(){
    if(this.layout&&this.base&&this.cam&&!this.opt.all)
      this.cam=boundDiagramCamera(this.cam,this.extent(),this.width,this.height,this.base.k);
  }
  fitRoute(id){this.fitMatches((c,i)=>c.routes.includes(id)&&inPattern(c,i,this.opt));}
  fitServingRoutes(){
    const {attention,hidden,stopSegments}=this.opt;
    const routes=new Set(attention?.routes);
    this.fitMatches((c,i)=>servesSelection(c,i,this.opt)&&c.routes.some(id=>
      !hidden.has(id)&&(stopSegments?stopSegments.get(i)?.has(id):routes.has(id))));
  }
  fitMatches(match){
    if(!this.layout||!this.cam)return;
    const b=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [i,c] of this.layout.corridors.entries())if(match(c,i)){
      const q=boundsCache.get(c)||bbox(c.points);boundsCache.set(c,q);
      b[0]=Math.min(b[0],q[0]);b[1]=Math.min(b[1],q[1]);b[2]=Math.max(b[2],q[2]);b[3]=Math.max(b[3],q[3]);
    }
    if(!b.every(Number.isFinite))return;
    // Leave room for the route inspector where it overlays a wide canvas.
    const side=this.width>930?Math.min(370,this.width*.34):0;
    this.cam=fitBounds(b,this.width-side,this.height,this.width<510?26:58);
    this.draw();
  }
  zoom(f,x=this.width/2,y=this.height/2){
    if(!this.cam||!this.base)return;
    const maxDetail=this.layout?.laneDetail?112:32;
    const minimum=this.opt.all?Math.min(this.cam.k,this.base.k*.35):this.base.k;
    const next=clamp(this.cam.k*f,minimum,Math.max(this.cam.k,this.base.k*32,maxDetail)),ratio=next/this.cam.k;
    this.cam.x=x-(x-this.cam.x)*ratio;this.cam.y=y-(y-this.cam.y)*ratio;this.cam.k=next;this.keepOnMap();this.draw();
  }
  stopPosition(id,k=this.cam?.k){
    if(id==null||!this.layout||!this.base)return null;
    const n=this.layout.stops[id];
    return n?.stations?.find(a=>a.routes.includes(this.opt.focus))?.pos??n?.pos??null;
  }
  toScreen(p){
    if(!p||!this.cam)return null;
    return [p[0]*this.cam.k+this.cam.x,p[1]*this.cam.k+this.cam.y];
  }
  getView(mark){
    const {cam,layout,width,height}=this;
    if(!cam||!layout||!this.canvas.clientWidth)return null;
    const center=[(width/2-cam.x)/cam.k,(height/2-cam.y)/cam.k];
    const pos=mark&&this.stopPosition(mark.index);
    const anchor=onScreen(this.toScreen(pos),width,height)?{xy:mark.xy,pos}:null;
    const view=captureDiagram({center,scale:cam.k},layout.reference,anchor);
    return view?{...view,stop:anchor?mark.id:null}:null;
  }
  setView(view,mark){
    if(!this.layout||!this.canvas.clientWidth)return false;
    this.resize();
    if(!this.cam)this.fit();
    const plain=placeDiagram(view,this.layout.reference);
    if(!plain)return false;
    const pos=mark&&this.stopPosition(mark.index,plain.scale);
    const target=pos?placeDiagram(view,this.layout.reference,{xy:mark.xy,pos}):plain;
    const [x,y]=target.center,k=target.scale;
    this.cam={k,x:this.width/2-x*k,y:this.height/2-y*k};
    this.draw();return true;
  }
  goStop(id){
    const pos=this.stopPosition(id);if(!this.cam||!pos)return;
    const network=this.layout.completeNetwork||this.layout.overview;
    const detail=network?clamp(Math.min(this.width/24,this.height/22),24,45):5;
    this.cam.k=Math.max(this.cam.k,this.base.k*(network?6.6:1.7),detail);
    this.cam.x=this.width/2-pos[0]*this.cam.k;this.cam.y=this.height/2-pos[1]*this.cam.k;this.draw();
  }
  draw(){
    if(this.frame)return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;this.events.move?.();const ctx=this.ctx,w=this.width,h=this.height;if(!w||!h)return;
      ctx.setTransform(this.pixel,0,0,this.pixel,0,0);ctx.clearRect(0,0,w,h);
      if(!this.layout||!this.cam||!this.canvas.clientWidth)return;
      const ratio=this.base?this.cam.k/this.base.k:1;
      const s=this.scene=inkScene(this.layout,this.opt,w,h,{...this.cam,ratio},(t,n,b)=>{font(ctx,n,b);return ctx.measureText(t).width;});
      if(s.grid){
        ctx.lineWidth=1;ctx.strokeStyle=s.T.grid;ctx.setLineDash([]);
        for(const major of [false,true]){
          ctx.globalAlpha=major?.91:.54;ctx.beginPath();
          for(const [x,m] of s.grid.vertical)if(m===major){ctx.moveTo(x,0);ctx.lineTo(x,h);}
          for(const [y,m] of s.grid.horizontal)if(m===major){ctx.moveTo(0,y);ctx.lineTo(w,y);}
          ctx.stroke();
        }
        ctx.globalAlpha=1;
      }
      ctx.lineCap='round';ctx.lineJoin='round';
      const layers=Array.from({length:6},()=>new Map());
      const stage=(ln,casing)=>{
        const color=casing?s.T.paper:ln.color,width=ln.width+(casing?s.separator:0);
        const layer=layers[ln.top*2+Number(!casing)],key=color+'|'+width+'|'+ln.alpha+'|'+ln.estimate+'|'+ln.bend;
        if(!layer.has(key))layer.set(key,{color,width,alpha:ln.alpha,estimate:ln.estimate,bend:ln.bend,paths:[]});
        layer.get(key).paths.push(ln.points);
      };
      // Batch strokes with matching ink so the all-routes view remains
      // responsive instead of issuing a paint call for each corridor fragment.
      for(const ln of [...s.lines,...s.joins]){
        if(ln.casing!==false)stage(ln,true);
        stage(ln,false);
      }
      for(const layer of layers)for(const {color,width,alpha,estimate,bend,paths} of layer.values()){
        ctx.beginPath();ctx.globalAlpha=alpha;ctx.setLineDash(estimate?[4,4]:[]);
        ctx.lineWidth=width;ctx.strokeStyle=color;
        for(const points of paths)trace(ctx,points,this.layout.style!=null,false,bend);
        ctx.stroke();
      }
      ctx.setLineDash([]);ctx.globalAlpha=1;
      for(const arrow of s.arrows){
        trace(ctx,arrow.points,false);ctx.closePath();ctx.fillStyle=s.T.paper;ctx.fill();ctx.strokeStyle=arrow.color;ctx.lineWidth=1.2;ctx.stroke();
      }
      const stationColor=this.opt.dark?'#edf2f7':'#192128';
      for(const bar of s.bars){
        trace(ctx,bar.points,true,true,9);
        ctx.strokeStyle=s.T.paper;ctx.lineWidth=bar.kind==='nearby'?8:10;ctx.stroke();
        ctx.strokeStyle=stationColor;ctx.lineWidth=bar.kind==='nearby'?5:7;ctx.stroke();
      }
      for(const {p:source,radius,stroke,alpha,selected,hub,arrow,visual} of s.stops){
        if(visual?.duplicate&&!selected)continue;
        const p=visual?.p??source;
        ctx.globalAlpha=alpha;
        if(selected){ctx.beginPath();ctx.arc(...p,radius+4,0,Math.PI*2);ctx.fillStyle=(this.opt.dark?'#ef8060':'#cd492f')+'40';ctx.fill();}
        if(visual){
          ctx.beginPath();ctx.arc(...p,selected?4.2:3.15,0,Math.PI*2);
          ctx.fillStyle=visual.role==='bar'?s.T.paper:stationColor;ctx.fill();
          ctx.strokeStyle=selected?'#db533b':visual.role==='bar'?stationColor:s.T.paper;ctx.lineWidth=1.4;ctx.stroke();continue;
        }
        if(arrow){trace(ctx,boardingTriangle(p,arrow,radius),false);ctx.closePath();}
        else{ctx.beginPath();ctx.arc(...p,radius,0,Math.PI*2);}
        ctx.fillStyle=s.T.paper;ctx.fill();ctx.strokeStyle=selected?'#db533b':stroke;ctx.lineWidth=hub||selected?1.7:1.25;ctx.stroke();
      }
      ctx.globalAlpha=1;ctx.textBaseline='middle';
      for(const l of s.texts)if(l.leader){trace(ctx,l.leader,false);ctx.strokeStyle=s.T.outline;ctx.lineWidth=.65;ctx.stroke();}
      for(const l of s.texts){
        font(ctx,l.font,l.bold);ctx.strokeStyle=s.T.paper;ctx.lineWidth=s.locality?2.5:3.8;
        ctx.fillStyle=s.locality||l.bold?s.T.ink:s.T.muted;
        for(const [i,row] of (l.rows??[l.text]).entries()){
          const y=l.y+i*(l.font+1);ctx.strokeText(row,l.x,y);ctx.fillText(row,l.x,y);
        }
      }
      for(const label of s.badges){
        ctx.save();ctx.translate(label.x,label.y);ctx.rotate(label.r);
        font(ctx,label.size,true);
        for(const t of label.tags){
          ctx.strokeStyle=s.T.paper;ctx.lineWidth=3.3;ctx.strokeText(t.text,t.from,0);
          ctx.fillStyle=t.color;ctx.fillText(t.text,t.from,0);
        }
        ctx.restore();
      }
      if(this.base)this.events.zoom?.(ratio);
      this.events.detail?.({level:s.level,displayed:s.displayed,overview:s.overview,district:s.district,locality:s.locality});
    });
  }
  hit(x,y){
    if(!this.scene)return null;
    const nearby=this.scene.stops.flatMap(s=>{const p=s.visual?.p??s.p,d=Math.hypot(p[0]-x,p[1]-y);return !s.visual?.duplicate&&d<s.radius+6?[{s,d}]:[];}).sort((a,b)=>a.d-b.d);
    if(nearby.length){
      const n=nearby[0].s,group=n.visual?.ids??(n.visual?.role==='opposite'?null:n.group||
        (this.scene.locality?[...new Set(nearby.filter(({s})=>Math.hypot(s.p[0]-n.p[0],s.p[1]-n.p[1])<3).map(({s})=>s.node.id))]:null));
      return {type:'stop',id:n.node.id,group,route:n.route,title:n.visual?.caption??n.caption};
    }
    for(const l of this.scene.texts||[])if(l.box&&l.ids&&x>=l.box[0]&&x<=l.box[2]&&y>=l.box[1]&&y<=l.box[3])
      return {type:'stop',id:l.id,group:l.ids,title:l.name};
    for(const bar of this.scene.bars||[])if(bar.points.some((p,i)=>i&&segmentDistance([x,y],bar.points[i-1],p)<5))
      return {type:'stop',id:bar.id,group:bar.ids,title:bar.caption,nearby:bar.kind==='nearby'};
    for(const label of this.scene.badges){
      const [a,b,c,d]=label.box;if(x<a||x>c||y<b||y>d)continue;
      const px=x-label.x,py=y-label.y,u=px*label.dx+py*label.dy,v=-px*label.dy+py*label.dx;
      if(Math.abs(v)>8.5)continue;
      const tag=label.tags.find(t=>u>=t.from-2&&u<=t.from+t.width+2);
      if(tag)return {type:'route',id:tag.id};
    }
    let best=6,result=null;
    for(const l of this.scene.lines)for(let i=1;i<l.points.length;i++){
      const a=l.points[i-1],b=l.points[i],dx=b[0]-a[0],dy=b[1]-a[1];
      const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1),dist=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
      if(dist<best){best=dist;result=l.route?{type:'route',id:l.route}:{type:'bundle',ids:l.routes};}
    }
    return result;
  }
  bind(){
    const el=this.canvas,at=e=>{const b=el.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top];};
    el.addEventListener('wheel',e=>{if(!this.cam)return;e.preventDefault();this.zoom(Math.exp(-clamp(e.deltaY,-120,120)*.0022),...at(e));},{passive:false});
    el.addEventListener('pointerdown',e=>{
      if(!this.cam||e.button>0)return;
      if(this.touches.size===0)this.dragged=false;else this.dragged=true;
      this.touches.set(e.pointerId,at(e));el.setPointerCapture(e.pointerId);el.classList.add('dragging');
    });
    el.addEventListener('pointermove',e=>{
      if(!this.cam)return;
      const p=at(e),last=this.touches.get(e.pointerId);
      if(!last){el.style.cursor=this.hit(...p)?'pointer':'grab';return;}
      const other=[...this.touches].find(([id])=>id!==e.pointerId)?.[1];
      if(other){
        const before=Math.hypot(other[0]-last[0],other[1]-last[1]),now=Math.hypot(other[0]-p[0],other[1]-p[1]);
        if(before&&now)this.zoom(now/before,(other[0]+p[0])/2,(other[1]+p[1])/2);
      }else{
        const dx=p[0]-last[0],dy=p[1]-last[1];if(Math.abs(dx)+Math.abs(dy)>2)this.dragged=true;
        this.cam.x+=dx;this.cam.y+=dy;this.keepOnMap();this.draw();
      }
      this.touches.set(e.pointerId,p);
    });
    const end=e=>{if(!this.touches.has(e.pointerId))return;
      if(!this.dragged&&e.type==='pointerup'){const point=at(e);if(!this.events.tap?.(...point))this.events.pick?.(this.hit(...point));}
      this.touches.delete(e.pointerId);if(!this.touches.size)el.classList.remove('dragging');
    };
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end);
    el.addEventListener('keydown',e=>{
      if(!this.cam)return;
      if(['+','=','-','0','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))e.preventDefault();
      if(e.key==='+'||e.key==='=')this.zoom(1.25);
      if(e.key==='-')this.zoom(.8);
      if(e.key==='0')this.fit();
      if(e.key.startsWith('Arrow')){this.cam.x+=e.key==='ArrowLeft'?45:e.key==='ArrowRight'?-45:0;this.cam.y+=e.key==='ArrowUp'?45:e.key==='ArrowDown'?-45:0;this.keepOnMap();this.draw();}
    });
  }
  svg(name,fonts=null){
    if(!this.layout||!this.cam)return '';
    const w=this.width||1200,h=this.height||880,pad=86,ctx=this.ctx;
    const camera={...this.cam,ratio:this.base?this.cam.k/this.base.k:1};
    const scene=inkScene(this.layout,{...this.opt,dark:false},w,h,camera,(t,n,b)=>{font(ctx,n,b);return ctx.measureText(t).width;});
    const {T,lines,joins,stops,bars,texts,badges,arrows}=scene;
    const layers=[[],[],[]],ink=[[],[],[]];
    for(const l of [...lines,...joins]){
      const d=pathD(l.points,true,l.bend),dash=l.estimate?' stroke-dasharray="4 4"':'',opacity=' opacity="'+l.alpha+'"';
      if(l.casing!==false)layers[l.top].push('<path d="'+d+'" stroke="'+T.paper+'" stroke-width="'+(l.width+scene.separator)+'"'+dash+opacity+'/>');
      const side=l.side==null?'':' data-track="'+(l.side===0?'main':l.side>0?'forward':'reverse')+'"';
      ink[l.top].push('<path data-routes="'+ent(l.routes.join(' '))+'"'+side+' d="'+d+'" stroke="'+l.color+'" stroke-width="'+l.width+'"'+dash+opacity+'/>');
    }
    const fontRules=fonts?'<style>'+fonts.css+'</style>':'';
    const fontLicense=fonts?'<metadata>'+ent(fonts.license)+'</metadata>':'';
    const paths=layers.map((l,i)=>l.join('')+ink[i].join('')).join('');
    const arrowheads=arrows.map(a=>'<path d="'+pathD(a.points,false)+'Z" fill="'+T.paper+'" stroke="'+a.color+'" stroke-width="1.2" stroke-linejoin="round"/>').join('');
    const stations=bars.map(b=>'<path data-station="'+ent(b.caption)+'" d="'+pathD(b.points,true,9)+'" fill="none" stroke="#192128" stroke-linecap="round" stroke-width="'+(b.kind==='nearby'?5:7)+'"/>').join('');
    const dots=stops.map(s=>{
      const p=s.visual?.p??s.p,arrow=s.arrow&&!s.visual;
      const geometry=arrow?'<path d="'+pathD(boardingTriangle(p,s.arrow,s.radius),false)+'Z"':
        '<circle cx="'+p[0].toFixed(2)+'" cy="'+p[1].toFixed(2)+'" r="'+(s.visual?3.15:s.radius)+'"';
      const id=ent((s.group?s.group.flatMap(i=>this.layout.stops[i].stopIds):s.node.stopIds).join(' ')),route=s.route?' data-route="'+ent(s.route)+'"':'';
      return geometry+' data-stop="'+id+'"'+route+' fill="'+(s.visual?.role==='opposite'?'#192128':T.paper)+'" stroke="'+
        (s.visual?s.visual.role==='bar'?'#192128':T.paper:s.stroke)+'" stroke-width="'+(s.hub?1.7:1.25)+'" opacity="'+
        (s.visual?.duplicate?0:s.alpha)+'"><title>'+ent(s.caption||s.node.name)+'</title></'+(arrow?'path':'circle')+'>';
    }).join('');
    const captions=texts.map(l=>(l.leader?'<path d="'+pathD(l.leader,false)+'" fill="none" stroke="'+T.outline+'" stroke-width=".65"/>':'')+
      (l.rows??[l.text]).map((row,i)=>'<text x="'+l.x.toFixed(2)+'" y="'+(l.y+i*(l.font+1)).toFixed(2)+'" fill="'+T.ink+'" font-size="'+l.font+'" font-weight="'+(l.bold?700:400)+'" stroke="'+T.paper+'" stroke-width="2.5" paint-order="stroke">'+ent(row)+'</text>').join('')).join('');
    const tags=badges.map(label=>'<g transform="translate('+label.x.toFixed(2)+' '+label.y.toFixed(2)+') rotate('+(label.r*180/Math.PI).toFixed(1)+')" font-size="'+label.size+'" font-weight="700">'+
      label.tags.map(t=>'<text data-route="'+ent(t.id)+'" x="'+t.from.toFixed(2)+'" y="0" fill="'+t.color+'" stroke="'+T.paper+'" stroke-width="3.3" paint-order="stroke">'+ent(t.text)+'</text>').join('')+'</g>').join('');
    const grid=scene.grid?'<g fill="none" stroke="'+T.grid+'">'+scene.grid.vertical.map(([x,m])=>'<path d="M'+x.toFixed(2)+' 0V'+h+'" opacity="'+(m?.91:.54)+'"/>').join('')+
      scene.grid.horizontal.map(([y,m])=>'<path d="M0 '+y.toFixed(2)+'H'+w+'" opacity="'+(m?.91:.54)+'"/>').join('')+'</g>':'';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+(h+pad)+'" viewBox="0 0 '+w+' '+(h+pad)+'"><title>'+ent(name)+' · Arteri schematic</title><desc>Transit diagram generated from GTFS. Schematically grouped stops are not necessarily transfers.</desc>'+fontLicense+'<rect width="100%" height="100%" fill="'+T.paper+'"/><defs>'+fontRules+'<clipPath id="view"><rect width="'+w+'" height="'+h+'"/></clipPath></defs><g font-family="PT Sans, Arial, sans-serif" dominant-baseline="central"><text x="24" y="30" fill="'+T.ink+'" font-size="24" font-weight="700">'+ent(name)+'</text><text x="24" y="58" fill="'+T.muted+'" font-size="14">Arteri · '+(scene.mode==='compact'?'Compact':'Detailed')+' schematic · Not to scale</text><g transform="translate(0,'+pad+')" clip-path="url(#view)">'+grid+'<g fill="none" stroke-linecap="round" stroke-linejoin="round">'+paths+'</g>'+arrowheads+stations+dots+captions+tags+'</g></g></svg>';
  }
}
