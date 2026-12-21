import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex,blockedActionIds} from "../engine/interpretation-data.js";
import {compileWorkEntries,buildWorkFortune,workHintSupportsAction,workNightIds} from "../engine/work-fortune.js";
import {compileLoveEntries,buildLoveFortune} from "../engine/love-fortune.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {buildTimetableBlock,presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const configs=await loadConfigs("./config/"),index=createInterpretationIndex(configs),work=compileWorkEntries(configs,index);
assert.equal(work.entries.size,480);
const love=compileLoveEntries(configs,index);
const fixedInterpretation=p=>({stars:p.periodAdvice.stars,meaning:p.periodAdvice.meaning,guidance:p.periodAdvice.guidance,
  label:p.periodAdvice.hint_label,rule:p.periodAdvice.ruleId,anchor:p.periodAdvice.anchorId,ids:p.periodAdvice.influenceIds});
function assertSameInterpretation(a,b){
  assert.notEqual(a.quiet,b.quiet);
  assert.deepEqual(fixedInterpretation(a),fixedInterpretation(b),"The same sky must have the same interpretation in day/night modes.");
}
let lifestyleChecks=0;
const available=new Set([...index.actions.values()].filter(a=>a.categories.includes("work")&&!blockedActionIds.has(a.id)).map(a=>a.id));
const forbidden=/起きている時間なら|するのもおすすめです。/;
for(const e of work.entries.values()){
  assert.equal(e.meaning,(index.aspects.get(e.id)??index.states.get(e.id)).meaning);
  assert.notEqual(e.guidance,e.hint);assert.notEqual(e.guidance,e.quietHint);assert.ok(!Object.hasOwn(e,"quietGuidance"));
  assert.ok(![e.guidance,e.hint,e.quietHint].some(t=>forbidden.test(t)));
  for(const [hint,actions,quiet] of [[e.hint,e.action_ids,false],[e.quietHint,e.quiet_action_ids,true]]){
    assert.ok(actions.length);
    for(const id of actions){assert.ok(available.has(id));assert.ok(workHintSupportsAction(hint,id));if(quiet)assert.ok(workNightIds.has(id));}
  }
}
const broken=structuredClone(configs);delete broken.workInterpretations.pairs.sun_moon;
assert.throws(()=>compileWorkEntries(broken,index),/仕事運/);
const bad=structuredClone(configs);bad.workInterpretations.overrides["moon_mercury:trine"].quiet_action_ids=["business_talk"];
assert.throws(()=>compileWorkEntries(bad,index),/仕事運/);
const unrelated=structuredClone(configs);unrelated.workInterpretations.overrides["moon_mercury:trine"].action_ids=["sales"];
assert.throws(()=>compileWorkEntries(unrelated,index),/仕事運/);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
let raw=0,shown=0,combined=0,night=0,voc=0,shift=0;const distinct=new Set();
for(const day of ["2026-12-11","2026-12-18","2026-12-19","2026-12-20","2026-12-31","2027-01-01","2027-07-09","2027-07-10","2027-12-15"]){
  const a=new Date(day+"T00:00:00+09:00"),b=new Date(+a+86400000),schedule=await buildJsonSchedule(store,a,b,configs,{semanticProse:false});
  for(const block of schedule.blocks){
    assert.equal(block.workTimetable.length,12);
    const alternate=buildTimetableBlock(block,configs,index,!block.timetable[0].quiet);
    for(const [i,f] of alternate.entries()){
      assertSameInterpretation(block.timetable[i],f);
      assertSameInterpretation(block.loveTimetable[i],buildLoveFortune(f,block,index,love));
      assertSameInterpretation(block.workTimetable[i],buildWorkFortune(f,block,index,work));
      lifestyleChecks+=3;
    }
    for(const [i,p] of block.workTimetable.entries()){
      raw++;assert.deepEqual(p,buildWorkFortune(block.timetable[i],block,index,work));
      assert.equal(p.category,"work");assert.equal(p.signIndex,i);
      assert.deepEqual(p.allInfluences,block.timetable[i].allInfluences);
      const advice=p.periodAdvice,all=new Map(p.allInfluences.map(c=>[c.id,c]));
      assert.notEqual(advice.guidance,advice.hint);
      assert.ok(![advice.guidance,advice.hint].some(t=>forbidden.test(t)));
      assert.ok(advice.influenceIds.includes(advice.anchorId));
      assert.deepEqual(advice.stars,advice.influenceIds.map(id=>all.get(id).title));
      assert.ok(advice.actions.length&&advice.actions.length<=4);
      for(const action of advice.actions){
        distinct.add(action.id);assert.ok(available.has(action.id)&&action.evidenceIds.length);
        assert.ok(workHintSupportsAction(advice.hint,action.id));
        for(const id of action.evidenceIds){
          assert.ok(advice.influenceIds.includes(id));
          const e=work.entries.get(all.get(id).interpretationId);
          assert.ok((p.quiet?e.quiet_action_ids:e.action_ids).includes(action.id));
        }
        if(p.quiet){assert.ok(workNightIds.has(action.id));if(["task","handover","administration"].includes(action.id))shift++;}
      }
      if(block.vocActive){assert.ok(advice.influenceIds.some(id=>all.get(id).type==="voc"));voc++;}
      if(p.quiet)night++;
      if(advice.ruleId.startsWith("work:combined")){
        assert.ok(advice.influenceIds.length>=2);
        for(const id of advice.influenceIds.filter(id=>!all.get(id).linkedTo))assert.ok(advice.actions.some(a=>a.evidenceIds.includes(id)));
        combined++;
      }
    }
  }
  for(let i=0;i<12;i++){
    const periods=presentationFortunes(schedule,i,"work");
    assert.equal(periods[0].startTime,schedule.startTime);assert.equal(periods.at(-1).endTime,schedule.endTime);
    for(const [j,p] of periods.entries()){
      if(j)assert.equal(periods[j-1].endTime,p.startTime);
      const now=new Date(+new Date(p.startTime)+1);
      assert.deepEqual(selectPresentedFortune(schedule,i,now,"work").periodAdvice,p.periodAdvice);
      shown++;
    }
    if(day==="2026-12-19"&&i===0&&process.argv.includes("--sample")){
      const time=t=>new Date(t).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit",hour12:false});
      console.log(periods.map(p=>({time:time(p.startTime)+"〜"+time(p.endTime),stars:p.periodAdvice.stars,guidance:p.periodAdvice.guidance,hint:p.periodAdvice.hint,actions:p.periodAdvice.actions.map(a=>a.label)})));
    }
  }
}
assert.ok(combined&&night&&voc&&shift&&distinct.size>=14);
console.log("PASS: "+lifestyleChecks+" same-sky day/night checks across all three categories.");
console.log("PASS: 480 work interpretations, "+raw+" real raw fortunes, "+shown+" displayed periods, "+combined+" integrated cases, "+night+" night cases, "+shift+" night-shift action selections, "+voc+" VOC cases, "+distinct.size+" distinct actions.");
