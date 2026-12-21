import {overallHintSupportsAction} from "../engine/overall-advice-fit.js";
import {actionFamily} from "../engine/action-selection.js";
import {requiredContext,requiredBoundary,isLunar} from "../engine/period-advice.js";
import {buildTimetableBlock,selectCurrentFortune,quietHours,presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
import {eventPriority,aspectWindows} from "../engine/event-priority.js";
import {createInterpretationIndex,quietActionIds,blockedActionIds} from "../engine/interpretation-data.js";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {loadConfigs} from "../engine/config-loader.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://example.test/oz/index.html"};
globalThis.fetch=async path=>new Response(await fs.readFile(path));
const fetcher=async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,"")));
const store=EphemerisStore.create("./data/ephemeris/",fetcher);
const configs=await loadConfigs("./config/"),dictionary=createInterpretationIndex(configs);
assert.equal(eventPriority({type:"aspect",bodies:["sun","mars"],angle:90}),eventPriority({type:"aspect",bodies:["sun","mars"],angle:120}));
const fake={calculatePositions:t=>({planets:{sun:{longitude:0},moon:{longitude:(350+20*t/3600000)%360}}})};
const synthetic=aspectWindows(fake,0,3600000,{aspects:{aspects:[{id:"conjunction",angle:0,default_orb_degrees:5}]}});
assert.equal(synthetic.length,1);
const left=aspectWindows(fake,0,1800000,{aspects:{aspects:[{id:"conjunction",angle:0,default_orb_degrees:5}]}});
const right=aspectWindows(fake,1800000,3600000,{aspects:{aspects:[{id:"conjunction",angle:0,default_orb_degrees:5}]}});
assert.equal(left[0].endTime,right[0].startTime);assert.ok(left[0].clippedEnd&&right[0].clippedStart);
assert.ok(Math.abs(Date.parse(synthetic[0].startTime)-900000)<=1);
assert.ok(Math.abs(Date.parse(synthetic[0].endTime)-2700000)<=1);
let total=0;
for(const day of ["2026-12-11","2026-12-18","2026-12-31","2027-01-01","2027-07-09","2027-07-10","2027-12-15"]){
 const a=Date.parse(day+"T00:00:00+09:00"),b=a+86400000;
 const s=await buildJsonSchedule(store,a,b,configs,{semanticProse:false});
 assert.ok(!("dailyPoints" in s));
 if(day==="2027-07-10")assert.ok(s.events.some(e=>e.type==="station"&&e.body==="neptune"));
 assert.equal(Date.parse(s.blocks[0].startTime),a);assert.equal(Date.parse(s.blocks.at(-1).endTime),b);
 assert.deepEqual(s.blocks.flatMap(x=>x.events),s.events);
 for(const e of s.events){assert.ok(e.priority>0);assert.equal(e.signRelevance.length,12);}
 for(const w of s.windows){assert.ok(Date.parse(w.startTime)>=a&&Date.parse(w.endTime)<=b&&Date.parse(w.startTime)<Date.parse(w.endTime));}
 for(let i=0;i<s.blocks.length;i++){
  const x=s.blocks[i];assert.ok(x.durationMinutes>0);if(i)assert.equal(x.startTime,s.blocks[i-1].endTime);
  assert.ok(!("fortuneData" in x));assert.equal(x.timetable.length,12);
  assert.deepEqual(x.timetable,buildTimetableBlock(x,configs,dictionary));
  for(const p of x.timetable){
   assert.equal(p.startTime,x.startTime);assert.equal(p.endTime,x.endTime);
   assert.equal(selectCurrentFortune(s,p.signIndex,x.startTime),p);
   assert.ok(p.groups.length&&p.groups.length<=3&&p.actions.length);
   assert.equal(p.influences.some(z=>z.type==="voc"),x.vocActive);
   const all=new Map(p.allInfluences.map(z=>[z.id,z]));
   for(const z of p.allInfluences){
    assert.ok(z.title&&z.meaning&&z.evidence&&z.interpretationId);
    assert.ok(z.evidence.houses.every(h=>h.house>=1&&h.house<=12));
    if(z.type==="aspect")assert.ok(x.activeInfluences.some(w=>w.aspectType===z.evidence.aspectType&&w.bodies.join()===z.evidence.bodies.join())||z.evidence.exactEvents.length);
    if(z.linkedTo)assert.ok(all.has(z.linkedTo));
   }
   const eventIds=new Set(p.allInfluences.flatMap(z=>[z.evidence.event,...(z.evidence.events??[]),...(z.evidence.exactEvents??[]),...(z.evidence.relatedEvents??[])]).filter(Boolean).map(e=>e.id));
   for(const event of x.events)assert.ok(eventIds.has(event.id),"exact event retained: "+event.id);
   const advice=p.periodAdvice;
   assert.ok(advice.meaning&&advice.guidance&&advice.hint&&advice.hint_label);
   assert.ok(![advice.meaning,advice.guidance,advice.hint].some(t=>t.includes("起きている時間なら")));
   assert.ok(advice.influenceIds.includes(advice.anchorId));
   assert.deepEqual(advice.stars,advice.influenceIds.map(id=>all.get(id).title));
   assert.ok(advice.actions.length&&advice.actions.length<=5);
   for(const action of advice.actions){
     assert.ok(overallHintSupportsAction(advice.hint,action.id),action.id+" does not fit hint: "+advice.hint);
    assert.ok(action.evidenceIds.length&&dictionary.actions.has(action.id)&&!blockedActionIds.has(action.id)&&action.categories.includes("overall"));
    for(const id of action.evidenceIds){
     assert.ok(advice.influenceIds.includes(id));
     const source=all.get(id),entry=dictionary.aspects.get(source.interpretationId)??dictionary.states.get(source.interpretationId);
     assert.ok(entry.action_ids.includes(action.id));if(p.quiet)assert.ok(quietActionIds.has(action.id)&&entry.quiet_action_ids.includes(action.id));
    }
   }
   for(const influence of p.influences)if(requiredContext(influence))
    assert.ok(advice.influenceIds.includes(influence.id));
   for(const group of p.groups){
    assert.ok(group.guidance&&group.hint&&group.hint_label&&group.actions.length);
    for(const action of group.actions){
     assert.ok(dictionary.actions.has(action.id)&&!blockedActionIds.has(action.id));
     if(p.quiet)assert.ok(quietActionIds.has(action.id));
     for(const id of action.evidenceIds){
      assert.ok(group.influenceIds.includes(id));
      const source=all.get(id),entry=dictionary.aspects.get(source.interpretationId)??dictionary.states.get(source.interpretationId);
      assert.ok(entry.action_ids.includes(action.id));if(p.quiet)assert.ok(entry.quiet_action_ids.includes(action.id));
     }
    }
   }
  }
  for(const w of x.activeInfluences)for(const rel of w.signRelevance){assert.ok(rel.houses.every(h=>h.house>=1&&h.house<=12));assert.ok(Object.values(rel.relevance).every(v=>Number.isFinite(v)&&v>=0));}
  total+=x.timetable.length;
 }
 for(let sign=0;sign<12;sign++){
  const visible=presentationFortunes(s,sign);
  assert.equal(Date.parse(visible[0].startTime),a);
  assert.equal(Date.parse(visible.at(-1).endTime),b);
  assert.deepEqual(visible.flatMap(f=>f.sourceFortunes),s.blocks.map(x=>x.timetable[sign]));
  for(let i=0;i<visible.length;i++){
   const f=visible[i];
   if(i)assert.equal(f.startTime,visible[i-1].endTime);
   assert.deepEqual(selectPresentedFortune(s,sign,f.startTime),f);
   const hour=new Date(f.startTime).getHours();
   assert.equal(f.quiet,hour<6||hour>=22);
   for(const [j,source] of f.sourceFortunes.entries()){
    assert.equal(source.quiet,quietHours(source));
    if(j)assert.ok(!source.allInfluences.some(requiredBoundary),"meaningful state transitions keep their own boundary");
    // Every displayed influence and recommendation is supported throughout
    // the merged period, not extrapolated from its first raw block.
    const bridge=f.editorialBridges.some(b=>b.startTime<=source.startTime&&source.endTime<=b.endTime);
    if(bridge){
      assert.ok(!source.allInfluences.some(requiredBoundary));
      const active=new Map(source.allInfluences.map(c=>[c.id,c]));
      assert.ok(f.periodAdvice.influenceIds.every(id=>active.has(id)&&
        (active.get(id).type!=="aspect"||active.get(id).continuityStrength>=0.4)));
      assert.ok(f.periodAdvice.actions.every(a=>a.evidenceIds.every(id=>active.has(id))));
    }else{
      assert.deepEqual(source.periodAdvice.stars,f.periodAdvice.stars);
      assert.deepEqual([source.periodAdvice.meaning,source.periodAdvice.guidance,source.periodAdvice.hint_label,source.periodAdvice.hint,source.periodAdvice.actions.map(a=>a.label)],
        [f.periodAdvice.meaning,f.periodAdvice.guidance,f.periodAdvice.hint_label,f.periodAdvice.hint,f.periodAdvice.actions.map(a=>a.label)]);
    }
    assert.deepEqual(selectPresentedFortune(s,sign,source.startTime),f);
   }
  }
 }
 if(day==="2026-12-18"){
  const example=selectPresentedFortune(s,0,day+"T17:25:00+09:00");
  assert.deepEqual(example.periodAdvice.stars,["太陽と木星のトライン","水星の射手座滞在","月と土星のコンジャンクション"]);
  assert.equal(example.periodAdvice.ruleId,"learning-in-practice");
  assert.ok(example.periodAdvice.guidance.includes("これまでの経験を活かしながら"));
  const daytime=example.periodAdvice.actions.map(a=>a.id);
  assert.ok(daytime.includes("housework")&&daytime.includes("task")&&daytime.includes("skill"));
  assert.ok(new Set(daytime.map(actionFamily)).size>=4);
  const early=selectPresentedFortune(s,0,day+"T01:00:00+09:00").periodAdvice;
  assert.ok(early.actions.some(a=>a.id==="relaxation"));
  assert.ok(early.actions.some(a=>a.id==="hobby"||a.id==="creation"));
  assert.ok(!early.actions.some(a=>["study","review"].includes(a.id)));
  const morning=selectPresentedFortune(s,0,day+"T07:00:00+09:00").periodAdvice;
  assert.ok(morning.actions.some(a=>a.id==="tidying")&&morning.actions.some(a=>a.id==="reflection"));
  const night=selectPresentedFortune(s,0,day+"T22:30:00+09:00").periodAdvice;
  assert.ok(night.actions.some(a=>a.id==="tidying")&&night.actions.some(a=>a.id==="hobby"));
  const visibleExample=presentationFortunes(s,0);
  const labels=visibleExample.flatMap(f=>f.periodAdvice.actions.map(a=>a.id));
  assert.equal(visibleExample.length,6);
  assert.ok(labels.filter(id=>["study","review","skill"].includes(id)).length<labels.length/2);
  assert.equal(example.quiet,false);
  assert.ok(isLunar(example.allInfluences.find(i=>i.id===example.periodAdvice.anchorId)));
  for(const clock of ["12:10","14:21","17:25","18:00"]){
   const same=selectPresentedFortune(s,0,day+"T"+clock+":00+09:00");
   assert.equal(same.startTime,example.startTime);
   assert.equal(same.endTime,example.endTime);
   assert.deepEqual(same.periodAdvice,example.periodAdvice);
  }
  assert.ok(example.sourceFortunes.some(f=>f.allInfluences.some(i=>i.interpretationId==="moon_saturn:conjunction"&&i.evidence.exactEvents?.length)));
  assert.ok(s.adviceBoundaries.length>0&&s.adviceBoundaries.every(e=>e.editorial&&!s.events.some(x=>x.id===e.id)));
  assert.ok(presentationFortunes(s,0).length<11,"repeated ordinary exact contacts do not create redundant displayed periods");
  const allDayWindows=s.windows.filter(w=>w.bodies.join()==="moon,saturn"&&w.aspectType==="conjunction");
  assert.equal(allDayWindows.length,1);
  assert.equal(Date.parse(allDayWindows[0].startTime),a);
  assert.equal(Date.parse(allDayWindows[0].endTime),b);
 }
 console.log("PRESENTATION_REVIEW "+JSON.stringify({day,blocks:presentationFortunes(s,0).map(f=>({startTime:f.startTime,endTime:f.endTime,quiet:f.quiet,advice:{...f.periodAdvice,actions:f.periodAdvice.actions.map(a=>a.label)}}))}));
 assert.equal(selectCurrentFortune(s,0,b),null);
 console.log("TIMETABLE_REVIEW "+JSON.stringify({day,blocks:s.blocks.map(x=>({startTime:x.startTime,endTime:x.endTime,groups:x.timetable[0].groups.map(g=>({stars:g.influences.map(i=>i.title),guidance:g.guidance,hint:g.hint,actions:g.actions.map(a=>a.label)}))}))}));
 console.log(day,s.blocks.length,"blocks",s.events.length,"events, 12 timetable fortunes per block: passed");
}
console.log(total,"real-ephemeris timetable results: passed");

