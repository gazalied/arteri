import {occupiedInk, segments, segmentContact} from '../src/cartography/junction-connectors.mjs';

// Distinct displayed ribbons are compared in CSS pixels. Shared service
// membership is excluded, and sampling duplicates are coalesced by pair
// and position. Topological necessity is a separate, manual judgment.
export function finalInkAudit(scene, width, height, capture = false) {
  const lines = [...scene.lines.map(line=>({...line,kind:'ribbon'})), ...scene.joins.map(line=>({...line,kind:'connector'}))];
  const ids = new Map(lines.map((line,i)=>[line,i]));
  const lookup=occupiedInk(lines,scene.separator,width,height);
  const crosses=new Set(),shallow=new Set(),envelopes=new Set(),events=[],stationEvents=[];
  const crossingsByAngle=[0,0,0,0];
  let connectorCrossings=0,offsetCrossings=0;
  for(const [i,line] of lines.entries()){
    if(line.alpha<.5)continue;
    const radius=(line.width+(line.casing===false?0:scene.separator))/2;
    for(const {a,b,box} of segments(line.points,radius)){
      if(box[0]>width||box[2]<0||box[1]>height||box[3]<0)continue;
      for(const part of lookup(box)){
        const other=part.line,j=ids.get(other);
        if(j>=i||other.routes.some(route=>line.routes.includes(route))||
          box[0]>part.box[2]||box[2]<part.box[0]||box[1]>part.box[3]||box[3]<part.box[1])continue;
        const m=segmentContact(a,b,part.a,part.b);
        if(!m||m.distance>=radius+part.radius)continue;
        const pair=i+':'+j;
        const angle=Math.asin(Math.min(1,m.sine))*180/Math.PI;
        const mid=[(a[0]+b[0]+part.a[0]+part.b[0])/4,(a[1]+b[1]+part.a[1]+part.b[1])/4];
        if(inside(mid)&&angle<15&&Math.min(m.len,m.other)>1.5)shallow.add(pair);
        if(inside(mid))envelopes.add(pair);
        if(!m.crossing||!inside(m.crossing)||angle<.1)continue;
        const key=pair+':'+m.crossing.map(x=>Math.round(x/2)).join(':');
        if(crosses.has(key))continue;
        // A join and its own lane commonly end at the same point. Two
        // unrelated endpoints on the same graph node are a port conflict,
        // counted as clearance rather than as a proven crossing.
        const atEnd=(p,points)=>[points[0],points.at(-1)].some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<.35);
        if(atEnd(m.crossing,line.points)&&atEnd(m.crossing,other.points))continue;
        crosses.add(key);
        crossingsByAngle[angle<15?0:angle<30?1:angle<60?2:3]++;
        const connector=line.kind==='connector'||other.kind==='connector';
        if(connector)connectorCrossings++;else offsetCrossings++;
        if(capture)events.push({at:m.crossing,angle:Math.round(angle*10)/10,connector,
          lines:[line,other].map(l=>({kind:l.kind,segment:l.segment,routes:l.routes,nodes:[l.nodeA,l.nodeB],movement:l.audit}))});
      }
    }
  }
  for(const symbol of scene.stations??[]){
    for(const part of lookup(symbol.box)){
      if(part.line.routes.some(id=>symbol.services.includes(id)))continue;
      const [l,t,r,b]=symbol.box;
      const ring=[[l,t],[r,t],[r,b],[l,b],[l,t]];
      if([part.a,part.b].some(([x,y])=>x>l&&x<r&&y>t&&y<b)||
        ring.some((p,i)=>i&&segmentContact(ring[i-1],p,part.a,part.b)?.crossing))
        stationEvents.push({station:symbol.id,segment:part.line.segment,routes:part.line.routes});
    }
  }
  return {crossings:crosses.size,connectorCrossings,offsetCrossings,crossingsByAngle,
    envelopePairs:envelopes.size,shallowEnvelopePairs:shallow.size,unrelatedStationContacts:stationEvents.length,
    ...(capture?{events,stationEvents}:null)};
  function inside(p){return p[0]>=0&&p[1]>=0&&p[0]<width&&p[1]<height;}
}
