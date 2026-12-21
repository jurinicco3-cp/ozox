import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex,blockedActionIds} from "../engine/interpretation-data.js";
import {compileMoneyEntries,buildMoneyFortune,moneyHintSupportsAction,moneyNightIds} from "../engine/money-fortune.js";
import {requiredBoundary} from "../engine/period-advice.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {buildTimetableBlock,presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const configs=await loadConfigs("./config/"),index=createInterpretationIndex(configs),money=compileMoneyEntries(configs,index);
assert.equal(money.entries.size,480);
const fixedInterpretation=p=>({stars:p.periodAdvice.stars,meaning:p.periodAdvice.meaning,guidance:p.periodAdvice.guidance,
  label:p.periodAdvice.hint_label,rule:p.periodAdvice.ruleId,anchor:p.periodAdvice.anchorId,ids:p.periodAdvice.influenceIds});
function assertSameInterpretation(a,b){
  assert.notEqual(a.quiet,b.quiet);
  assert.deepEqual(fixedInterpretation(a),fixedInterpretation(b),"The same sky must have the same interpretation in day/night modes.");
}
let lifestyleChecks=0;
const available=new Set([...index.actions.values()].filter(a=>a.categories.includes("money")&&!blockedActionIds.has(a.id)).map(a=>a.id));
const forbidden=/起きている時間なら|するのもおすすめです。|お金の仕組み/;
for(const e of money.entries.values()){
  assert.equal(e.meaning,(index.aspects.get(e.id)??index.states.get(e.id)).meaning);
  assert.notEqual(e.guidance,e.hint);assert.notEqual(e.guidance,e.quietHint);assert.ok(!Object.hasOwn(e,"quietGuidance"));
  assert.ok(![e.guidance,e.hint,e.quietHint].some(t=>forbidden.test(t)));
  for(const [hint,actions,quiet] of [[e.hint,e.action_ids,false],[e.quietHint,e.quiet_action_ids,true]]){
    assert.ok(actions.length);
    for(const id of actions){assert.ok(available.has(id));assert.ok(moneyHintSupportsAction(hint,id));if(quiet)assert.ok(moneyNightIds.has(id));}
  }
}
const broken=structuredClone(configs);delete broken.moneyInterpretations.pairs.sun_moon;
assert.throws(()=>compileMoneyEntries(broken,index),/金運/);
const bad=structuredClone(configs);bad.moneyInterpretations.overrides["moon_mercury:trine"]={quiet_action_ids:["shopping"]};
assert.throws(()=>compileMoneyEntries(bad,index),/金運/);
const forbiddenAction=structuredClone(configs);forbiddenAction.moneyInterpretations.overrides["moon_mercury:trine"]={action_ids:["asset_operation"]};
assert.throws(()=>compileMoneyEntries(forbiddenAction,index),/金運/);
const unrelated=structuredClone(configs);unrelated.moneyInterpretations.overrides["moon_mercury:trine"]={action_ids:["sale_review"]};
assert.throws(()=>compileMoneyEntries(unrelated,index),/金運/);
const unsafeEnjoyment=structuredClone(configs);
unsafeEnjoyment.moneyInterpretations.pairs.moon_jupiter[2]="趣味や外食を楽しんでみましょう。";
assert.throws(()=>compileMoneyEntries(unsafeEnjoyment,index),/金運/);
const unsafeShared=structuredClone(configs);
unsafeShared.moneyInterpretations.shared_hint_pairs.push("moon_jupiter");
assert.throws(()=>compileMoneyEntries(unsafeShared,index),/金運/);
for(const id of ["hobby","dining_out","leisure"])assert.ok(!moneyNightIds.has(id));
const signature=f=>JSON.stringify([f.periodAdvice.stars,f.periodAdvice.meaning,f.periodAdvice.guidance,f.periodAdvice.hint_label,f.periodAdvice.hint,f.periodAdvice.actions.map(a=>a.id)]);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
let raw=0,shown=0,combined=0,night=0,voc=0,mixed=0,enjoyment=0;const distinct=new Set();
for(const day of ["2026-12-11","2026-12-18","2026-12-19","2026-12-20","2026-12-31","2027-01-01","2027-07-09","2027-07-10","2027-12-15"]){
  const a=new Date(day+"T00:00:00+09:00"),b=new Date(+a+86400000),schedule=await buildJsonSchedule(store,a,b,configs,{semanticProse:false});
  for(const block of schedule.blocks){
    assert.equal(block.moneyTimetable.length,12);
    const alternate=buildTimetableBlock(block,configs,index,!block.timetable[0].quiet);
    for(const [i,f] of alternate.entries()){
      assertSameInterpretation(block.moneyTimetable[i],buildMoneyFortune(f,block,index,money));
      lifestyleChecks++;
    }
    for(const [i,p] of block.moneyTimetable.entries()){
      raw++;assert.deepEqual(p,buildMoneyFortune(block.timetable[i],block,index,money));
      assert.equal(p.category,"money");assert.equal(p.signIndex,i);
      assert.deepEqual(p.allInfluences,block.timetable[i].allInfluences);
      const advice=p.periodAdvice,all=new Map(p.allInfluences.map(c=>[c.id,c]));
      assert.notEqual(advice.guidance,advice.hint);
      assert.ok(![advice.guidance,advice.hint].some(t=>forbidden.test(t)));
      assert.ok(advice.influenceIds.includes(advice.anchorId));
      assert.deepEqual(advice.stars,advice.influenceIds.map(id=>all.get(id).title));
      assert.ok(advice.actions.length&&advice.actions.length<=4);
      for(const action of advice.actions){
        distinct.add(action.id);if(["hobby","dining_out","leisure"].includes(action.id)){assert.ok(!p.quiet);enjoyment++;}assert.ok(available.has(action.id)&&action.evidenceIds.length);
        assert.ok(moneyHintSupportsAction(advice.hint,action.id));
        for(const id of action.evidenceIds){
          assert.ok(advice.influenceIds.includes(id));
          const e=money.entries.get(all.get(id).interpretationId);
          assert.ok((p.quiet?e.quiet_action_ids:e.action_ids).includes(action.id));
        }
        if(p.quiet)assert.ok(moneyNightIds.has(action.id));
      }
      if(block.vocActive){assert.ok(advice.influenceIds.some(id=>all.get(id).type==="voc"));voc++;}
      if(p.quiet)night++;
      if(advice.ruleId.startsWith("money:combined")){
        assert.ok(advice.influenceIds.length>=2);
        for(const id of advice.influenceIds.filter(id=>!all.get(id).linkedTo))assert.ok(advice.actions.some(a=>a.evidenceIds.includes(id)));
        combined++;
      }
    }
  }
  for(let i=0;i<12;i++){
    const periods=presentationFortunes(schedule,i,"money");
    assert.equal(periods[0].startTime,schedule.startTime);assert.equal(periods.at(-1).endTime,schedule.endTime);
    assert.deepEqual(periods.flatMap(p=>p.sourceFortunes),schedule.blocks.map(b=>b.moneyTimetable[i]),"every raw source preserved");
    for(const [j,p] of periods.entries()){
      if(j)assert.equal(periods[j-1].endTime,p.startTime);
      const now=new Date(+new Date(p.startTime)+1);
      assert.deepEqual(selectPresentedFortune(schedule,i,now,"money").periodAdvice,p.periodAdvice);
      for(const [sourceIndex,source] of p.sourceFortunes.entries()){
        if(sourceIndex)assert.ok(!source.allInfluences.some(c=>requiredBoundary(c)&&source.periodAdvice.influenceIds.includes(c.id)),"retain selected important astronomical boundaries");
        const bridge=p.editorialBridges.some(b=>b.startTime<=source.startTime&&source.endTime<=b.endTime);
        if(bridge){
          assert.ok(!source.allInfluences.some(requiredBoundary));
          assert.ok(p.periodAdvice.influenceIds.every(id=>source.allInfluences.some(c=>c.id===id&&(c.type!=="aspect"||c.continuityStrength>=0.4))));
        }else assert.equal(signature(source),signature(p),"merge only identical visible advice or a supported brief interval");
        const instant=new Date(+new Date(source.startTime)+1);
        assert.deepEqual(selectPresentedFortune(schedule,i,instant,"money").periodAdvice,p.periodAdvice);
      }
      if(p.sourceFortunes.some(source=>source.quiet!==p.quiet)){
        mixed++;
        assert.ok(p.periodAdvice.actions.every(a=>moneyNightIds.has(a.id)));
      }
      shown++;
    }
    if(day==="2026-12-19"&&i===0){
      const record=periods.find(p=>p.periodAdvice.stars.join("")==="月と水星のトライン");
      assert.equal(record.startTime,new Date(day+"T04:00:00+09:00").toISOString());
      assert.equal(record.endTime,new Date(day+"T18:15:00+09:00").toISOString());
      assert.ok(periods.some(p=>!p.quiet&&p.periodAdvice.actions.some(a=>a.id==="dining_out")));
      assert.ok(periods.some(p=>p.quiet&&p.periodAdvice.stars.includes("月と木星のトライン")&&p.periodAdvice.actions.some(a=>a.id==="planning")));
    }
    if(day==="2026-12-19"&&i===0&&process.argv.includes("--sample")){
      const time=t=>new Date(t).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit",hour12:false});
      console.log(periods.map(p=>({time:time(p.startTime)+"〜"+time(p.endTime),stars:p.periodAdvice.stars,guidance:p.periodAdvice.guidance,hint:p.periodAdvice.hint,actions:p.periodAdvice.actions.map(a=>a.label)})));
    }
  }
}
assert.ok(combined&&night&&voc&&mixed&&enjoyment&&distinct.size>=12);
console.log("PASS: "+lifestyleChecks+" same-sky day/night checks for money.");
console.log("PASS: 480 money interpretations, "+raw+" real raw fortunes, "+shown+" displayed periods, "+combined+" integrated cases, "+night+" night cases, "+voc+" VOC cases, "+distinct.size+" distinct actions.");

console.log("PASS: "+mixed+" genuinely identical day/night intervals merged; "+enjoyment+" enjoyment-action selections.");
