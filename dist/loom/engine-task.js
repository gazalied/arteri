// One engine instance per worker. Termination releases its entire WASM heap.
self.onmessage=async({data})=>{
  const {name,input,args,files}=data;let mod,peak=0,logs=[],latest='',last=0;
  const began=performance.now();
  const report=bytes=>{peak=Math.max(peak,bytes);postMessage({type:'memory',name,bytes,peak,limit:1073741824});};
  const grow=WebAssembly.Memory.prototype.grow;
  WebAssembly.Memory.prototype.grow=function(pages){const result=grow.call(this,pages);report(this.buffer.byteLength);return result;};
  const log=line=>{
    line=String(line);logs.push(line);if(logs.length>100)logs.shift();latest=line;
    const fields={};if(line.startsWith('@progress '))for(const part of line.slice(10).split(' ')){const [key,val]=part.split('=');fields[key]=Number.isFinite(Number(val))?Number(val):val;}
    // Counters are throttled, not fabricated. Phase boundaries are always emitted.
    if(performance.now()-last>150||fields.phase&&!fields.edge||/error|cannot|exception|out of memory/i.test(line)){
      postMessage({type:'engineProgress',name,text:line,fields,elapsed:Math.round(performance.now()-began)});last=performance.now();
    }
  };
  try{
    importScripts('engine/'+name+'.js');
    mod=await createLoom({noInitialRun:true,locateFile:file=>new URL('engine/'+file,self.location.href).href,printErr:log,print:log,onNetworkPath:(points,iteration)=>{
      postMessage({type:'livePath',name,points,iteration},[points.buffer]);
    }});
    report(mod.HEAPU8?.byteLength||33554432);
    mod.FS.writeFile('/input',input||'');
    if(files){mod.FS.mkdir('/feed');for(const [file,bytes] of Object.entries(files))mod.FS.writeFile('/feed/'+file,bytes);}
    let status;
    try{status=mod.callMain(args);}catch(e){
      if(e?.name==='ExitStatus')status=e.status;
      else if(typeof e==='number'&&mod.getExceptionMessage){const [kind,message]=mod.getExceptionMessage(e);throw Error(kind+': '+message);}
      else throw e;
    }
    if(status)throw Error('Exit status '+status+'. '+logs.slice(-3).join(' '));
    const output=mod.FS.readFile('/output',{encoding:'utf8'});
    if(!output.trim())throw Error('The engine returned an empty result.');
    postMessage({type:'output',output,elapsed:Math.round(performance.now()-began),peak});
  }catch(e){
    const technical=e?.message||String(e);const memory=/bad_alloc|out of memory|Cannot enlarge memory/i.test(technical+' '+logs.join(' '))||peak>=1000*1024*1024;
    postMessage({type:'engineError',name,code:memory?'MEMORY_LIMIT':'ENGINE_ERROR',message:memory?'The engine reached its 1 GiB memory limit. Your last completed stage is kept. Use Geographic view or select fewer routes; Detailed sampling uses more memory.':technical,technical,peak,elapsed:Math.round(performance.now()-began),logs,latest});
  }finally{WebAssembly.Memory.prototype.grow=grow;}
};
