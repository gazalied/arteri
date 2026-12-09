const {readFile,readdir}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');
const out=process.argv[2];
(async()=>{
  const items=(await readdir(out)).filter(path=>path.endsWith('-v2.svg'));
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1240,height:492}});
    for(const candidate of items.sort()){
      const base=candidate.replace('-v2.svg','-baseline.svg'),id=candidate.slice(0,-7);
      const images=await Promise.all([base,candidate].map(path=>readFile(join(out,path)).then(b=>b.toString('base64'))));
      await page.setContent('<style>body{margin:0;background:#eef2f6;display:flex;gap:8px;font:15px system-ui}div{flex:1;min-width:0}img{display:block;width:100%}</style>'+
        images.map((src,i)=>'<div><img src="data:image/svg+xml;base64,'+src+'" alt="'+(i?'Bundle layout':'Classic layout')+'"></div>').join(''));
      const jpeg=await page.screenshot({type:'jpeg',quality:59,path:join(out,id+'-comparison.jpg')});
      if(/bundaran-hi-tosari|csw-asean|full-network|menteng-gondangdia/.test(id)){
        console.log('ARTERI_VISUAL '+id+' '+jpeg.toString('base64'));
      }
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
