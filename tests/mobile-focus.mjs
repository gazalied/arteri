import assert from 'node:assert/strict';
import {GeographicView} from '../dist/geographic.mjs';
import {stopService} from '../dist/pattern-paths.mjs';

const evaluate=(expr,row)=>{
  if(!Array.isArray(expr))return expr;
  const [op,a,b]=expr,v=x=>evaluate(x,row);
  if(op==='literal')return a;
  if(op==='get')return row[a];
  if(op==='in')return v(b).includes(v(a));
  if(op==='!')return !v(a);
  if(op==='==')return v(a)===v(b);
  if(op==='all')return expr.slice(1).every(v);
  if(op==='any')return expr.slice(1).some(v);
  throw Error(op);
};
const patterns=[{key:'5N-A',route:'5N',stops:['G00007','B02198P'],shapeKeys:['shape-a']},
  {key:'5N-B',route:'5N',stops:['G00272'],shapeKeys:['shape-b']},
  {key:'6V-A',route:'6V',stops:['G00007','G00272'],shapeKeys:['shape-c']},
  {key:'X-A',route:'X',stops:['nearby'],shapeKeys:['shape-d']}];
const lines=patterns.map(p=>({rid:p.route,key:p.shapeKeys[0],pattern:''}));
lines.push({rid:'5N',key:'',pattern:'5N-A'});
const filters={},view=new GeographicView({},{});
view.map={getLayer:()=>true,triggerRepaint(){},setFilter(id,filter){filters[id]=filter;},setPaintProperty(){},setLayoutProperty(){}};
const selected=(layer,rows)=>rows.filter(r=>filters[layer]==null||evaluate(filters[layer],r));
const set=opt=>{view.opt={hidden:new Set(),strictFocus:true,...opt};view.apply();};
set({});
assert.equal(selected('arteri-routes',lines).length,5,'Home draws all five shapes');
set({attention:{routes:['5N'],stops:patterns[0].stops},pattern:'5N-A',shapeKeys:['shape-a']});
assert.deepEqual(selected('arteri-focus',lines),[lines[0],lines[4]]);
assert.equal(selected('arteri-routes',lines).length,0);
const stopScope=stopService(patterns,['G00007']);
set({attention:{routes:stopScope.routes,stops:['G00007']},stopScope});
assert.deepEqual(selected('arteri-focus',lines),[lines[0],lines[2],lines[4]]);
assert.equal(selected('arteri-routes',lines).length,0);
assert.deepEqual(selected('arteri-stops',[{sid:'G00007'},{sid:'G00272'},{sid:'nearby'}]),[{sid:'G00007'}]);
set({strictFocus:false,attention:{routes:['5N'],stops:patterns[0].stops},pattern:'5N-A',shapeKeys:['shape-a']});
assert.equal(selected('arteri-routes',lines).length,4,'Desktop retains background context as before');
console.log('Mobile route/stop focus, same-route incompatible patterns, Home, and desktop context passed.');
