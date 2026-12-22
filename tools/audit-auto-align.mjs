import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';
import {makeNetwork,unzipTables} from '../dist/feed.mjs';
import {jobsFor,matchJob,composePatches,metres} from '../dist/auto-alignment.mjs';
import {makeGraphProvider,unpackGraph} from '../dist/osm-graph.mjs';
const [feedFile,packDir,filter='']=process.argv.slice(2);
const feed=makeNetwork(unzipTables(await readFile(feedFile),createRequire(import.meta.url)('../dist/loom/vendor/fflate.js')),feedFile);
const manifest=JSON.parse(await readFile(packDir+'/manifest.json','utf8'));
const provider=makeGraphProvider([{...manifest,base:packDir}],async(p,key)=>unpackGraph(await readFile(p.base+'/'+key,'utf8')));
const jobs=jobsFor(feed);const routes=new Map(feed.routes.map(r=>[r.id,r.code]));const include=filter?new Set(filter.split(',')):null;
let n=0,m=0,len=0,matched=0,full=0;const time=Date.now();
for(const j of jobs){
 const g=feed.geometry[j.i],route=routes.get(g.route);if(include&&!include.has(route))continue;
 const t=Date.now(),r=await matchJob(j,provider);n++;if(r.patches.length)m++;
 len+=r.totalM;matched+=r.acceptedM;if(r.acceptedM>=r.totalM-.25)full++;
 console.log(JSON.stringify({route,shape:g.key,patches:r.patches.length,percent:Math.round(100*r.acceptedM/r.totalM),ms:Date.now()-t}));
}
console.log(JSON.stringify({n,m,full,percent:Math.round(matched/len*100),ms:Date.now()-time}));
