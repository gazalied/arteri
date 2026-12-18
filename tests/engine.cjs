const fs = require('node:fs');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const root = path.resolve(__dirname,'..');
const work = path.join(root,'tests','tmp');
fs.mkdirSync(work,{recursive:true});
const tableNames = fs.readdirSync(path.join(work,'feed'));
async function run(name,input,args,feed=false){
  const logs=[];
  const t=performance.now();
  const make=require(path.join(root,'legacy/loom/engine',name+'.js'));
  const m=await make({noInitialRun:true,printErr:s=>logs.push(s),print:s=>logs.push('STDOUT:'+s)});
  m.FS.writeFile('/input',input || '');
  if(feed){m.FS.mkdir('/feed');for(const file of tableNames)m.FS.writeFile('/feed/'+file,fs.readFileSync(path.join(work,'feed',file)));}
  let status=m.callMain(args);
  const output=m.FS.readFile('/output',{encoding:'utf8'});
  fs.writeFileSync(path.join(work,name+(name==='transitmap'?'.svg':'.json')),output);
  console.log(name,status,output.length,Math.round(performance.now()-t)+'ms',logs.slice(-3).join('\n'));
  if(status)throw Error(name+' exit '+status);
  if(!output.trim())throw Error(name+' empty output');
  return output;
}
(async()=>{
  let text=await run('gtfs2graph','',['/feed'],true);JSON.parse(text);
  text=await run('topo',text,[]);JSON.parse(text);
  text=await run('loom',text,[]);JSON.parse(text);
  const geographic=await run('transitmap',text,['-l']);
  if(!geographic.includes('<svg'))throw Error('No geographic SVG');
  text=await run('octi',text,['--loc-search-max-iters','20']);JSON.parse(text);
  text=await run('transitmap',text,['-l']);
  if(!text.includes('<svg'))throw Error('No diagram SVG');
  console.log('PASS actual five-stage WASM pipeline');
})().catch(e=>{console.error(e);process.exitCode=1});
