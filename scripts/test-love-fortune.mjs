import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex} from "../engine/interpretation-data.js";
import {compileLoveEntries,buildLoveFortune,loveHintSupportsAction} from "../engine/love-fortune.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {buildTimetableBlock,presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const configs=await loadConfigs("./config/"),index=createInterpretationIndex(configs),entries=compileLoveEntries(configs,index);
assert.equal(entries.size,480);
const forbiddenNight=new Set("line phone date dating_search marriage_search approach confession physical_affection socializing outing meal gift affection discussion consultation reconciliation conversation hobby".split(" "));
const available=new Set([...index.actions.values()].filter(a=>a.categories.includes("love")).map(a=>a.id));
for(const e of entries.values()){
  assert.ok(e.guidance&&e.hint&&e.quietHint&&!Object.hasOwn(e,"quietGuidance"));
  assert.ok(![e.hint,e.quietHint].some(t=>t.includes("のもおすすめです。")||t.includes("起きている時間なら")));
  assert.ok(e.action_ids.length&&e.quiet_action_ids.length);
  assert.ok([...e.action_ids,...e.quiet_action_ids].every(id=>available.has(id)));
  assert.ok(!e.quiet_action_ids.some(id=>forbiddenNight.has(id)));
  assert.ok(e.action_ids.every(id=>loveHintSupportsAction(e.hint,id)));
  assert.ok(e.quiet_action_ids.every(id=>loveHintSupportsAction(e.quietHint,id)));
  const original=index.aspects.get(e.id)??index.states.get(e.id);
  assert.equal(e.meaning,original.meaning);
}
const invalid=structuredClone(configs);delete invalid.loveInterpretations.pairs.sun_moon;
assert.throws(()=>compileLoveEntries(invalid,index),/恋愛対人運/);
const invalidNight=structuredClone(configs);invalidNight.loveInterpretations.overrides["venus_mars:sextile"]={quiet_action_ids:["date"]};
assert.throws(()=>compileLoveEntries(invalidNight,index),/恋愛対人運/);
// All these options remain available when actually grounded, not assigned
// simply because the reader selected the relationship category.
for(const id of ["date","conversation","hobby","personal_time","physical_affection","dating_search","marriage_search","confession","gift","reconciliation","line","phone"]){
  assert.ok([...entries.values()].some(e=>e.action_ids.includes(id)||e.quiet_action_ids.includes(id)),id+" is represented by relevant interpretations");
}
assert.ok(!loveHintSupportsAction("次のデートの予定を考えてみましょう。","date"));
assert.ok(!loveHintSupportsAction("好きな人とのデートの予定を考えてみましょう。","date"));
assert.ok(!loveHintSupportsAction("スキンシップを楽しんでみましょう。","physical_affection"));
const planningOnly=structuredClone(configs);
planningOnly.loveInterpretations.overrides["venus_mars:sextile"]={hint:"次のデートの予定を考えてみましょう。",action_ids:["date"]};
const planned=compileLoveEntries(planningOnly,index).get("venus_mars:sextile");
assert.ok(planned.action_ids.includes("planning")&&!planned.action_ids.includes("date"));
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
let rawCount=0,shown=0,combined=0,voidCount=0,night=0,enjoyment=0,distinct=new Set();
for(const day of ["2026-12-11","2026-12-18","2026-12-19","2026-12-20","2026-12-31","2027-01-01","2027-07-09","2027-07-10","2027-12-15"]){
  const a=new Date(day+"T00:00:00+09:00"),b=new Date(+a+86400000),schedule=await buildJsonSchedule(store,a,b,configs,{semanticProse:false});
  // Regressions from the editorial review of the actual Aries timetable.
  if(day==="2026-12-19"){
    const dawn=selectPresentedFortune(schedule,0,new Date(day+"T05:00:00+09:00"),"love").periodAdvice;
    assert.equal(dawn.guidance,"気持ちを落ち着けて言葉にしたり、人の話に耳を傾けたりしやすそうです。");
    assert.equal(dawn.hint,"普段なかなか言葉にできない気持ちがあれば、文章にしてみましょう。");
    assert.deepEqual(new Set(dawn.actions.map(a=>a.id)),new Set(["self_expression"]));
    const evening=selectPresentedFortune(schedule,0,new Date(day+"T19:00:00+09:00"),"love").periodAdvice;
    assert.equal(evening.guidance,"人との交流や一緒に過ごす時間を楽しみたい気持ちが高まりそうです。");
    assert.ok(evening.hint.includes("出かけたり")&&evening.hint.includes("食事や趣味を楽しんだり"));
    assert.ok(evening.actions.some(a=>a.id==="meal")&&evening.actions.some(a=>["hobby","date"].includes(a.id)));
    if(process.argv.includes("--sample"))console.log(JSON.stringify(presentationFortunes(schedule,0,"love").map(p=>({start:p.startTime,end:p.endTime,stars:p.periodAdvice.stars,meaning:p.periodAdvice.meaning,guidance:p.periodAdvice.guidance,hint:p.periodAdvice.hint,actions:p.periodAdvice.actions.map(a=>a.label)})),null,2));
  }
  for(const block of schedule.blocks){
    assert.equal(block.loveTimetable.length,12);
    const alternate=buildTimetableBlock(block,configs,index,!block.timetable[0].quiet);
    for(const [i,p] of block.loveTimetable.entries()){
      const opposite=buildLoveFortune(alternate[i],block,index,entries);
      for(const k of ["stars","meaning","guidance","hint_label","influenceIds","ruleId"])assert.deepEqual(p.periodAdvice[k],opposite.periodAdvice[k],"same sky across day/night");
      rawCount++;
      assert.deepEqual(p,buildLoveFortune(block.timetable[i],block,index,entries));
      assert.equal(p.category,"love");assert.equal(p.signIndex,i);
      assert.deepEqual(p.allInfluences,block.timetable[i].allInfluences);
      assert.ok(!p.periodAdvice.hint.includes("のもおすすめです。"));
      assert.ok(![p.periodAdvice.meaning,p.periodAdvice.guidance,p.periodAdvice.hint].some(t=>t.includes("起きている時間なら")));
      const advice=p.periodAdvice,all=new Map(p.allInfluences.map(c=>[c.id,c]));
      assert.notEqual(advice.guidance,block.timetable[i].periodAdvice.guidance);
      assert.notEqual(advice.guidance,advice.hint);
      assert.ok(advice.influenceIds.includes(advice.anchorId));
      assert.deepEqual(advice.stars,advice.influenceIds.map(id=>all.get(id).title));
      assert.ok(advice.actions.length&&advice.actions.length<=4);
      for(const action of advice.actions){
        distinct.add(action.id);assert.ok(available.has(action.id)&&action.evidenceIds.length);
        assert.ok(loveHintSupportsAction(advice.hint,action.id));
        if(["conversation","hobby","meal","date","personal_time"].includes(action.id))enjoyment++;
        for(const id of action.evidenceIds){
          assert.ok(advice.influenceIds.includes(id));
          const entry=entries.get(all.get(id).interpretationId);
          assert.ok((p.quiet?entry.quiet_action_ids:entry.action_ids).includes(action.id));
        }
        if(p.quiet)assert.ok(!forbiddenNight.has(action.id));
      }
      if(block.vocActive){assert.ok(advice.influenceIds.some(id=>all.get(id).type==="voc"));voidCount++;}
      if(p.quiet)night++;
      if(advice.ruleId.startsWith("love:combined")){assert.ok(advice.influenceIds.length>=2);for(const id of advice.influenceIds.filter(id=>!all.get(id).linkedTo))assert.ok(advice.actions.some(a=>a.evidenceIds.includes(id)));combined++;}
    }
  }
  for(let i=0;i<12;i++){
    const periods=presentationFortunes(schedule,i,"love");
    assert.equal(periods[0].startTime,schedule.startTime);assert.equal(periods.at(-1).endTime,schedule.endTime);
    for(const [j,p] of periods.entries()){
      if(j)assert.equal(periods[j-1].endTime,p.startTime);
      const now=new Date(+new Date(p.startTime)+1);
      assert.deepEqual(selectPresentedFortune(schedule,i,now,"love").periodAdvice,p.periodAdvice);
      shown++;
    }
  }
}
assert.ok(combined&&night&&voidCount&&enjoyment&&distinct.size>=12);
console.log("PASS: 480 love interpretations, "+rawCount+" real raw fortunes, "+shown+" displayed periods, "+combined+" integrated cases, "+night+" quiet cases, "+voidCount+" VOC cases, "+distinct.size+" distinct action tags, "+enjoyment+" enjoyment-related action selections.");
