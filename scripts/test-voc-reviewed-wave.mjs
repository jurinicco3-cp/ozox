// Verify later explicit VOC review waves fill only previously single
// periods and never displace an earlier eligible reviewed composition.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
import {requiredContext,lunarThemeMinimum} from "../engine/period-advice.js";
import {compatibleTime} from "../engine/fortune-candidates.js";
process.env.TZ="Asia/Tokyo";globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const now=await loadConfigs("./config/"),beforeCfg=structuredClone(now),wave=Number(process.argv[2]??1);
assert.ok(Number.isSafeInteger(wave)&&wave>=1);
const rules=new Map(now.semanticIntegration.rules.filter(r=>r.voc_review_wave===wave).map(r=>[r.id,r]));
assert.ok(rules.size);
for(const r of beforeCfg.semanticIntegration.rules.filter(r=>r.voc_review_wave>=wave))delete beforeCfg.semanticProse.integrations[r.id];
beforeCfg.semanticIntegration.rules=beforeCfg.semanticIntegration.rules.filter(r=>!(r.voc_review_wave>=wave));
for(const r of now.semanticIntegration.rules.filter(r=>r.voc_review_wave>wave))delete now.semanticProse.integrations[r.id];
now.semanticIntegration.rules=now.semanticIntegration.rules.filter(r=>!(r.voc_review_wave>wave));
const candidates=new Set([...rules.values()].map(r=>r.members.find(m=>m.id!=="voc").id));
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const strip=({omitted,...p})=>p,visible=({semanticTrace,...a})=>({...a,semanticTrace:strip(semanticTrace)});
const totals={days:0,raw:0,changed:{},beforeSingle:{},afterSingle:{},shown:{},examples:{},priorShown:0,nowShown:0},inc=(a,k,n=1)=>a[k]=(a[k]??0)+n;
for(let t=Date.parse("2026-12-22T00:00+09:00");t<=Date.parse("2027-02-28T00:00+09:00");t+=86400000){
 const date=new Date(t+9*3600000).toISOString().slice(0,10),a=new Date(t),b=new Date(t+86400000);
 const [before,after]=[await buildJsonSchedule(store,a,b,beforeCfg),await buildJsonSchedule(store,a,b,now)];
 totals.days++;
 for(const k of ["events","voc","windows","adviceBoundaries"])assert.deepEqual(after[k],before[k]);
 assert.deepEqual(after.blocks.map(b=>[b.startTime,b.endTime]),before.blocks.map(b=>[b.startTime,b.endTime]));
 for(let i=0;i<after.blocks.length;i++)for(const [c,field] of Object.entries(fields))for(let sign=0;sign<12;sign++){
  totals.raw++;
  const f=after.blocks[i][field][sign],g=before.blocks[i][field][sign],p=after.blocks[i].semanticPlans[c][sign],q=before.blocks[i].semanticPlans[c][sign];
  assert.deepEqual(f.allInfluences,g.allInfluences);assert.equal(p.primary_id,q.primary_id);
  if(!rules.has(p.rule_id)){
   assert.deepEqual(strip(p),strip(q));assert.deepEqual(visible(f.periodAdvice),visible(g.periodAdvice));
   assert.equal(p.omitted.length,q.omitted.length);
   for(let j=0;j<p.omitted.length;j++){
    const x=p.omitted[j],y=q.omitted[j];
    if(candidates.has(x.interpretationId)&&["not_reviewed","category_not_reviewed"].includes(y.reason)){
     assert.deepEqual(x,{...y,reason:x.reason});assert.ok([y.reason,"category_not_reviewed","reviewed_not_selected"].includes(x.reason));
    }else assert.deepEqual(x,y);
   }
   continue;
  }
  assert.equal(q.rule_id,null,"previous integration must not be replaced");assert.equal(q.sources.length,1);assert.equal(q.sources[0].interpretationId,"voc");
  assert.equal(p.sources.length,2);const [v,other]=p.sources.map(s=>f.allInfluences.find(x=>x.id===s.id));
  const r=rules.get(p.rule_id);assert.ok(r.categories.includes(c));
  assert.equal(v.type,"voc");assert.equal(other.interpretationId,r.members.find(m=>m.id!=="voc").id);
  assert.ok(!other.linkedTo&&other.continuityStrength>=lunarThemeMinimum&&other.categoryRelevance[c]>0&&compatibleTime(v,other));
  assert.ok(!f.allInfluences.some(x=>x!==v&&requiredContext(x)));
  const app=now.semanticProse.integrations[p.rule_id].applications[c],variant=app[f.quiet?"quiet":"day"],ad=f.periodAdvice;
  assert.equal(ad.guidance,app.guidance);assert.equal(ad.hint,variant.hint);assert.equal(ad.caution_hint,variant.caution);
  assert.deepEqual(ad.actions.map(a=>a.id),variant.actions);assert.deepEqual(ad.impact_labels??[],variant.impact_labels??[]);
  assert.deepEqual(ad.semanticTrace.caution.condition_ids,p.required_conditions);
  assert.ok(ad.semanticTrace.caution.source_ids.includes(v.id));
  if(r.voc_companion_attention_reviewed)assert.ok(ad.semanticTrace.caution.source_ids.includes(other.id));
  inc(totals.changed,p.rule_id+"|"+c);
 }
 for(let sign=0;sign<12;sign++)for(const c of Object.keys(fields)){
  const p=presentationFortunes(after,sign,c),q=presentationFortunes(before,sign,c),single=x=>x.periodAdvice.stars.length===1&&x.periodAdvice.stars[0]==="月のボイドタイム";
  totals.priorShown+=q.length;totals.nowShown+=p.length;
  inc(totals.beforeSingle,c,q.filter(single).length);inc(totals.afterSingle,c,p.filter(single).length);
  const oldEvents=q.flatMap(x=>x.importantEvents??[]),newEvents=p.flatMap(x=>x.importantEvents??[]);
  assert.deepEqual(newEvents,oldEvents);
  for(const f of p)if(rules.has(f.periodAdvice.semanticTrace.rule_id)){
   const id=f.periodAdvice.semanticTrace.rule_id+"|"+c;inc(totals.shown,id);
   assert.equal(selectPresentedFortune(after,sign,Date.parse(f.startTime),c).periodAdvice.ruleId,f.periodAdvice.ruleId);
   if(!totals.examples[id]||totals.examples[id].quiet&&!f.quiet)totals.examples[id]={date,sign,start:f.startTime,end:f.endTime,quiet:f.quiet,stars:f.periodAdvice.stars,guidance:f.periodAdvice.guidance,labels:f.impactLabels??[]};
  }
 }
}
assert.equal(totals.days,69);assert.equal(totals.raw,55296);
for(const r of rules.values())for(const c of r.categories)assert.ok(totals.changed[r.id+"|"+c]>0&&totals.shown[r.id+"|"+c]>0,r.id+" "+c);
for(const c of Object.keys(fields))assert.ok(totals.afterSingle[c]<=totals.beforeSingle[c],c);
console.log("PASS: reviewed VOC wave "+wave+" fills only previously single periods; previous selections, astronomy and important events unchanged");
console.log(JSON.stringify(totals,null,2));
