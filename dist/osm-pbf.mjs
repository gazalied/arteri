// Minimal read-only OSM PBF subset for regional network imports.
// Raw/zlib blobs, dense and regular nodes, ways; no fabricated junctions.
// Schema: https://github.com/openstreetmap/OSM-binary (osmformat.proto/fileformat.proto)
import {cellsFor} from './auto-alignment.mjs';
import {eligible} from './osm-match.mjs';
const utf8=new TextDecoder(), zig=n=>n%2?-(n+1)/2:n/2;
const MAX=32*1024*1024;
function reader(bytes){
 let at=0;
 function varint(){let value=0,factor=1;for(let i=0;i<10&&at<bytes.length;i++){const n=bytes[at++];value+=(n&127)*factor;if(n<128)return value;factor*=128;}throw Error('Invalid PBF varint');}
 return {varint,get more(){return at<bytes.length;},fields(fn){
  while(at<bytes.length){const v=varint(),tag=Math.floor(v/8),wire=v%8;
   if(wire===0)fn(tag,varint());
   else if(wire===2){const length=varint(),end=at+length;if(end>bytes.length||!Number.isSafeInteger(end))throw Error('Invalid PBF field');fn(tag,bytes.subarray(at,end));at=end;}
   else if(wire===1||wire===5){at+=wire===1?8:4;if(at>bytes.length)throw Error('Invalid PBF field');}
   else throw Error('Unsupported PBF field');
  }
 }};
}
function msg(bytes){const m=new Map();reader(bytes).fields((k,v)=>{const a=m.get(k)||[];a.push(v);m.set(k,a);});return m;}
const first=(m,k,d=0)=>m.get(k)?.[0]??d;
function packed(arr=[]){
 const out=[];for(const v of arr){if(typeof v==='number')out.push(v);else{const r=reader(v);while(r.more)out.push(r.varint());}}
 return out;
}
async function* blocks(blob){
 let pos=0,header=false;
 while(pos<blob.size){
  const sizeBuf=await blob.slice(pos,pos+4).arrayBuffer();if(sizeBuf.byteLength!==4)throw Error('Truncated OSM file');
  const n=new DataView(sizeBuf).getUint32(0);pos+=4;if(!n||n>65536)throw Error('Invalid OSM PBF block header');
  const head=msg(new Uint8Array(await blob.slice(pos,pos+n).arrayBuffer()));pos+=n;
  const type=utf8.decode(first(head,1,new Uint8Array())),len=first(head,3);
  if(!Number.isSafeInteger(len)||len<=0||len>MAX||pos+len>blob.size)throw Error('Invalid OSM PBF blob');
  const data=msg(new Uint8Array(await blob.slice(pos,pos+len).arrayBuffer()));pos+=len;
  if(type==='OSMHeader'){header=true;continue;}
  if(type!=='OSMData')continue;
  if(!header)throw Error('Missing OSM PBF header');
  let raw=first(data,1,null);
  if(!raw){const z=first(data,3,null),expected=first(data,2);if(!z||!expected||expected>MAX)throw Error('Only raw/zlib OSM PBF is supported');
   // Limit decompression to the declared size.
   const r=new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),parts=[];let total=0;
   try{while(true){const {done,value}=await r.read();if(done)break;total+=value.length;if(total>expected||total>MAX)throw Error('Invalid PBF compressed block');parts.push(value);}}finally{await r.cancel().catch(()=>{});}
   if(total!==expected)throw Error('Invalid PBF block size');raw=new Uint8Array(total);let i=0;for(const part of parts){raw.set(part,i);i+=part.length;}
  }
  yield msg(raw);
 }
}
export async function readRegionalPBF(blob,jobs){
 const cells=new Set();for(const j of jobs)for(const k of cellsFor(j.coords,.001))cells.add(k);
 const nodes=new Map(),elements=[];
 const near=(id,lon,lat)=>{if(Number.isSafeInteger(id)&&cells.has(Math.floor(lon/.01)+','+Math.floor(lat/.01))){nodes.set(id,{lon,lat});if(nodes.size>1500000)throw Error('OSM area too large; use a smaller regional extract.');}};
 for await(const b of blocks(blob)){
  const gran=first(b,17,100),la=first(b,19,0),lo=first(b,20,0);
  if(!Number.isSafeInteger(la)||!Number.isSafeInteger(lo))throw Error('Unsupported PBF coordinate offset');
  const lat=x=>(la+gran*x)*1e-9,lon=x=>(lo+gran*x)*1e-9;
  for(const gBytes of b.get(2)||[]){
   const g=msg(gBytes);
   for(const nBytes of g.get(1)||[]){const n=msg(nBytes);near(zig(first(n,1)),lon(zig(first(n,9))),lat(zig(first(n,8))));}
   for(const dBytes of g.get(2)||[]){
    const d=msg(dBytes),ids=packed(d.get(1)),ys=packed(d.get(8)),xs=packed(d.get(9));let id=0,x=0,y=0;
    if(ids.length!==xs.length||ids.length!==ys.length)throw Error('Invalid dense OSM nodes');
    for(let i=0;i<ids.length;i++){id+=zig(ids[i]);x+=zig(xs[i]);y+=zig(ys[i]);near(id,lon(x),lat(y));}
   }
  }
 }
 for await(const b of blocks(blob)){
  const strings=msg(first(b,1,new Uint8Array())).get(1)?.map(v=>utf8.decode(v))||[];
  for(const gBytes of b.get(2)||[])for(const wBytes of msg(gBytes).get(3)||[]){
   const w=msg(wBytes),keys=packed(w.get(2)),vals=packed(w.get(3)),tags=Object.create(null);
   for(let i=0;i<keys.length;i++)tags[strings[keys[i]]]=strings[vals[i]];
   if(!eligible(tags,'bus',[])&&!eligible(tags,'rail',['rail','narrow_gauge','subway','light_rail','tram','monorail']))continue;
   let id=0,prev=null,prevID=null;
   for(const v of packed(w.get(8))){
    id+=zig(v);const point=nodes.get(id);
    if(point&&prev&&prevID!==id){
     elements.push({type:'way',id:first(w,1),nodes:[prevID,id],tags,geometry:[prev,point]});
     if(elements.length>500000)throw Error('OSM area too large; use a smaller regional extract.');
    }
    prev=point;prevID=id;
   }
  }
 }
 return {elements};
}
