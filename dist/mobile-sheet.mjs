const sizes=['peek','normal','expanded'];

export function installMobileSheet(sheet,{grip:presentGrip,header='.inspect-top',body='.inspect-body',onSnap}={}){
  if(!sheet)return ()=>{};
  const active=()=>document.body.classList.contains('mobile-prebeta')&&!sheet.hidden;
  const grip=presentGrip||document.createElement('button');
  if(!presentGrip){grip.type='button';grip.className='prebeta-sheet-grip';}
  const height=()=>sheet.getBoundingClientRect().height;
  const snap=(value)=>{
    sheet.dataset.prebetaSnap=value;
    grip.setAttribute('aria-label',value==='peek'?'Buka panel peta':'Kecilkan panel peta');
    grip.setAttribute('aria-expanded',String(value!=='peek'));
    sheet.style.removeProperty('--prebeta-drag-height');
    onSnap?.(sizes.indexOf(value));
  };
  const step=(direction)=>snap(sizes[Math.max(0,Math.min(2,sizes.indexOf(sheet.dataset.prebetaSnap)+direction))]);
  const activate=()=>{if(active())snap(sheet.dataset.prebetaSnap==='peek'?'normal':'peek');};
  const keyDown=e=>{
    if(!active()||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;
    e.preventDefault();step(e.key==='ArrowUp'?1:-1);
  };
  let seen=null;
  const sync=()=>{
    if(!active()){seen=null;return;}
    const head=sheet.querySelector(header);
    if(head!==seen){seen=head;if(!sheet.dataset.prebetaSnap)snap('normal');}
    if(!presentGrip&&head&&!sheet.contains(grip))sheet.prepend(grip);
  };
  const observer=new MutationObserver(sync);
  observer.observe(sheet,{childList:true,attributes:true,attributeFilter:['hidden']});
  sync();
  let start=null,ignoreClick=false;
  const begin=(target,x,y,id)=>{
    if(!active()||target.closest('select,input,textarea,a,summary,.close-inspect,.prebeta-back,.prebeta-field-close,button[aria-pressed]'))return;
    const scroll=target.closest(body);
    start={x,y,id,h:height(),scroll,drag:false,dy:0};
  };
  const move=(x,y,e)=>{
    if(!start)return;
    const dy=y-start.y, dx=x-start.x;
    if(!start.drag){
      if(Math.abs(dy)<9)return;
      if(Math.abs(dx)>Math.abs(dy)||start.scroll&&(start.scroll.scrollTop>1||dy<0&&sheet.dataset.prebetaSnap==='expanded')){start=null;return;}
      sheet.dataset.prebetaDragging='true';start.drag=true;
    }
    if(e.cancelable)e.preventDefault();
    start.dy=dy;
    const min=parseFloat(getComputedStyle(sheet).getPropertyValue('padding-bottom'))+74;
    sheet.style.setProperty('--prebeta-drag-height',Math.max(min,Math.min(window.innerHeight-64,start.h-dy))+'px');
  };
  const finish=(cancelled=false)=>{
    if(!start)return;
    const {dy,drag}=start;start=null;
    delete sheet.dataset.prebetaDragging;
    sheet.style.removeProperty('--prebeta-drag-height');
    if(!drag||cancelled)return;
    if(Math.abs(dy)>38)step(dy>0?-1:1);
    ignoreClick=true;setTimeout(()=>{ignoreClick=false;},350);
  };
  const touchStart=e=>{if(e.touches.length===1){const t=e.touches[0];begin(e.target,t.clientX,t.clientY,t.identifier);}};
  const touchMove=e=>{const t=Array.from(e.touches).find(p=>p.identifier===start?.id);if(t)move(t.clientX,t.clientY,e);};
  const touchEnd=e=>{if(Array.from(e.changedTouches).some(t=>t.identifier===start?.id))finish();};
  const cancel=()=>finish(true);
  const pointerDown=e=>{if(e.pointerType!=='touch'&&e.button===0)begin(e.target,e.clientX,e.clientY,e.pointerId);};
  const pointerMove=e=>{if(e.pointerType!=='touch'&&e.pointerId===start?.id)move(e.clientX,e.clientY,e);};
  const pointerUp=e=>{if(e.pointerType!=='touch'&&e.pointerId===start?.id)finish();};
  const blockClick=e=>{if(ignoreClick){e.preventDefault();e.stopImmediatePropagation();}};
  const registrations=[[grip,'click',activate],[grip,'keydown',keyDown],[sheet,'touchstart',touchStart,{passive:true}],[sheet,'touchmove',touchMove,{passive:false}],[sheet,'touchend',touchEnd],[sheet,'touchcancel',cancel],[sheet,'pointerdown',pointerDown],[window,'pointermove',pointerMove],[window,'pointerup',pointerUp],[window,'pointercancel',cancel],[sheet,'click',blockClick,true]];
  for(const entry of registrations){const [target,...args]=entry;target.addEventListener(...args);}
  return {reset:()=>snap('normal'),destroy(){observer.disconnect();for(const entry of registrations){const [target,...args]=entry;target.removeEventListener(...args);}if(!presentGrip)grip.remove();}};
}
