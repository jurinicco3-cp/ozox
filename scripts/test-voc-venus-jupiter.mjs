// Isolate the two explicitly reviewed money/VOC fallbacks on real data.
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
const now=await loadConfigs("./config/");
for(const r of now.semanticIntegration.rules.filter(r=>r.voc_review_wave>0))delete now.semanticProse.integrations[r.id];
now.semanticIntegration.rules=now.semanticIntegration.rules.filter(r=>!(r.voc_review_wave>0));
// Isolate the original money-only stage, excluding later category additions.
const moneyTrine=now.semanticIntegration.rules.find(r=>r.id==="voc-venus-jupiter-enjoyment");
moneyTrine.categories=["money"];moneyTrine.fallback_categories=["money"];
for(const c of ["overall","love","work"])delete now.semanticProse.integrations[moneyTrine.id].applications[c];
const old=structuredClone(now);
const rules=new Map([["voc-venus-jupiter-enjoyment","venus_jupiter:trine"],["voc-venus-jupiter-budget","venus_jupiter:square"]]);
old.semanticIntegration.rules=old.semanticIntegration.rules.filter(r=>!rules.has(r.id));
for(const id of rules.keys())delete old.semanticProse.integrations[id];
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const reviewedIds=new Set(rules.values());
const stripOmitted=({omitted,...p})=>p;
const visibleAdvice=({semanticTrace,...a})=>({...a,semanticTrace:stripOmitted(semanticTrace)});
const totals={days:0,raw:0,changed:0,beforeMoneySingle:0,afterMoneySingle:0,byRule:{},byDate:{},displayByRule:{},examples:{}},inc=(x,k)=>x[k]=(x[k]??0)+1;
for(let t=Date.parse("2026-12-22T00:00+09:00");t<=Date.parse("2027-02-28T00:00+09:00");t+=86400000){
 const date=new Date(t+9*3600000).toISOString().slice(0,10),a=new Date(t),b=new Date(t+86400000);
 const [prev,next]=[await buildJsonSchedule(store,a,b,old),await buildJsonSchedule(store,a,b,now)];
 totals.days++;
 for(const key of ["events","voc","windows","adviceBoundaries"])assert.deepEqual(next[key],prev[key],date+" "+key);
 assert.deepEqual(next.blocks.map(q=>[q.startTime,q.endTime]),prev.blocks.map(q=>[q.startTime,q.endTime]));
 for(let i=0;i<next.blocks.length;i++)for(const [cat,field] of Object.entries(fields))for(let sign=0;sign<12;sign++){
  totals.raw++;
  const f=next.blocks[i][field][sign],g=prev.blocks[i][field][sign],p=next.blocks[i].semanticPlans[cat][sign],q=prev.blocks[i].semanticPlans[cat][sign];
  assert.deepEqual(f.allInfluences,g.allInfluences);assert.equal(p.primary_id,q.primary_id);
  if(!rules.has(p.rule_id)){
   assert.deepEqual(stripOmitted(p),stripOmitted(q));
   assert.equal(p.omitted.length,q.omitted.length);
   for(let j=0;j<p.omitted.length;j++){
    const x=p.omitted[j],y=q.omitted[j];
    if(reviewedIds.has(x.interpretationId)&&y.reason==="not_reviewed")assert.deepEqual(x,{...y,reason:x.reason});
    else assert.deepEqual(x,y);
   }
   assert.deepEqual(visibleAdvice(f.periodAdvice),visibleAdvice(g.periodAdvice));continue;
  }
  totals.changed++;inc(totals.byRule,p.rule_id);inc(totals.byDate,date);
  assert.equal(cat,"money");assert.equal(q.rule_id,null);assert.equal(q.sources.length,1);
  assert.equal(q.sources[0].interpretationId,"voc");assert.equal(p.sources.length,2);
  const [primary,companion]=p.sources.map(s=>f.allInfluences.find(c=>c.id===s.id));
  assert.equal(primary.type,"voc");assert.equal(companion.interpretationId,rules.get(p.rule_id));
  assert.ok(!companion.linkedTo&&companion.continuityStrength>=lunarThemeMinimum&&companion.categoryRelevance.money>0&&compatibleTime(primary,companion));
  assert.ok(!f.allInfluences.some(c=>c!==primary&&requiredContext(c)));
  const advice=f.periodAdvice,v=now.semanticProse.integrations[p.rule_id].applications.money;
  assert.equal(advice.guidance,v.guidance);assert.equal(advice.hint,v[f.quiet?"quiet":"day"].hint);
  assert.equal(advice.caution_hint,v.day.caution);
  assert.deepEqual(advice.actions.map(x=>x.id),v[f.quiet?"quiet":"day"].actions);
  assert.equal(advice.hint_label,"星の力を活かすヒント");
  const expected=companion.interpretationId.endsWith(":square")?[primary.id,companion.id]:[primary.id];
  assert.deepEqual(new Set(advice.semanticTrace.caution.source_ids),new Set(expected));
  assert.deepEqual(advice.semanticTrace.caution.condition_ids,p.required_conditions);
 }
 for(let sign=0;sign<12;sign++){
  const before=presentationFortunes(prev,sign,"money"),after=presentationFortunes(next,sign,"money");
  const single=p=>p.periodAdvice.stars.length===1&&p.periodAdvice.stars[0]==="月のボイドタイム";
  totals.beforeMoneySingle+=before.filter(single).length;totals.afterMoneySingle+=after.filter(single).length;
  const displayed=p=>[p.startTime,p.endTime,visibleAdvice(p.periodAdvice)];
  for(const cat of ["overall","love","work"])assert.deepEqual(presentationFortunes(next,sign,cat).map(displayed),presentationFortunes(prev,sign,cat).map(displayed));
  for(const p of after){
   const id=p.periodAdvice.semanticTrace.rule_id;
   if(!rules.has(id))continue;
   inc(totals.displayByRule,id);
   assert.deepEqual(selectPresentedFortune(next,sign,Date.parse(p.startTime),"money").periodAdvice,p.periodAdvice);
   if(!p.quiet&&!totals.examples[id])totals.examples[id]={date,sign,start:p.startTime,end:p.endTime,stars:p.periodAdvice.stars,guidance:p.periodAdvice.guidance,hint:p.periodAdvice.hint,caution:p.periodAdvice.caution_hint,actions:p.periodAdvice.actions.map(a=>a.label)};
  }
 }
}
assert.equal(totals.days,69);assert.ok(totals.changed>0);assert.ok(totals.afterMoneySingle<totals.beforeMoneySingle);
for(const id of rules.keys()){assert.ok(totals.byRule[id]>0);assert.ok(totals.displayByRule[id]>0);}
console.log("PASS: two reviewed VOC money fallbacks; other raw advice, contexts and categories unchanged");
console.log(JSON.stringify(totals,null,2));
