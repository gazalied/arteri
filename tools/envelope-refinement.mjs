import {lanePlan, lanePoints} from '../src/cartography/lane-ink.mjs';
import {strokeStyle} from '../src/cartography/cartographic-style.mjs';
import {occupiedInk, segmentContact, segments} from '../src/cartography/junction-connectors.mjs';
import {finalInkAudit} from './final-ink-audit.mjs';

const delta = (a, b) => [b[0] - a[0], b[1] - a[1]];
const length = (a, b) => Math.hypot(...delta(a, b));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const inside = (p, box) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3];
const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const bounds = points => points.reduce(([l, t, r, b], [x, y]) =>
  [Math.min(x, l), Math.min(y, t), Math.max(x, r), Math.max(y, b)], [Infinity, Infinity, -Infinity, -Infinity]);
const extend = (box, pad) => [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
const radius = (line, separator) => (line.width + (line.casing === false ? 0 : separator)) / 2;

// Stable IDs for fixed-pair comparisons. Polylines can gain or lose
// sampled points during a turn without changing the ribbon's identity.
export const ribbonIdentity = line => JSON.stringify([line.segment, line.routes]);
export const conflictIdentity = lines => JSON.stringify(lines.map(ribbonIdentity).sort());
export const movementIdentity = line => JSON.stringify([line.routes, line.audit?.node, line.audit?.arcs]);

export function occupiedInterval(slots, lines, gap, separator) {
  return slots.reduce(([low, high], slot, i) => {
    const at = slot * gap, half = radius(lines[i], separator);
    return [Math.min(low, at - half), Math.max(high, at + half)];
  }, [Infinity, -Infinity]);
}

export function lateralOrder(center, lines, slots, pitch) {
  const sections = [];
  for (let i = 1; i < center.length; i++) {
    const [a, b] = [center[i - 1], center[i]], size = length(a, b);
    if (size < 1) continue;
    const axis = delta(a, b).map(v => v / size);
    for (const f of [.02, .15, .35, .5, .65, .85, .98]) {
      const p = a.map((v, d) => v + (b[d] - v) * f);
      const offsets = lines.map(({points}) => {
        const samples = new Map();
        for (let j = 1; j < points.length; j++) {
          const v = delta(p, points[j - 1]), w = delta(p, points[j]), lo = dot(v, axis), hi = dot(w, axis);
          if (lo === hi || lo * hi > 0) continue;
          const t = lo / (lo - hi);
          const offset = -(v[0] + (w[0] - v[0]) * t) * axis[1] + (v[1] + (w[1] - v[1]) * t) * axis[0];
          if (Math.abs(offset) <= pitch * (2 + Math.max(...slots.map(Math.abs))))
            samples.set(Math.round(offset * 100), offset);
        }
        return samples.size === 1 ? Math.round(samples.values().next().value * 100) / 100 : null;
      });
      sections.push({leg:i - 1, fraction:f, offsets,
        inverted:offsets.some((a,i) => a !== null && offsets.some((b,j) =>
          j < i && b !== null && (slots[i] - slots[j]) * (a - b) < -.15))});
    }
  }
  return sections;
}

function localLayout(layout, ids) {
  const global = [...ids].sort((a,b) => a-b);
  const index = new Map(global.map((id,i) => [id,i]));
  const corridors = global.map(id => layout.corridors[id]);
  const arcs = {};
  for (const [pattern, walk] of Object.entries(layout.patternPaths)) {
    const mapped = walk.map(arc => {
      const i = index.get(Math.abs(arc)-1);
      return i === undefined ? 0 : Math.sign(arc) * (i+1);
    });
    if (mapped.some(Boolean)) arcs[pattern] = mapped;
  }
  return {global,index,layout:{...layout,corridors, patternPaths:arcs,
    laneSlots:{detailed:global.map(id=>layout.laneSlots.detailed[id])}}};
}

function conflictScore(lines, stationary, area, width, height, separator) {
  const active = new Set(lines);
  const lookup = occupiedInk([...lines, ...stationary], separator, width, height);
  const crossed = new Set(), inversions = new Set(), shallow = new Set(), contacts = new Set();
  let depth = 0;
  for (const line of lines) {
    const who = ribbonIdentity(line), half = radius(line, separator);
    for (const part of segments(line.points, half)) for (const other of lookup(part.box)) {
      const peer = other.line;
      if (line === peer || (active.has(peer) && who > ribbonIdentity(peer)) ||
        peer.routes.some(route => line.routes.includes(route)) || !overlaps(part.box, other.box)) continue;
      const hit = segmentContact(part.a, part.b, other.a, other.b);
      if (!hit || hit.distance >= half + other.radius) continue;
      const pair = conflictIdentity([line,peer]);
      const at = hit.crossing || [(part.a[0] + part.b[0] + other.a[0] + other.b[0]) / 4,
        (part.a[1] + part.b[1] + other.a[1] + other.b[1]) / 4];
      if (!inside(at,area)) continue;
      contacts.add(pair);
      if (hit.sine < .259 && Math.min(hit.len,hit.other)>1.5) {
        shallow.add(pair);
        depth += (1-hit.distance/(half+other.radius))*Math.min(hit.len,hit.other,half+other.radius);
      }
      if (!hit.crossing || hit.sine < .00175) continue;
      const atEnd = line => [line.points[0],line.points.at(-1)].some(p => length(p,at) < .35);
      if (atEnd(line) && atEnd(peer)) continue;
      crossed.add(pair+':'+at.map(n=>Math.round(n/2)).join(','));
      if (line.segment === peer.segment) inversions.add(pair);
    }
  }
  return {crossings:crossed.size,inversions:inversions.size,shallow:shallow.size,contacts:contacts.size,depth};
}

function buildRegions(events, frame, pitch) {
  // Seed local supports from pre-connector crossings only. Acute contacts
  // and same-corridor inversions take priority over transverse crossings
  // whose operational cause cannot be established from their ink alone.
  const cell = pitch*11, bins = new Map();
  for (const event of events) {
    if (!inside(event.at,frame)) continue;
    const [x,y] = event.at.map(v=>Math.floor(v/cell));
    const id = x+':'+y;
    if (!bins.has(id)) bins.set(id,{x,y,events:[],weight:0});
    const bin = bins.get(id);
    bin.events.push(event);
    bin.weight += event.lines[0].segment === event.lines[1].segment ? 2 : event.angle < 30 ? 1 : .2;
  }
  const chosen = [];
  for (const bin of [...bins.values()].sort((a,b)=>b.weight-a.weight||a.y-b.y||a.x-b.x)) {
    if (chosen.length === 7 || bin.weight < 2) break;
    const at=[(bin.x+.5)*cell,(bin.y+.5)*cell];
    if (chosen.some(r=>length(r.at,at)<cell*.95)) continue;
    chosen.push({...bin,at,box:extend([...at,...at],cell*1.42)});
  }
  return chosen;
}

function eligibleControls(corridors, screen, anchors, region, attached, area, pitch) {
  const variables = new Map(),halo=extend(region.box,pitch*8);
  for (const [id,road] of corridors.entries()) for (const [k,p] of road.points.entries()) {
    if (!inside(screen(p),region.box)) continue;
    const last = road.points.length-1, node = k===0?road.a:k===last?road.b:null;
    // Keep boarding centers fixed. A nearby internal control may adjust
    // its approach while the node and source boarding position stay put.
    const near = [];
    if (k <= 1) near.push(road.a);
    if (k >= last-1) near.push(road.b);
    const refs = node === null ? [[id,k]] : attached.get(node).map(j=>[j,corridors[j].a===node?0:corridors[j].points.length-1]);
    for (const [j,h] of refs) {
      const r=corridors[j], l=r.points.length-1;
      if (h<=1) near.push(r.a);
      if (h>=l-1) near.push(r.b);
    }
    const affected = new Set(refs.map(([j])=>j));
    for (const n of near) for (const j of attached.get(n)) affected.add(j);
    if (anchors.has(node) || [...affected].some(j=>!corridors[j].points.every(p=>{
      const xy=screen(p);
      return inside(xy,halo)&&inside(xy,extend(area,-pitch*4));
    }))) continue;
    const key=node===null?'point:'+id+':'+k:'node:'+node;
    if (!variables.has(key)) variables.set(key,{key,refs,affected,at:screen(p)});
  }
  return [...variables.values()].map(v=>({...v,weight:region.events.reduce((n,e)=>
    n+(e.lines.some(l=>v.affected.has(l.segment))?1/(1+length(v.at,e.at)/30):0),0)}))
    .filter(v=>v.weight>0).sort((a,b)=>b.weight-a.weight||a.key.localeCompare(b.key)).slice(0,9);
}

export function turnAngle(from,to,a,b){
  const lead=a>0?delta(from.at(-2),from.at(-1)):delta(from[1],from[0]);
  const exit=b>0?delta(to[0],to[1]):delta(to.at(-1),to.at(-2));
  return Math.atan2(Math.abs(lead[0]*exit[1]-lead[1]*exit[0]),dot(lead,exit))*180/Math.PI;
}

function carriedThrough(layout) {
  const distinct=new Set(), pairs=new Map();
  for (const walk of Object.values(layout.patternPaths)) for (let i=1;i<walk.length;i++) {
    const a=walk[i-1],b=walk[i],j=Math.abs(a)-1,k=Math.abs(b)-1,key=a+':'+b;
    if (distinct.has(key)) continue;
    distinct.add(key);
    const angle=turnAngle(layout.corridors[j].points,layout.corridors[k].points,a,b);
    if (angle>25) continue;
    const move={a,b,j,k,angle};
    for(const corridor of [j,k]){
      if(!pairs.has(corridor))pairs.set(corridor,[]);
      pairs.get(corridor).push(move);
    }
  }
  return pairs;
}

function isValid(original,changed) {
  for (const [i,p] of changed.entries()) {
    if (!i) continue;
    const a=delta(original[i-1],original[i]), b=delta(changed[i-1],p);
    // Prevent reversals, collapsed approaches and newly sharp trunk bends.
    if (Math.hypot(...b) < Math.min(.10,Math.hypot(...a)*.65) ||
      dot(a,b) < .8*Math.hypot(...a)*Math.hypot(...b)) return false;
  }
  return true;
}

// Offline development treatment. The caller supplies the evaluated scene
// and a padded viewport, just as for the envelope audit. Nothing here runs
// in a render or pan callback. The returned layout keeps the frozen slots.
export function refineEnvelopes(layout, scene, camera, width, height, frame) {
  const then = performance.now();
  const {gap}=strokeStyle(camera.k,false);
  const screen = ([x,y]) => [x*camera.k+camera.x,y*camera.k+camera.y];
  const attached=new Map(), anchors=new Set(layout.stops.flatMap(s=>s.stations.map(p=>p.node)));
  layout.corridors.forEach((road,i)=>[road.a,road.b].forEach(n=>{
    if(!attached.has(n))attached.set(n,[]);
    attached.get(n).push(i);
  }));
  const sourceLines = scene.lines;
  const audit = finalInkAudit({...scene,joins:[],stations:[]},width,height,true);
  const regions = buildRegions(audit.events,frame,gap);
  const relevant=new Set(sourceLines.map(l=>l.segment));
  for (const i of [...relevant]) for (const n of [layout.corridors[i].a,layout.corridors[i].b]) {
    for (const j of attached.get(n)) relevant.add(j);
  }
  const local=localLayout(layout,relevant), localOriginal=local.layout.corridors.slice();
  const corridors=layout.corridors.slice(), lines=sourceLines.slice(),through=carriedThrough(layout);
  const indices = new Map();
  for (const [i,line] of sourceLines.entries()) {
    if (!indices.has(line.segment)) indices.set(line.segment,[]);
    indices.get(line.segment).push(i);
  }
  const area=[0,0,width,height], frozen=lanePlan(local.layout,'detailed',true);
  const evaluations=[], touched=new Set();
  let trials=0,maxDisplacement=0,totalDisplacement=0;
  // Verify the cropped lane plan contains the exact complete node arms
  // and every consecutive pattern arc needed by the initial visible ink.
  for (const line of sourceLines) {
    const i=local.index.get(line.segment);
    const points=lanePoints(frozen,i,line.routes[0],localOriginal[i].points.map(screen),gap);
    if (points.length !== line.points.length || points.some((p,j)=>length(p,line.points[j])>1e-6))
      throw Error('Refinement crop changed the original ribbon '+line.segment);
  }
  for (const region of regions) {
    const variables=eligibleControls(corridors,screen,anchors,region,attached,area,gap)
      .filter(v=>[...v.affected].every(j=>local.index.has(j)));
    const guard=extend(region.box,gap*16);
    const record={box:region.box,guard,controls:variables.length,seedCrossings:region.events.length,accepted:[]};
    evaluations.push(record);
    for (const variable of variables) {
      const changed=new Set(variable.refs.map(([j])=>j));
      const protectedTurns=[...new Set([...changed].flatMap(j=>through.get(j)||[]))];
      const recalculated=[...variable.affected].flatMap(j=>indices.get(j)||[]);
      const fading=new Set(recalculated);
      if (!recalculated.length||recalculated.some(i=>!overlaps(bounds(lines[i].points),region.box))) continue;
      const stationary=lines.filter((_,i)=>!fading.has(i));
      const before=conflictScore(recalculated.map(i=>lines[i]),stationary,area,width,height,scene.separator);
      if (!before.crossings && !before.shallow) continue;
      let best=before,selected;
      const variants=variable.refs.map(([j,k])=>({j,k,road:corridors[j]}));
      const directions = [[1,0],[0,1],[-1,0],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]];
      for (const step of [gap*1.3,gap*2.6]) for (const vector of directions) {
        trials++;
        const shift=vector.map(n=>n*step/camera.k);
        const proposal=new Map();
        for (const {j,k,road} of variants) {
          if (!proposal.has(j)) proposal.set(j,{...road,points:road.points.slice()});
          proposal.get(j).points[k]=road.points[k].map((x,d)=>x+shift[d]);
        }
        if ([...proposal].some(([j,road])=>!isValid(layout.corridors[j].points,road.points)||
          road.points.some((p,i)=>length(p,layout.corridors[j].points[i])*camera.k>gap*3.25))) continue;
        const get=j=>(proposal.get(j)??corridors[j]).points;
        if(protectedTurns.some(({a,b,j,k,angle})=>
          turnAngle(get(j),get(k),a,b)>Math.max(20,angle+8))) continue;
        const arr=local.layout.corridors.slice();
        for (const [j,road] of proposal) arr[local.index.get(j)]=road;
        const plan=lanePlan({...local.layout,corridors:arr},'detailed',true);
        const ink=recalculated.map(i=>{
          const l=lines[i],j=local.index.get(l.segment);
          return {...l,points:lanePoints(plan,j,l.routes[0],arr[j].points.map(screen),gap)};
        });
        if (ink.some((l,i)=>[...l.points,...lines[recalculated[i]].points].some(p=>!inside(p,guard)))) continue;
        const score=conflictScore(ink,stationary,area,width,height,scene.separator);
        if (score.crossings>before.crossings||score.inversions>before.inversions||score.shallow>before.shallow+1) continue;
        const better=score.crossings<best.crossings||
          score.crossings===best.crossings&&score.inversions<best.inversions||
          score.crossings===best.crossings&&score.inversions===best.inversions&&score.shallow<best.shallow||
          score.crossings===best.crossings&&score.inversions===best.inversions&&score.shallow===best.shallow&&
            score.contacts<=best.contacts&&score.depth<best.depth-gap*.5;
        if (better) { best=score;selected={proposal,ink,step}; }
      }
      if (!selected) continue;
      for (const [j,road] of selected.proposal) {
        corridors[j]=road;
        local.layout.corridors[local.index.get(j)]=road;
        touched.add(j);
      }
      recalculated.forEach((i,k)=>lines[i]=selected.ink[k]);
      for (const [j,k] of variable.refs)
        maxDisplacement=Math.max(maxDisplacement,length(corridors[j].points[k],layout.corridors[j].points[k])*camera.k);
      totalDisplacement+=selected.step;
      record.accepted.push({control:variable.key,changed:[...changed],influenced:[...variable.affected],stepPx:selected.step,before,after:best});
    }
  }
  return {layout:{...layout,corridors},lines,diagnostic:{trials,regions:evaluations,
    adjustedCorridors:touched.size,maxDisplacement,totalDisplacement,solverMs:performance.now()-then}};
}
