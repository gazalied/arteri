import {cellsFor,indexGraph,selectGraph} from './auto-alignment.mjs';
export const PACK_STEP=.05;
const scale=1e7;
export function decodeGraph(data){
 if(!Array.isArray(data?.tags)||!Array.isArray(data?.edges))throw Error('Invalid OSM tile');
 return {elements:data.edges.map(([id,u,v,x,y,X,Y,tag])=>({type:'way',id,nodes:[u,v],tags:data.tags[tag],geometry:[{lon:x/scale,lat:y/scale},{lon:X/scale,lat:Y/scale}]}))};
}
export async function unpackGraph(text){
 const bytes=Uint8Array.from(atob(text),c=>c.charCodeAt(0));
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 return decodeGraph(JSON.parse(await new Response(stream).text()));
}
export function packKeys(coords){
 return [...new Set([...cellsFor(coords)].map(k=>k.split(',').map(n=>Math.floor(Number(n)/5)).join('_')+'.txt'))];
}
export function makeGraphProvider(packs,fetchTile,local=null){
 const lru=new Map();
 const manifest=packs.map(p=>({...p,files:new Set(p.tiles)}));
 const localIndex=local?indexGraph(local):null;
 async function tile(p,key){
  const id=p.base+'/'+key;
  if(lru.has(id)){const result=lru.get(id);lru.delete(id);lru.set(id,result);return result;}
  const result=fetchTile(p,key).then(indexGraph);
  lru.set(id,result);
  if(lru.size>8)lru.delete(lru.keys().next().value);
  return result;
 }
 return async(coords,profile)=>{
  if(localIndex){
   const g=selectGraph(localIndex,coords,profile);if(g.elements.length)return g;
  }
  const segments=new Map();
  for(const k of packKeys(coords)){
   const p=manifest.find(p=>p.files.has(k));if(!p)continue;
   const g=selectGraph(await tile(p,k),coords,profile);
   for(const w of g.elements)segments.set(w.id+'/'+w.nodes.join('/'),w);
  }
  return {elements:[...segments.values()]};
 };
}
