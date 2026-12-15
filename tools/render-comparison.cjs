const {readFile,readdir}=require('node:fs/promises');
const {join}=require('node:path');
const {chromium}=require('playwright');
const out=process.argv[2];
(async()=>{
  const files=new Set(await readdir(out));
  const items=[...files].filter(path=>path.endsWith('-candidate.svg'));
  const browser=await chromium.launch({executablePath:process.env.ARTERI_CHROMIUM});
  try{
    const page=await browser.newPage({viewport:{width:1500,height:1205}});
    for(const candidate of items.sort()){
      const id=candidate.slice(0,-14);
      const versions=files.has(id+'-envelope.svg')?
        [['targeted-ii','Targeted II control'],['envelope','Targeted III experiment']]:
        [['baseline','Alpha Classic'],['alpha-bundle','Alpha Bundle v2'],
          ['pre-target','Pre-Beta candidate, 7ace5a7'],['candidate','Targeted II']];
      const panels=await Promise.all(versions.filter(([key])=>files.has(id+'-'+key+'.svg')).map(async ([key,label])=>{
        const svg=await readFile(join(out,id+'-'+key+'.svg'));
        return '<section><header>'+label+'</header><img src="data:image/svg+xml;base64,'+svg.toString('base64')+
          '" alt="'+label+'"></section>';
      }));
      await page.setContent('<style>body{margin:0;background:#eef2f6;display:grid;grid-template-columns:1fr 1fr;gap:8px;'+
        'font:15px system-ui}section{min-width:0}header{padding:6px 10px;font-weight:700}img{display:block;width:100%}</style>'+panels.join(''));
      const jpeg=await page.locator('body').screenshot({type:'jpeg',quality:72,path:join(out,id+'-comparison.jpg')});
      if(process.env.ARTERI_LOG_IMAGES){
        console.log('ARTERI_VISUAL '+id+' '+jpeg.toString('base64'));
      }
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
