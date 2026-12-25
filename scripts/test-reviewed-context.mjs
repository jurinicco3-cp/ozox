import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex} from "../engine/interpretation-data.js";
import {renderSemanticAdvice} from "../engine/semantic-prose.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes} from "../engine/timetable-fortune.js";

process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const cfg=await loadConfigs("./config/"),before=structuredClone(cfg);
delete before.semanticProse.context_overrides;
const index=createInterpretationIndex(cfg),oldIndex=createInterpretationIndex(before);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const rule=cfg.semanticProse.context_overrides.find(r=>r.id==="voc-mercury-retrograde-start");
const approved={
  love:["これまでのやり取りを振り返り、相手に伝えたいことや、改めて話し合いたいことを整理してみましょう。","相手の気持ちを思い込みで決めつけず、気になることは相手に確認しましょう。",["reflection"]],
  overall:["これまでの連絡や日々の予定を振り返り、伝え忘れていたことや見直したいことを整理してみましょう。","受け取った情報を思い込みで判断せず、内容をよく確かめましょう。必要な手続きは普段通り進めましょう。",["reflection"]],
  work:["これまでの業務を振り返り、情報の伝え方や作業手順を見直してみましょう。","仕事での判断や連絡では、思い込みを避け、内容や条件を確認しましょう。必要な業務は普段通り進めましょう。",["reflection","process_improvement"]],
  money:["これまでの支出や定期的な支払いを振り返り、今の生活に合っているか見直してみましょう。","買い物や契約では、金額だけでなく支払い方法や条件も確認しましょう。必要な支払いは普段通り行いましょう。",["reflection","checking"]]
};
const cats={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
let raw=0,changed=0,shown=0,shownChanged=0,synthetic=0;
const testedCategories=new Set(),orders=new Set(),byCategory={},shownByCategory={};
const count=(counts,c)=>{counts[c]=(counts[c]??0)+1;};
const verifyContent=(a,category)=>{
  const [hint,caution,actions]=approved[category];
  assert.equal(a.hint,hint);
  assert.equal(a.caution_hint,caution);
  assert.equal(a.hint_label,"星の力を活かすヒント");
  assert.deepEqual(a.actions.map(x=>x.id),actions);
};
const equalRest=(a,b)=>{
  const strip=d=>{const {hint,caution_hint,hint_label,actions,semanticTrace,...rest}=d;return rest;};
  const stripTrace=t=>{const {hint,context_review_id,caution,...rest}=t;return rest;};
  assert.deepEqual(strip(a),strip(b));
  assert.deepEqual(stripTrace(a.semanticTrace),stripTrace(b.semanticTrace));
};
const verify=(a,b,plan)=>{
  verifyContent(a,plan.category);
  assert.equal(a.semanticTrace.context_review_id,rule.id);
  assert.equal(a.semanticTrace.rule_id,null);
  assert.deepEqual(a.semanticTrace.hint.map(x=>x.source_id),plan.sources.map(x=>x.id));
  assert.ok(a.semanticTrace.hint.every(x=>x.application.kind==="reviewed_context"&&x.application.review_id===rule.id));
  assert.deepEqual(a.semanticTrace.caution.condition_ids,plan.required_conditions);
  assert.deepEqual(a.semanticTrace.caution.source_ids,[...new Set(plan.required_conditions.map(c=>c.source_id))]);
  assert.equal(a.semanticTrace.caution.text,a.caution_hint);
  for(const action of a.actions)assert.deepEqual(action.evidenceIds,plan.sources.map(x=>x.id));
  equalRest(a,b);
};
for(let t=Date.parse("2026-12-22T00:00:00+09:00");t<=Date.parse("2027-02-28T00:00:00+09:00");t+=86400000){
  const a=new Date(t),b=new Date(t+86400000);
  const s=await buildJsonSchedule(store,a,b,cfg),old=await buildJsonSchedule(store,a,b,before);
  assert.equal(s.blocks.length,old.blocks.length);
  for(let i=0;i<s.blocks.length;i++){
    const block=s.blocks[i],prior=old.blocks[i];
    assert.deepEqual(block.semanticPlans,prior.semanticPlans);
    for(const [category,key] of Object.entries(cats))for(let sign=0;sign<12;sign++){
      const f=block[key][sign],p=prior[key][sign],plan=block.semanticPlans[category][sign];
      const {periodAdvice:advice,...other}=f,{periodAdvice:previous,...previousOther}=p;
      assert.deepEqual(other,previousOther);raw++;
      const target=plan.sources.length===2&&plan.sources[1].role==="context"&&
        plan.sources.some(x=>x.interpretationId==="voc")&&plan.sources.some(x=>x.interpretationId==="station:mercury:retrograde");
      if(!target){assert.deepEqual(advice,previous);continue;}
      verify(advice,previous,plan);changed++;count(byCategory,category);orders.add(plan.sources[0].interpretationId);
      // The approved text works in both lifestyles, and must not match a
      // mere retrograde interval or a point outside the VOC interval.
      if(!testedCategories.has(category)){
        testedCategories.add(category);
        for(const quiet of [false,true]){
          const base={...f,quiet};
          verify(renderSemanticAdvice(base,plan,index),renderSemanticAdvice(base,plan,oldIndex),plan);
          for(const mutation of ["missing event","outside interval"]){
            const changedFortune=structuredClone(base),event=changedFortune.allInfluences.find(c=>c.id===plan.sources.find(x=>x.interpretationId==="station:mercury:retrograde").id);
            if(mutation==="missing event")delete event.evidence.event;
            else event.evidence.event.exactTime="2020-01-01T00:00:00Z";
            assert.deepEqual(renderSemanticAdvice(changedFortune,plan,index),renderSemanticAdvice(changedFortune,plan,oldIndex));
            synthetic++;
          }
        }
      }
    }
  }
  for(const category of Object.keys(cats))for(let sign=0;sign<12;sign++){
    const current=presentationFortunes(s,sign,category),previous=presentationFortunes(old,sign,category);
    assert.equal(current.length,previous.length);
    for(let i=0;i<current.length;i++){
      const p=current[i],q=previous[i];shown++;
      assert.equal(p.startTime,q.startTime);assert.equal(p.endTime,q.endTime);
      if(!p.periodAdvice.semanticTrace.context_review_id)assert.deepEqual(p.periodAdvice,q.periodAdvice);
      else{
        verifyContent(p.periodAdvice,category);
        equalRest(p.periodAdvice,q.periodAdvice);shownChanged++;count(shownByCategory,category);
      }
    }
  }
}
assert.equal(changed,48);assert.equal(shownChanged,48);assert.equal(synthetic,16);
assert.deepEqual(byCategory,{overall:12,love:12,work:12,money:12});
assert.deepEqual(shownByCategory,byCategory);
assert.deepEqual([...orders].sort(),["station:mercury:retrograde","voc"]);
for(const mutate of [
  r=>{r.basis.voc.hint+="変更";},
  r=>{r.event_id="retrograde:mercury";},
  r=>{r.applications.love.quiet.caution+="変更";},
  r=>{r.applications.love.day.actions=["date"];},
  r=>{r.applications.love.guidance="未承認の傾向";},
]){
  const invalid=structuredClone(cfg);mutate(invalid.semanticProse.context_overrides[0]);
  assert.throws(()=>createInterpretationIndex(invalid),/意味文章設定/);
}
console.log({raw,changed,shown,shownChanged,byCategory,shownByCategory,orders:[...orders],synthetic,invalidRejected:5});
