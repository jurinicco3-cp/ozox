// Compare the three category additions with the previous money-only review.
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
const old=structuredClone(now),id="voc-venus-jupiter-enjoyment";
const rule=old.semanticIntegration.rules.find(r=>r.id===id),trine="venus_jupiter:trine";
rule.categories=["money"];rule.fallback_categories=["money"];
for(const c of ["overall","work","love"])delete old.semanticProse.integrations[id].applications[c];
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const strip=({omitted,...p})=>p,visible=({semanticTrace,...a})=>({...a,semanticTrace:strip(semanticTrace)});
const totals={days:0,raw:0,changed:{},beforeSingle:{},afterSingle:{},shown:{},examples:{},priorShown:0,nowShown:0},inc=(a,k,n=1)=>a[k]=(a[k]??0)+n;
for(let t=Date.parse("2026-12-22T00:00+09:00");t<=Date.parse("2027-02-28T00:00+09:00");t+=86400000){
 const date=new Date(t+9*3600000).toISOString().slice(0,10),a=new Date(t),b=new Date(t+86400000);
 const [before,after]=[await buildJsonSchedule(store,a,b,old),await buildJsonSchedule(store,a,b,now)];
 totals.days++;
 for(const k of ["events","voc","windows","adviceBoundaries"])assert.deepEqual(after[k],before[k]);
 assert.deepEqual(after.blocks.map(b=>[b.startTime,b.endTime]),before.blocks.map(b=>[b.startTime,b.endTime]));
 for(let i=0;i<after.blocks.length;i++)for(const [c,field] of Object.entries(fields))for(let sign=0;sign<12;sign++){
  totals.raw++;
  const f=after.blocks[i][field][sign],g=before.blocks[i][field][sign],p=after.blocks[i].semanticPlans[c][sign],q=before.blocks[i].semanticPlans[c][sign];
  assert.deepEqual(f.allInfluences,g.allInfluences);assert.equal(p.primary_id,q.primary_id);
  if(p.rule_id!==id||q.rule_id===id){
   assert.deepEqual(strip(p),strip(q));assert.deepEqual(visible(f.periodAdvice),visible(g.periodAdvice));
   assert.equal(p.omitted.length,q.omitted.length);
   for(let j=0;j<p.omitted.length;j++){
    const x=p.omitted[j],y=q.omitted[j];
    if(c!=="money"&&x.interpretationId===trine&&y.reason==="category_not_reviewed")assert.deepEqual(x,{...y,reason:"reviewed_not_selected"});
    else assert.deepEqual(x,y);
   }
   continue;
  }
  assert.notEqual(c,"money");assert.equal(q.rule_id,null);assert.equal(q.sources.length,1);assert.equal(q.sources[0].interpretationId,"voc");
  assert.equal(p.sources.length,2);const [v,other]=p.sources.map(s=>f.allInfluences.find(x=>x.id===s.id));
  assert.equal(v.type,"voc");assert.equal(other.interpretationId,trine);
  assert.ok(!other.linkedTo&&other.continuityStrength>=lunarThemeMinimum&&other.categoryRelevance[c]>0&&compatibleTime(v,other));
  assert.ok(!f.allInfluences.some(x=>x!==v&&requiredContext(x)));
  const app=now.semanticProse.integrations[id].applications[c],variant=app[f.quiet?"quiet":"day"],ad=f.periodAdvice;
  assert.equal(ad.guidance,app.guidance);assert.equal(ad.hint,variant.hint);assert.equal(ad.caution_hint,variant.caution);
  assert.deepEqual(ad.actions.map(a=>a.id),variant.actions);assert.deepEqual(ad.impact_labels??[],variant.impact_labels??[]);
  assert.deepEqual(ad.semanticTrace.caution.condition_ids,p.required_conditions);
  assert.deepEqual(ad.semanticTrace.caution.source_ids,[v.id]);
  inc(totals.changed,c);
 }
 for(let sign=0;sign<12;sign++)for(const c of Object.keys(fields)){
  const p=presentationFortunes(after,sign,c),q=presentationFortunes(before,sign,c),single=x=>x.periodAdvice.stars.length===1&&x.periodAdvice.stars[0]==="月のボイドタイム";
  totals.priorShown+=q.length;totals.nowShown+=p.length;
  inc(totals.beforeSingle,c,q.filter(single).length);inc(totals.afterSingle,c,p.filter(single).length);
  if(c==="money"){assert.deepEqual(p,q);continue;}
  for(const f of p)if(f.periodAdvice.semanticTrace.rule_id===id){
   inc(totals.shown,c);
   assert.equal(selectPresentedFortune(after,sign,Date.parse(f.startTime),c).periodAdvice.ruleId,f.periodAdvice.ruleId);
   if(!f.quiet&&!totals.examples[c])totals.examples[c]={date,sign,start:f.startTime,end:f.endTime,stars:f.periodAdvice.stars,guidance:f.periodAdvice.guidance,hint:f.periodAdvice.hint,labels:f.impactLabels??[]};
  }
 }
}
assert.equal(totals.days,69);assert.equal(totals.raw,55296);
for(const c of ["overall","love","work"])assert.ok(totals.changed[c]>0&&totals.shown[c]>0&&totals.afterSingle[c]<totals.beforeSingle[c],c);
assert.equal(totals.beforeSingle.money,totals.afterSingle.money);
console.log("PASS: three reviewed category additions fill only previously single VOC periods; money and existing selections unchanged");
console.log(JSON.stringify(totals,null,2));
