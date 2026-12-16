import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {csv} from '../src/transit/feed.mjs';

const require=createRequire(import.meta.url),unzip=require('../src/vendor/fflate.js');
const [file,output,...selection]=process.argv.slice(2);
if(!file||!output)throw Error('Pass a GTFS ZIP, an output folder and optionally route short names.');
await mkdir(output,{recursive:true});
const bytes=await readFile(file);
const hash=createHash('sha256').update(bytes).digest('hex');
console.log({hash,selection});
let files=unzip.unzipSync(new Uint8Array(bytes),{filter:f=>/\.txt$/i.test(f.name)&&!f.name.startsWith('__MACOSX')});
files=Object.fromEntries(Object.entries(files).map(([name,data])=>[name.split('/').at(-1),data]));
if(selection.length){
  const tables=Object.fromEntries(Object.entries(files).map(([key,bytes])=>{
    const rows=csv(new TextDecoder().decode(bytes)),names=rows.next().value??[];
    return [key.slice(0,-4),Array.from(rows,row=>Object.fromEntries(names.map((c,i)=>[c,row[i]??''])))];
  }));
  const routes=new Set(tables.routes.filter(r=>selection.includes(r.route_short_name)).map(r=>r.route_id));
  if(!routes.size)throw Error('No matching routes');
  const trips=new Set(tables.trips.filter(t=>routes.has(t.route_id)).map(t=>t.trip_id));
  const shapes=new Set(tables.trips.filter(t=>trips.has(t.trip_id)).map(t=>t.shape_id));
  const stopIds=new Set(tables.stop_times.filter(t=>trips.has(t.trip_id)).map(t=>t.stop_id));
  for(const s of tables.stops)if(stopIds.has(s.stop_id)&&s.parent_station)stopIds.add(s.parent_station);
  const filter={routes:r=>routes.has(r.route_id),trips:t=>trips.has(t.trip_id),
    shapes:s=>shapes.has(s.shape_id),stops:s=>stopIds.has(s.stop_id),stop_times:t=>trips.has(t.trip_id),
    frequencies:t=>trips.has(t.trip_id),transfers:t=>stopIds.has(t.from_stop_id)&&stopIds.has(t.to_stop_id),
    fare_rules:r=>!r.route_id||routes.has(r.route_id)};
  // The comparison tool uses schedules, shapes and station names. Ticket links
  // are outside that graph and may point to excluded routes.
  for(const key of ['ticketing_deep_links.txt','ticketing_identifiers.txt'])delete files[key];
  const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  for(const [name,accept] of Object.entries(filter)){
    const rows=tables[name]?.filter(accept);
    if(!rows?.length){delete files[name+'.txt'];continue;}
    const cols=Object.keys(rows[0]);
    files[name+'.txt']=new TextEncoder().encode([cols.join(','),...rows.map(r=>cols.map(c=>quote(r[c])).join(','))].join('\n')+'\n');
  }
}
async function stage(name,input,args,ext='json',tag=name){
  const start=performance.now();
  const make=require('../legacy/loom/engine/'+name+'.js');
  const logs=[];
  const record=v=>{logs.push(v);if(logs.length>12)logs.shift();};
  const instance=await make({noInitialRun:true,printErr:record,print:record});
  if(name==='gtfs2graph'){
    instance.FS.mkdir('/feed');
    for(const [key,data] of Object.entries(files))instance.FS.writeFile('/feed/'+key,data);
  }
  instance.FS.writeFile('/input',input);
  const rc=instance.callMain(args);
  if(rc)throw Error(name+' exited '+rc+'\n'+logs.join('\n'));
  const payload=instance.FS.readFile('/output',{encoding:'utf8'});
  if(ext==='json')JSON.parse(payload);
  else if(!payload.includes('<svg'))throw Error(name+' did not produce SVG');
  await writeFile(resolve(output,tag+'.'+ext),payload);
  console.log(name,tag,Math.round(performance.now()-start)+'ms',payload.length+' chars');
  return payload;
}
const raw=await stage('gtfs2graph','',['/feed']);
const topology=await stage('topo',raw,['--sample-dist','25']);
const ordered=await stage('loom',topology,[]);
await stage('transitmap',ordered,['-l'],'svg','geographic');
const schematic=await stage('octi',ordered,['--loc-search-max-iters','20','--edge-order','num-lines']);
await stage('transitmap',schematic,['-l'],'svg','schematic');
