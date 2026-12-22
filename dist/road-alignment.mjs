import {transitMode} from './transit-mode.mjs';
import {composePatches} from './auto-alignment.mjs';
// Verified OSM display corrections are separate from the owning GTFS model.
// A change anywhere in the ordered source shape prevents a patch from applying.
export function shapeIdentity(coords){
  return coords.map(p=>p.map(v=>Math.round(v*1e7)).join(',')).join(',');
}

let catalog;
function loadCatalog(){
  if(!catalog)catalog=fetch(new URL('./road-alignments.json',import.meta.url))
    .then(r=>r.ok?r.json():[]).catch(()=>[]);
  return catalog;
}
async function sha256(value){
  if(!globalThis.crypto?.subtle)return '';
  const bytes=new TextEncoder().encode(value);
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export async function reviewedPatches(geometry,routeCode,registry,routeType){
  const raw=geometry.coords;
  if(!geometry.source||!raw||!routeCode)return [];
  const entries=(registry?await registry:[...localAlignments,...await loadCatalog()]).filter(p=>p.routeCode===routeCode&&p.pointCount===raw.length&&(!p.mode||p.mode===transitMode(routeType).mode));
  if(!entries.length)return [];
  const digest=await sha256(shapeIdentity(raw));
  const out=[];
  for(const p of entries){
    if(p.shapeDigest!==digest||!composePatches(raw,[p])||out.some(q=>p.start<q.end-1&&q.start<p.end-1))continue;
    out.push(p);
  }
  return out;
}
export async function alignedDisplayLine(geometry,routeCode,registry,routeType){
  const p=await reviewedPatches(geometry,routeCode,registry,routeType);
  return composePatches(geometry.coords,p);
}
const overlap=(p,q)=>p.start<q.end-1&&q.start<p.end-1;
function distanceToLine(point,line){
  let best=Infinity;
  const sx=111320*Math.cos(point[1]*Math.PI/180),sy=111320;
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*sy,x=(point[0]-a[0])*sx,y=(point[1]-a[1])*sy;
    const den=dx*dx+dy*dy,t=den?Math.min(1,Math.max(0,(x*dx+y*dy)/den)):0;
    best=Math.min(best,Math.hypot(x-dx*t,y-dy*t));
  }return best;
}
// Reviewed segments keep precedence unless the automatic match covers them
// and independently agrees with their geometry.
export function mergeDisplayPatches(raw,reviewed,automatic){
  const keep=reviewed.filter(r=>!automatic.some(a=>a.start<=r.start&&a.end>=r.end&&r.coordinates.every(p=>distanceToLine(p,a.coordinates)<=4)));
  return composePatches(raw,[...keep,...automatic.filter(a=>!keep.some(r=>overlap(a,r)))],12);
}

let localAlignments=[];
export const localAlignmentCount=()=>localAlignments.length;

export function replaceLocalAlignments(entries){
  if(!Array.isArray(entries)||entries.length>256)throw Error('Pilih JSON penyelarasan OSM dengan maksimal 256 segmen.');
  for(const p of entries){
    if(!p||typeof p.routeCode!=='string'||!p.routeCode||p.routeCode.length>120||p.mode!=null&&!['bus','rail'].includes(p.mode)||!/^[0-9a-f]{64}$/.test(p.shapeDigest||'')
      ||!Number.isSafeInteger(p.pointCount)||p.pointCount<2||!Number.isSafeInteger(p.start)||!Number.isSafeInteger(p.end)
      ||p.start<0||p.end>p.pointCount||p.end-p.start<2||!Array.isArray(p.coordinates)
      ||p.coordinates.length<2||p.coordinates.length>12000
      ||!p.coordinates.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite)&&Math.abs(q[0])<=180&&Math.abs(q[1])<85))
      throw Error('Isi JSON penyelarasan OSM tidak valid.');
  }
  localAlignments=entries;
}
