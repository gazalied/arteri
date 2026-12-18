import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {diagramPoint} from '../src/maps/viewport.mjs';
import {DiagramView, inkScene} from '../src/maps/diagram.mjs';
import {lanePlan,lanePoints} from '../src/cartography/lane-ink.mjs';
import {bundleEnvelope, strokeStyle} from '../src/cartography/cartographic-style.mjs';
import {segmentContact} from '../src/cartography/junction-connectors.mjs';
import {finalInkAudit} from './final-ink-audit.mjs';
import {conflictIdentity, lateralOrder, movementIdentity, occupiedInterval,
  refineEnvelopes, ribbonIdentity, turnAngle} from './envelope-refinement.mjs';

const statsWithoutEvents = ({events,stationEvents,...rest})=>rest;
function throughContinuity(control,treatment){
  const turn=(roads,a,b)=>turnAngle(roads[Math.abs(a)-1].points,roads[Math.abs(b)-1].points,a,b);
  const values=new Map();
  for(const walk of Object.values(control.patternPaths))for(let i=1;i<walk.length;i++){
    const a=walk[i-1],b=walk[i],key=a+':'+b;
    if(values.has(key))continue;
    const before=turn(control.corridors,a,b);
    if(before>25)continue;
    values.set(key,{arcs:[a,b],before,after:turn(treatment.corridors,a,b)});
  }
  const rows=[...values.values()],changed=rows.filter(r=>Math.abs(r.before-r.after)>.01);
  return {baselineThroughTurns:rows.length,changed:changed.length,
    over20Before:rows.filter(r=>r.before>20).length,over20After:rows.filter(r=>r.after>20).length,
    largestIncreases:changed.filter(r=>r.after>r.before).sort((a,b)=>(b.after-b.before)-(a.after-a.before)).slice(0,8)};
}
const percentile=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.ceil(q*a.length)-1];
const summarize=a=>({samples:a.length,median:percentile(a,.5),p95:percentile(a,.95)});
const countCrossings=(events,cohort)=>events.filter(e=>cohort.has(conflictIdentity(e.lines))).length;

export async function envelopeBenchmark({layout,options,base,w,h,views,key,out,traceIds,selectedPattern,metrics}) {
  const [primary,,camera]=views.find(([name])=>name===(key==='transjakarta'?'csw-asean-blok-m':'portland-central'));
  const pad=190,large={...camera,x:camera.x+pad,y:camera.y+pad},width=w+pad*2,height=h+pad*2;
  const measure=t=>t.length*6.3;
  const draw=(scene,opt,cam=camera,sw=w,sh=h)=>inkScene(scene,opt,sw,sh,cam,measure);
  const ribbonScene=draw(layout,{...options,labels:false,junctionAudit:'independent'},large,width,height);
  const treatment=refineEnvelopes(layout,ribbonScene,large,width,height,[pad,pad,w+pad,h+pad]);
  const test=treatment.layout;
  for(const [i,c] of layout.corridors.entries()){
    const {points,...identity}=c,{points:newPoints,...newIdentity}=test.corridors[i];
    assert.deepEqual(identity,newIdentity);
    assert.equal(points.length,newPoints.length);
  }
  for(const field of ['laneSlots','patternPaths','patternRoutes','stops','stationGroups','reference'])
    assert.equal(layout[field],test[field],field);
  const paddedBefore=draw(layout,options,large,width,height);
  const allBefore=finalInkAudit(paddedBefore,width,height,true);
  const paddedAfter=draw(test,options,large,width,height);
  const allAfter=finalInkAudit(paddedAfter,width,height,true);
  const through=throughContinuity(layout,test);
  const actual=new Map(paddedAfter.lines.map(l=>[ribbonIdentity(l),l]));
  for(const line of treatment.lines)assert.deepEqual(actual.get(ribbonIdentity(line))?.points,line.points,'Regenerated ribbon in full graph');
  const beforeById=new Map(ribbonScene.lines.map(l=>[ribbonIdentity(l),l]));
  let changedPorts=0;
  for(const line of paddedAfter.lines){
    const old=beforeById.get(ribbonIdentity(line));
    if(!old)continue;
    for(const at of [0,-1])if(Math.hypot(...line.points.at(at).map((v,i)=>v-old.points.at(at)[i]))>1e-6)changedPorts++;
  }
  const within=e=>e.at[0]>=pad&&e.at[0]<w+pad&&e.at[1]>=pad&&e.at[1]<h+pad;
  const cohort=new Set(allBefore.events.filter(e=>!e.connector&&within(e)).map(e=>conflictIdentity(e.lines)));
  const movementCohort=new Set(paddedBefore.joins.map(movementIdentity));
  const afterMovements=new Set(paddedAfter.joins.map(movementIdentity));
  const locations={};
  let primaryEvents=null;
  for (const [label,,cam] of views) {
    const opt={...options,laneMode:label==='full-network'?'compact':'detailed'};
    const before=draw(layout,opt,cam),after=draw(test,opt,cam);
    const a=finalInkAudit(before,w,h,true),b=finalInkAudit(after,w,h,true);
    const uses=scene=>[...new Set(scene.lines.flatMap(l=>l.routes))].sort();
    locations[label]={before:{...metrics(layout,cam,before),finalInk:statsWithoutEvents(a)},
      after:{...metrics(test,cam,after),finalInk:statsWithoutEvents(b)},
      visibleRoutesIdentical:JSON.stringify(uses(before))===JSON.stringify(uses(after))};
    const name=key+'-'+label;
    const view={width:w,height:h,cam,base:{k:base},opt,ctx:{measureText:t=>({width:measure(t)})}};
    for(const [nameSuffix,candidate] of [['targeted-ii',layout],['envelope',test]]){
      const svg=DiagramView.prototype.svg.call({...view,layout:candidate},key+' / '+label+' / '+nameSuffix);
      await writeFile(join(out,name+'-'+nameSuffix+'.svg'),svg);
      if(label===primary)for(const trip of traceIds)await writeFile(join(out,name+'-'+nameSuffix+'-trace-'+trip+'.svg'),
        DiagramView.prototype.svg.call({...view,layout:candidate,opt:{...opt,...selectedPattern(trip)}},'Route tracing / '+trip+' / '+nameSuffix));
    }
    if(label===primary)primaryEvents={before:a,after:b,afterLines:after.lines,afterJoins:after.joins};
  }
  const timeScene=scene=>{
    const build={...options,junctionAudit:null};
    const sample=(cam,opt=build)=>{const then=performance.now();draw(scene,opt,cam);return performance.now()-then;};
    const then=performance.now();
    draw({...scene},build);
    const cold=performance.now()-then;
    const pan=Array.from({length:20},(_,i)=>sample({...camera,x:camera.x+(i*13%41)-20,y:camera.y+(i*7%29)-14}));
    const selected=traceIds.length?traceIds.map(trip=>sample(camera,{...build,...selectedPattern(trip)})):[];
    return {freshLayoutPlanMs:cold,pan:summarize(pan),selected:selected.length?summarize(selected):null};
  };
  const timings={control:timeScene(layout),treatment:timeScene(test)};
  const summary={primary,viewport:[w,h],camera,padding:pad,diagnostic:{...treatment.diagnostic,changedPorts},
    fixedRibbonPairs:{pairs:cohort.size,
      before:countCrossings(allBefore.events.filter(e=>!e.connector),cohort),
      after:countCrossings(allAfter.events.filter(e=>!e.connector),cohort),
      haloBefore:statsWithoutEvents(allBefore),haloAfter:statsWithoutEvents(allAfter),
      outsideCropBefore:allBefore.events.filter(e=>!e.connector&&!within(e)).length,
      outsideCropAfter:allAfter.events.filter(e=>!e.connector&&!within(e)).length},
    fixedMovements:{
      control:movementCohort.size,common:[...movementCohort].filter(m=>afterMovements.has(m)).length,
      new:[...afterMovements].filter(m=>!movementCohort.has(m)).length,
      connectorEventsBefore:allBefore.events.filter(e=>e.connector&&e.lines.filter(l=>l.movement).every(l=>movementCohort.has(
        JSON.stringify([l.routes,l.movement.node,l.movement.arcs])))).length,
      connectorEventsAfter:allAfter.events.filter(e=>e.connector&&e.lines.filter(l=>l.movement).every(l=>movementCohort.has(
        JSON.stringify([l.routes,l.movement.node,l.movement.arcs])))).length},
    timings,through,locations};
  return {layout:test,events:primaryEvents,summary};
}

const cases=[
  {name:'A — North / ASEAN',ribbons:[[69,'8E'],[42,'13B']],angle:8.7},
  {name:'B — CSW 2',ribbons:[[2294,'L13E'],[2294,'8D']],angle:32.5},
  {name:'C — Pasar Santa',ribbons:[[44,'1P'],[45,'4K']],movement:[[44,45]],angle:14.6},
  {name:'D — Western terminal',ribbons:[[6080,'S21'],[6080,'JAK.102']],movement:[[6087,6081],[4388,6081]],angle:39.7},
  {name:'E — Blok M boarding bays',ribbons:[[4371,'1E'],[52,'P11']],angle:76.6},
  {name:'JAK.102-R04 — Arc 6950',ribbons:[[6949,'JAK.102']]},
];

export function caseEvidence(staged,layout,treatment,control,sourceShapes){
  const {camera,separator}=staged;
  const {gap}=strokeStyle(camera.k,false);
  const fit=p=>[p[0]*camera.k+camera.x,p[1]*camera.k+camera.y];
  const baselinePlan=lanePlan(control,'detailed',true),treatmentPlan=lanePlan(layout,'detailed',true);
  const roads=new Map(staged.corridor.map(c=>[c.id,c]));
  const raw=new Map(staged.cartographic.map(c=>[c.id,c]));
  const caseRoutes=new Set(cases.flatMap(c=>c.ribbons.map(r=>r[1])));
  const exactGeography = sourceShapes.filter(g=>caseRoutes.has(g.route)).map(g=>({route:g.route,key:g.key,points:g.coords.map(xy=>fit(diagramPoint(xy,control.reference)))}));
  const geometry=(scene,[id,route])=>scene.find(l=>l.segment===id&&l.routes.includes(route));
  const match=(l,s,arc)=>l.routes.includes(s[1])&&(arc?JSON.stringify(l.movement?.arcs)===JSON.stringify(arc):l.kind==='ribbon'&&l.segment===s[0]);
  const intersects=(a,b)=>a.flatMap((p,i)=>i?b.flatMap((q,j)=>{
    const c=j&&segmentContact(a[i-1],p,b[j-1],q);
    return c?.crossing?[{at:c.crossing,angle:Math.asin(c.sine)*180/Math.PI}]:[];
  }):[]);
  return cases.map(c=>{
    const [a,b]=c.ribbons;
    const near=([x,y])=>{
      const points=[...raw.get(a[0]).points,...(b?raw.get(b[0]).points:[])];
      return x>=Math.min(...points.map(p=>p[0]))-30&&x<=Math.max(...points.map(p=>p[0]))+30&&
        y>=Math.min(...points.map(p=>p[1]))-30&&y<=Math.max(...points.map(p=>p[1]))+30;
    };
    const crossingSample=new Map();
    if(b&&a[0]!==b[0])for(const g of exactGeography.filter(g=>g.route===a[1])){
      for(const h of exactGeography.filter(h=>h.route===b[1])){
        for(const e of intersects(g.points,h.points).filter(e=>near(e.at))){
          const id=JSON.stringify([g.key,h.key,e.at.map(n=>Math.round(n/2))]);
          if(!crossingSample.has(id))crossingSample.set(id,{...e,shapes:[g.key,h.key]});
        }
      }
    }
    const find=data=>data.filter(e=>e.lines.some(l=>match(l,a,c.movement?.[0]))&&b&&e.lines.some(l=>match(l,b,c.movement?.[1])));
    const stage=id=>{
      const old=roads.get(id),center=old.points;
      const before=staged.offset.filter(l=>l.segment===id);
      const after=treatment.afterLines.filter(l=>l.segment===id);
      const slot=l=>old.slots[old.routes.indexOf(l.routes[0])];
      return {id,nodes:[old.a,old.b],beforeCenter:center,preDeformation:raw.get(id)?.points,
        afterCenter:layout.corridors[id].points.map(fit),routeSlots:Object.fromEntries(old.routes.map((r,i)=>[r,old.slots[i]])),
        preliminaryReserves:staged.reserves[id],
        preliminaryCenteredWidthPx:bundleEnvelope(staged.reserves[id])*camera.k,
        nominalCenteredWidthFromDrawnGroupsPx:bundleEnvelope(before.length)*camera.k,
        occupiedStraightIntervalPx:occupiedInterval(before.map(slot),before,gap,separator),
        before:c.ribbons.filter(r=>r[0]===id).map(r=>geometry(before,r)),
        after:c.ribbons.filter(r=>r[0]===id).map(r=>geometry(after,r)),
        geometrySteps:c.ribbons.filter(r=>r[0]===id).map(([,route])=>{
          const stages=[];
          const final=lanePoints(baselinePlan,id,route,center,gap,r=>stages.push(r));
          const treatmentStages=[];
          lanePoints(treatmentPlan,id,route,layout.corridors[id].points.map(fit),gap,r=>treatmentStages.push(r));
          return {route,slot:baselinePlan.slot(id,route),nominalOffsetPx:baselinePlan.slot(id,route)*gap,final,
            stages,treatmentStages};
        })};
    };
    const sections=(center,ink,ribbons)=>lateralOrder(center,ribbons.map(r=>geometry(ink,r)),ribbons.map(
      ([id,route])=>roads.get(id).slots[roads.get(id).routes.indexOf(route)]),gap);
    const one=c.ribbons.length===2&&a[0]===b[0]&&!c.movement;
    const movement=(lines,i)=>lines.filter(l=>l.routes.includes(c.ribbons[i][1])&&
      JSON.stringify(l.audit?.arcs)===JSON.stringify(c.movement[i]));
    return {...c,beforeCrossings:find(treatment.before.events),afterCrossings:find(treatment.after.events),
      beforeMovements:c.movement?.map((_,i)=>movement(staged.connectors,i)),
      afterMovements:c.movement?.map((_,i)=>movement(treatment.afterJoins,i)),
      corridors:[...new Set(c.ribbons.map(([id])=>id))].map(stage),
      geographicCrossingsNearPreDeformationCenterlines:[...crossingSample.values()],
      preCenterlineCrossings:b&&a[0]!==b[0]?intersects(raw.get(a[0]).points,raw.get(b[0]).points):[],
      postCenterlineCrossings:b&&a[0]!==b[0]?intersects(roads.get(a[0]).points,roads.get(b[0]).points):[],
      directedCrossSections:one?{before:sections(roads.get(a[0]).points,staged.offset,c.ribbons),
        after:sections(layout.corridors[a[0]].points.map(fit),treatment.afterLines,c.ribbons)}:undefined};
  });
}
