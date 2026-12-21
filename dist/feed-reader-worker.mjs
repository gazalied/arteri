import './loom/vendor/fflate.js';
import {unzipTables,makeNetwork} from './feed.mjs';
self.onmessage=({data})=>{
  if(data.type!=='read')return;
  try{self.postMessage({type:'feed',feed:makeNetwork(unzipTables(data.buffer,self.fflate),data.file)});}
  catch(error){self.postMessage({type:'error',message:error instanceof Error?error.message:String(error)});}
};
