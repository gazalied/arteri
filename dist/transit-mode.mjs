// GTFS routes.txt route_type, including the documented extended route types.
// Unrecognized, mixed and non-track modes intentionally have no snap target.
export function transitMode(value){
  const raw=String(value??'').trim(),n=/^\d+$/.test(raw)?Number(raw):-1;
  if(n===3||n>=700&&n<=799||n>=200&&n<=209)return {label:'Bus',mode:'bus'};
  if(n===11||n>=800&&n<=899)return {label:'Trolleybus',mode:'bus'};
  if(n===0||n===5||n>=900&&n<=999)return {label:'Trem',mode:'rail',railTypes:['tram','light_rail']};
  if(n===12||n===405)return {label:'Monorel',mode:'rail',railTypes:['monorail']};
  if(n===1||n===401||n===402)return {label:'Metro',mode:'rail',railTypes:['subway','light_rail','rail']};
  if(n===2||n>=100&&n<=199)return {label:'Kereta',mode:'rail',railTypes:['rail','narrow_gauge']};
  if(n===400||n===403||n===404)return {label:'Kereta perkotaan',mode:'rail',railTypes:['rail','subway','light_rail','tram']};
  if(n===4||n===1000||n===1200)return {label:'Feri',mode:null};
  if(n===6||n===1300)return {label:'Gondola',mode:null};
  if(n===7||n===1400)return {label:'Funikular',mode:null};
  return {label:'',mode:null};
}
