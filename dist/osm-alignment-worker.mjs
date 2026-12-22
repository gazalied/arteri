import {VERSION,matchJob} from './auto-alignment.mjs';
import {makeGraphProvider,unpackGraph} from './osm-graph.mjs';
import {readRegionalPBF} from './osm-pbf.mjs';
let priority=null,active=false;
const base=new URL('./osm-graph/',import.meta.url);
let dbPromise;
function db(){
 if(!dbPromise)dbPromise=new Promise(resolve=>{
  try{const r=indexedDB.open('arteri-osm-display',1);
   r.onupgradeneeded=()=>r.result.createObjectStore('matches');
   r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>resolve(null);
  }catch{resolve(null);}
 });return dbPromise;
}
async function stored(key,value){
 const d=await db();if(!d)return null;
 return new Promise(resolve=>{
  try{const tx=d.transaction('matches',value===undefined?'readonly':'readwrite'),s=tx.objectStore('matches');
   const r=value===undefined?s.get(key):s.put(value,key);tx.oncomplete=()=>resolve(r.result);tx.onerror=tx.onabort=()=>resolve(null);
  }catch{resolve(null);}
 });
}
async function trimCache(){
 const d=await db();if(!d)return;
 await new Promise(resolve=>{try{
   const tx=d.transaction('matches','readwrite'),store=tx.objectStore('matches'),count=store.count();
   count.onsuccess=()=>{if(count.result>2200)store.clear();};
   tx.oncomplete=tx.onerror=tx.onabort=()=>resolve();
 }catch{resolve();}});
}
async function cacheKey(job,version){
 if(!globalThis.crypto?.subtle)return null;
 const raw=JSON.stringify([VERSION,version,job.profile,job.coords,job.sequences]);
 const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
 return Array.from(h,n=>n.toString(16).padStart(2,'0')).join('');
}
async function staticData(url,cacheFirst=false){
 let cache;try{cache=await caches.open('arteri-osm-graph-v1');}catch{}
 if(cacheFirst&&cache){const saved=await cache.match(url);if(saved)return saved;}
 try{const result=await fetch(url);if(result.ok&&cache)await cache.put(url,result.clone()).catch(()=>{});if(result.ok)return result;const saved=await cache?.match(url);return saved||result;}
 catch(e){const saved=await cache?.match(url);if(saved)return saved;throw e;}
}
async function packs(){
 const r=await staticData(new URL('catalog.json',base).href);if(!r.ok)return [];
 const catalog=await r.json();const out=[];
 for(const name of catalog.packs||[]){
  if(!/^[a-z0-9_-]+$/.test(name))continue;
  const url=new URL(name+'/',base),r=await staticData(new URL('manifest.json',url).href);if(!r.ok)continue;
  const p=await r.json();if(p.format==='arteri-osm-tiles-v1'&&p.step===.05&&Array.isArray(p.tiles))out.push({...p,base:url.href});
 }return out;
}
async function getTile(p,key){
 const url=new URL(key,p.base);url.searchParams.set('v',p.version);const r=await staticData(url.href,true);if(!r.ok)throw Error('OSM tile unavailable');
 return unpackGraph(await r.text());
}
function score(job){
 if(!priority)return job.i;
 let d=Infinity;for(let i=0;i<job.coords.length;i+=Math.max(1,Math.floor(job.coords.length/30))){
  const p=job.coords[i];d=Math.min(d,Math.hypot(p[0]-priority[0],p[1]-priority[1]));
 }return d;
}
self.onmessage=async({data})=>{
 if(data.type==='priority'){priority=data.center;return;}
 if(data.type!=='start'||active)return;active=true;
 try{
  let published=[];try{published=await packs();}catch{/* imported graph still works */}
  let local=data.local?.graph;
  if(data.local?.pbf)local=await readRegionalPBF(data.local.pbf,data.jobs);
  if(!local&&!published.length){postMessage({type:'status',summary:{state:'unavailable',done:0,total:data.jobs.length,matched:0}});return;}
  const version=published.map(p=>p.version).join('|')+'|'+(data.local?.id||'');
  const provider=makeGraphProvider(published,getTile,local);
  await trimCache();
  const jobs=data.jobs.slice();let done=0,matched=0,partial=0,failures=0,acceptedM=0,totalM=0,cacheHits=0;
  const summary=state=>({state,total:data.jobs.length,done,matched,partial,failures,acceptedM,totalM,cacheHits});
  postMessage({type:'status',summary:summary('matching')});
  while(jobs.length){
   // Reprioritize after each shape using the current camera, not device GPS.
   if(priority)jobs.sort((a,b)=>score(a)-score(b));
   const j=jobs.shift();let result=null;
   try{
    const key=await cacheKey(j,version);
    if(key)result=await stored(key);
    if(result)cacheHits++;
    else{
     result=await matchJob(j,provider);
     if(key)await stored(key,result);
    }
    if(result.patches?.length){
     matched++;if(result.acceptedM<result.totalM-.25)partial++;
     postMessage({type:'patch',i:j.i,patches:result.patches});
    }
    acceptedM+=result.acceptedM||0;totalM+=result.totalM||0;
   }catch{failures++;}
   done++;
   if(done%5===0||done===data.jobs.length)postMessage({type:'status',summary:summary('matching')});
   await new Promise(r=>setTimeout(r,0));
  }
  postMessage({type:'status',summary:summary('done')});
 }catch(e){postMessage({type:'status',summary:{state:'error',message:String(e?.message||e)}});}
 finally{active=false;}
};
