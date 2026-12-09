import './loom/vendor/fflate.js';
import {unzipTables,makeNetwork} from './feed.mjs';
import {compileAtlas} from './atlas.mjs';
let model=null,epoch=0;
const turn=()=>new Promise(resolve=>setTimeout(resolve,0));
self.onmessage=async({data})=>{
  if(data.type==='cancel'){epoch++;return;}
  const version=++epoch,id=data.id;
  const send=(type,more={})=>{if(version===epoch)self.postMessage({type,id,...more});};
  try{
    const start=performance.now();
    if(data.type==='import'||data.type==='read'){
      send('progress',{stage:{name:'Read GTFS',percent:2}});
      const feed=makeNetwork(unzipTables(data.buffer,self.fflate),data.file);
      model=feed;
      send('feed',{feed,ms:performance.now()-start});
      if(data.type==='read')return;
      await turn();
    }else if(data.type==='model')model=data.model;
    if(!model)throw Error('Open a GTFS ZIP first.');
    if(version!==epoch)return;
    const then=performance.now(),selection=data.routes||model.routes.map(r=>r.id);
    const requested=new URL(self.location.href).searchParams.get('schematic')==='bundle-v2';
    const progress=stage=>send('progress',{stage});
    const yieldToWorker=async()=>{await turn();if(version!==epoch)throw Error('Cancelled');};
    const preview=layout=>send('preview',{layout});
    let layout,fallback=false;
    if(requested){
      try{layout=await compileAtlas(model,selection,progress,yieldToWorker,null,{engine:'bundle-v2'});}
      catch(error){
        if(version!==epoch)return;
        fallback=true;
        progress({name:'Use classic layout for this network',percent:78});
      }
    }
    if(!layout)layout=await compileAtlas(model,selection,progress,yieldToWorker,preview);
    send('layout',{layout,fallback,ms:performance.now()-then});
  }catch(err){send('error',{message:err.message||String(err)});}
};
