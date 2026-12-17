import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {movementChannels} from '../src/cartography/movement-channels.mjs';
import {resolveMovementScene,movementStyle} from '../src/cartography/movement-layout.mjs';
import {defaultDesign,movementDimensions} from '../src/cartography/design-style.mjs';
import {resolveSemanticScene} from '../src/cartography/semantic-layout.mjs';
const vi=process.env.ARTERI_REFORM_VI==='1';
const renderStyle=vi?movementDimensions(defaultDesign):process.env.ARTERI_REFORM_V==='1'?movementDimensions(defaultDesign):movementStyle;

const services=n=>Array.from({length:n},(_,i)=>'S'+(i+1));
const trunk=services(10),bank=services(12),through=services(5),branches=services(8).slice(5);
const fan=Object.fromEntries([...through.map(id=>[id,[1,2]]),...branches.map(id=>[id,[1,3]])]);
const fixtures={
  isolated:{positions:[[0,0],[18,0]],edges:[[0,1]],walks:{S1:[1]}},
  'incidental-bends':{
    positions:[[0,0],[18,0]],edges:[[0,1,[[3,1],[5,0],[8,1.1],[11,0],[14,.8]]]],walks:{S1:[1]},
  },
  'paired-services':{
    positions:[[0,0],[12,0]],edges:[[0,1]],walks:{S1:[1],S2:[-1]},
    calls:[{node:0,routes:['S1'],name:'Eastbound'},{node:1,routes:['S2'],name:'Westbound'}],
  },
  'five-lanes':{
    positions:[[0,0],[12,0]],edges:[[0,1]],walks:Object.fromEntries(services(5).map(id=>[id,[1]])),
  },
  loop:{
    positions:[[0,0],[7,0],[7,7],[0,7]],edges:[[0,1],[1,2],[2,3],[3,0]],walks:{S1:[1,2,3,4,1]},
  },
  'distinct-roads':{
    positions:[[0,0],[12,0],[0,2],[12,2]],edges:[[0,1],[2,3]],walks:{S1:[1],S2:[2]},
  },
  'missing-shape':{positions:[[0,0],[15,0]],edges:[[0,1,[],true]],walks:{S1:[1]}},
  interchange:{
    positions:[[-8,0],[0,0],[8,0],[0,-6],[0,6]],edges:[[0,1],[1,2],[3,1],[1,4]],
    walks:{S1:[1,2],S2:[3,4]},calls:[{node:1,routes:['S1','S2'],name:'Central interchange'}],
  },
  straight:{
    positions:[[-8,0],[0,0],[8,0]],
    edges:[[0,1],[1,2]],walks:Object.fromEntries(trunk.map(id=>[id,[1,2]])),
  },
  split:{
    positions:[[-8,0],[0,0],[8,0],[6,6]],
    edges:[[0,1],[1,2],[1,3]],walks:fan,
  },
  merge:{
    positions:[[-8,0],[0,0],[8,0],[-6,-6]],
    edges:[[0,1],[1,2],[3,1]],walks:Object.fromEntries([...through.map(id=>[id,[1,2]]),...branches.map(id=>[id,[-2,-3]])]),
  },
  junctions:{
    positions:[[-8,0],[0,0],[.55,0],[8,0],[-3,-5],[5,5]],
    edges:[[0,1],[1,2],[2,3],[4,1],[2,5]],
    walks:{S1:[1,2,3],S2:[1,2,5],S3:[4,2,3],S4:[-5,-2,-4],S5:[4,2,5]},
  },
  turn:{
    positions:[[-12,0],[0,12]],edges:[[0,1,[[0,0]]]],
    walks:Object.fromEntries(bank.map(id=>[id,[1]])),
  },
  stops:{
    positions:[[-8,0],[0,0],[8,0]],
    edges:[[0,1],[1,2]],walks:Object.fromEntries(trunk.map(id=>[id,[1,2]])),
    calls:[{node:1,routes:['S1','S3','S5','S8'],name:'Middle Street'}],
  },
  terminal:{
    positions:[[-8,0],[0,0],[7,-4],[8,0],[7,4],[13,3]],
    edges:[[0,1],[1,2],[1,3],[1,4],[4,5]],
    walks:{S1:[1,2],S2:[1,3],S3:[1,4,5],S4:[-4,-1]},
    calls:[{node:2,routes:['S1'],name:'Bay 1'},{node:3,routes:['S2'],name:'Bay 2'},{node:4,routes:['S3','S4'],name:'Bay 3',alightingOnly:['S3']}],
  },
  ambiguity:{
    positions:[[-8,0],[8,0],[2,-5],[2,5],[-3,-.6],[0,-.6],[6,-.6],[5,-5]],
    edges:[[0,1],[2,3],[4,5],[5,6],[5,7]],
    walks:{S1:[1],S2:[2],S3:[3,4],S4:[3,5]},
  },
};

function input(fixture){
  const {positions,edges,walks}=fixture;
  const routes=edges.map(()=>[]);
  for(const [route,walk] of Object.entries(walks))for(const arc of walk)routes[Math.abs(arc)-1].push(route);
  const corridors=edges.map(([a,b,via=[],estimate=false],i)=>({a,b,points:[positions[a],...via,positions[b]],routes:[...new Set(routes[i])],estimate}));
  return {corridors,patternPaths:walks,patternRoutes:Object.fromEntries(Object.keys(walks).map(id=>[id,id]))};
}

const palette=['#aa263c','#34527f','#188054','#c36627','#663c86','#9c7d29','#26465b','#1c978a','#b1506d','#537442','#647eae','#786734'];
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5;
const render=(title,fixture,scene)=>{
  const [x,y,r,b]=scene.bounds,scale=Math.min(640/(r-x+2),345/(b-y+2));
  const offset=[350-scale*(x+r)/2,215-scale*(y+b)/2];
  const point=p=>p.map((v,i)=>(v*scale+offset[i]).toFixed(2)).join(',');
  const color=id=>palette[(Number(id.slice(1))-1)%palette.length];
  const lines=[...scene.lanes,...scene.joins];
  const stroke=paint=>lines.map(l=>'<polyline points="'+l.points.map(point).join(' ')+'" stroke="'+(paint?color(l.route):'#faf9f5')+
    '" stroke-width="'+(scale*(renderStyle.stroke+(paint?0:renderStyle.casing))).toFixed(2)+'"'+(l.estimate?' stroke-dasharray="8 4"':'')+'/>').join('');
  const stops=(fixture.calls??[]).flatMap(call=>call.routes.map(route=>{
    const p=scene.nodeMarks.get(call.node)?.get(route);
    if(!p)return '';
    const [cx,cy]=point(p).split(',');
    return '<circle cx="'+cx+'" cy="'+cy+'" r="3.1" fill="#faf9f5" stroke="'+color(route)+'"><title>'+call.name+
      (call.alightingOnly?.includes(route)?' · alighting only':'')+'</title></circle>';
  })).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="700" height="390"><rect width="700" height="390" fill="#faf9f5"/>'+
    '<text x="23" y="31" font-size="19" font-family="sans-serif" font-weight="bold">'+title+'</text>'+
    '<g fill="none" stroke-linejoin="round" stroke-linecap="round">'+stroke(false)+stroke(true)+'</g>'+stops+'</svg>';
};

const folder=process.argv[2];
if(folder)await mkdir(folder,{recursive:true});
for(const [name,fixture] of Object.entries(fixtures)){
  const model=input(fixture),resolve=vi?resolveSemanticScene:resolveMovementScene,scene=resolve(model,renderStyle);
  assert.deepEqual(scene,resolve(model,renderStyle),name+' must be deterministic');
  assert.equal(scene.diagnostics.covered,Object.keys(fixture.walks).length);
  const byLane=new Map(scene.lanes.map(l=>[l.id,l]));
  const joins=new Map(scene.joins.flatMap(l=>l.patterns.map(p=>[JSON.stringify([p.key,p.from,p.to]),l])));
  const endpoint=(arc,end)=>arc>0?end:1-end;
  for(const [route,walk] of Object.entries(fixture.walks)){
    for(const [i,arc] of walk.entries()){
      const l=byLane.get((Math.abs(arc)-1)+':'+route);
      assert.ok(l?.points.length>=2,name+' must render every certified arc');
      assert.ok(l.points.every(p=>p.every(Number.isFinite)));
      if(!i)continue;
      const before=walk[i-1],p=byLane.get((Math.abs(before)-1)+':'+route);
      const a=p.points.at(endpoint(before,1)?-1:0),b=l.points.at(endpoint(arc,0)?-1:0);
      const join=joins.get(JSON.stringify([route,before,arc]));
      assert.ok(near(a,b)||join&&(near(a,join.points[0])&&near(b,join.points.at(-1))||
        near(a,join.points.at(-1))&&near(b,join.points[0])), name+' must preserve exact seam endpoints');
    }
  }
  for(const l of scene.joins)assert.ok(l.patterns.every(p=>fixture.walks[p.key].some((arc,i)=>i&&arc===p.to&&fixture.walks[p.key][i-1]===p.from)));
  for(const call of fixture.calls??[])for(const route of call.routes)assert.ok(scene.nodeMarks.get(call.node)?.has(route));
  if(name==='straight'||name==='stops'){
    assert.equal(scene.diagnostics.runs,1,'intermediate boarding leaves the trunk intact');
    if(!vi)assert.equal(scene.joins.length,0);
    for(const lanes of [0,1].map(i=>scene.lanes.filter(l=>l.segment===i).sort((a,b)=>a.points[0][1]-b.points[0][1]))){
      for(let j=1;j<lanes.length;j++)assert.ok(Math.abs(lanes[j].points[0][1]-lanes[j-1].points[0][1]-renderStyle.pitch)<1e-7);
    }
  }
  if(name==='turn'&&!vi){
    assert.equal(scene.diagnostics.relaxed.length,0,'wide turn must have a feasible shared radius');
    assert.ok(scene.orders[0].radii.every(r=>r>scene.orders[0].half));
  }
  if(name==='missing-shape')assert.ok(scene.lanes.every(lane=>lane.estimate));
  if(name==='interchange'){
    assert.equal(scene.nodeMarks.get(1).size,2);
    assert.ok(scene.joins.every(join=>join.patterns.every(pattern=>pattern.key===join.route)));
  }
  if(name==='distinct-roads')assert.equal(scene.joins.length,0);
  if(folder)await writeFile(folder+'/'+name+'.svg',render(name,fixture,scene));
}
// A whole local shuttle can fall within one abstraction cell.
const short=input({positions:[[0,0],[.8,.1],[.95,.2]],edges:[[0,1],[1,2]],walks:{S1:[1,2]}});
const mapped=movementChannels(short);
assert.equal(mapped.diagnostics.stationaryPatterns,1);
const resolved=resolveMovementScene(mapped.layout,undefined,mapped.spacing);
assert.equal(resolved.diagnostics.covered,1);
assert.equal(mapped.layout.patternPaths.S1.length,2);
assert.ok(mapped.terminalSources.get('S1').has(2));
console.log('Movement geometry verified in '+Object.keys(fixtures).length+' fixtures and a sub-cell shuttle');
