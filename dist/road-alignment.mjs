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
export async function alignedDisplayLine(geometry,routeCode,registry){
  const raw=geometry.coords;
  if(!geometry.source||!raw||!routeCode)return null;
  const entries=(await (registry??loadCatalog())).filter(p=>p.routeCode===routeCode&&p.pointCount===raw.length);
  if(!entries.length)return null;
  const digest=await sha256(shapeIdentity(raw));
  const p=entries.find(p=>p.shapeDigest===digest);
  if(!p||!Number.isSafeInteger(p.start)||!Number.isSafeInteger(p.end)||p.start<0||p.end>raw.length||p.end-p.start<2
    ||!Array.isArray(p.coordinates)||p.coordinates.length<2)return null;
  // Reject a disconnected join even when an entry points to the correct input.
  const metres=(a,b)=>Math.hypot((a[0]-b[0])*111320*Math.cos(a[1]*Math.PI/180),(a[1]-b[1])*111320);
  const valid=p.coordinates.every(q=>q.length===2&&q.every(Number.isFinite));
  if(!valid||metres(raw[p.start],p.coordinates[0])>5||metres(raw[p.end-1],p.coordinates.at(-1))>5)return null;
  return [...raw.slice(0,p.start),...p.coordinates,...raw.slice(p.end)];
}
