// Render consistent network and overlapping regional views for a visual
// review. The GTFS ZIP and all output stay outside dist.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {unzipTables,makeNetwork} from '../src/transit/feed.mjs';
import {compileAtlas} from '../src/cartography/atlas.mjs';
import {DiagramView} from '../src/maps/diagram.mjs';

const [file,output]=process.argv.slice(2);
if(!file||!output)throw Error('Usage: node tools/render-audit.mjs input.zip output-directory');
const out=resolve(output);
const deployRoot=resolve(new URL('../dist',import.meta.url).pathname);
if(out===deployRoot||out.startsWith(deployRoot+'/'))throw Error('Keep review renders outside dist.');
const unzip=createRequire(import.meta.url)('../src/vendor/fflate.js');
const feed=makeNetwork(unzipTables(await readFile(file),unzip),file);
const layout=await compileAtlas(feed,feed.routes.map(r=>r.id));
await mkdir(out,{recursive:true});
const opts={routes:new Map(feed.routes.map(r=>[r.id,r])),hidden:new Set(),labels:true,grid:true,stop:null,focus:null};
const [x,y,r,b]=layout.bounds,spanX=r-x,spanY=b-y,w=1220,h=880;
const k0=Math.min((w-120)/spanX,(h-120)/spanY);
async function save(name,cx,cy,k,laneMode){
  const view={width:w,height:h,layout,cam:{x:w/2-cx*k,y:h/2-cy*k,k},base:{k:k0},
    opt:{...opts,laneMode},ctx:{measureText:t=>({width:t.length*6.25})}};
  await writeFile(join(out,name+'.svg'),DiagramView.prototype.svg.call(view,name));
}
for(const mode of ['compact','detailed']){
  await save(mode+'-network',(x+r)/2,(y+b)/2,k0,mode);
  const dx=spanX/5,dy=spanY/5,k=Math.min(w/(dx*1.12),h/(dy*1.12));
  for(let j=0;j<5;j++)for(let i=0;i<5;i++){
    await save(mode+'-'+(j+1)+'-'+(i+1),x+(i+.5)*dx,y+(j+.5)*dy,k,mode);
  }
}
console.log(layout.stats.routes+' routes · '+layout.stats.stops+' stops · 52 SVG review views');
