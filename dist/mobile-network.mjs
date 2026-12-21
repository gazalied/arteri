// These groups are presentation only. A station is not an additional boarding
// call; all decisions below retain the original, source-qualified stop IDs.
export function stationIndex(feed){
  const parents=new Map((feed.groups||[]).map(p=>[p.id,p])),byStop=new Map(),places=new Map(),byId=new Map(feed.stops.map(s=>[s.id,s]));
  for(const stop of feed.stops){
    const parent=stop.parent&&parents.get(stop.parent);
    const key=JSON.stringify(parent?['station',parent.id]:['stop',stop.id]);
    let place=places.get(key);
    if(!place)places.set(key,place={id:key,name:parent?.name||stop.name,xy:parent?.xy||stop.xy,stops:[],routes:new Set(),stationTransfers:parent?.stationTransfers||[]});
    place.stops.push(stop.id);
    for(const route of stop.routes)place.routes.add(route);
    byStop.set(stop.id,place);
  }
  for(const place of places.values()){
    const center=place.xy||byId.get(place.stops[0]).xy;
    const distance=s=>center&&s.xy?(s.xy[0]-center[0])**2*Math.cos(center[1]*Math.PI/180)**2+(s.xy[1]-center[1])**2:Infinity;
    const anchor=place.stops.map(id=>byId.get(id)).reduce((a,b)=>distance(b)<distance(a)?b:a);
    place.xy=anchor.xy; // Pin a real boarding point, not an invented midpoint.
  }
  return {places,byStop};
}
export function patternGroups(patterns,name,station=id=>id){
  const groups=new Map();
  for(const p of patterns){
    const first=p.stops[0],last=p.stops.at(-1),from=station(first),to=station(last);
    const loop=Boolean(first&&last&&from===to&&p.stops.length>2);
    const mid=p.stops[Math.floor((p.stops.length-1)/2)];
    const direction=p.directions?.length===1?p.directions[0]:'';
    // A short turn is not a variant of a trip to a different destination.
    const key=JSON.stringify(loop?['loop',from,direction]:['end',to]);
    let item=groups.get(key);
    if(!item)groups.set(key,item={key,from,to,loop,direction,title:loop?'Memutar dari '+name(first):'Ke '+(name(last)||p.head||'tujuan'),patterns:[]});
    item.patterns.push(p);
    if(loop&&!item.loopPoint)item.loopPoint=name(mid);
  }
  const rows=[...groups.values()];
  const counts=new Map();
  for(const g of rows)counts.set(g.title,(counts.get(g.title)||0)+1);
  for(const g of rows)if(counts.get(g.title)>1){
    const origin=g.patterns[0].stops[0], destination=g.patterns[0].stops.at(-1);
    g.title+=g.loop&&g.direction!==''?' · arah '+(g.direction==='0'?'1':g.direction==='1'?'2':g.direction)
      :g.loop?' · '+(g.loopPoint||origin):' · '+destination;
  }
  return rows;
}
export function variantName(p,group,name,keyForStop=id=>id){
  const stops=new Set(group.patterns.filter(q=>q!==p).flatMap(q=>q.stops.map(keyForStop)));
  const unique=p.stops.slice(1,-1).filter(id=>!stops.has(keyForStop(id)));
  // Never label a theoretical turnaround as an observed layover; use an actual
  // stop from this ordered call sequence.
  const via=unique.length?unique[Math.floor(unique.length/2)]:p.stops[Math.floor((p.stops.length-1)/2)];
  return name(via)||p.head||'Jalur';
}
export function serviceAt(patterns,stopIds){
  const ids=new Set(stopIds),options=[];
  for(const p of patterns)for(const [i,id] of p.stops.entries())if(ids.has(id)){
    options.push({pattern:p,id,board:i<p.stops.length-1&&String(p.access?.[i]||'00')[0]!=='1'});
  }
  return options;
}
