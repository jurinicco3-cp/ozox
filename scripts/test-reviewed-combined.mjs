import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex,quietActionIds,blockedActionIds} from "../engine/interpretation-data.js";
import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {renderSemanticAdvice,semanticQuietAllowed,semanticHintSupportsAction} from "../engine/semantic-prose.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
import {renderFortune} from "../engine/fortune-page.js";
import "../engine/ephemeris-store.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const cfg=await loadConfigs("./config/"),index=createInterpretationIndex(cfg);
const cats={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const before=process.argv[2]?{...cfg,semanticProse:JSON.parse(await fs.readFile(process.argv[2]))}:null;
const oldIndex=before?createInterpretationIndex(before):null;
const startTime="2027-01-01T00:00:00Z",endTime="2027-01-01T04:00:00Z",exactTime="2027-01-01T02:00:00Z";
const candidate=id=>{
  const p=index.semanticProfiles.get(id),type=p.placement.kind;
  return {id:id+"@test",interpretationId:id,title:id,type,
    evidence:{bodies:p.placement.bodies??[p.placement.body??"moon"],...(["ingress","station"].includes(type)?{event:{exactTime,type}}:{interval:{startTime,endTime}})},
    strength:.9,continuityStrength:.9,background:["residence","retrograde"].includes(type),linkedTo:null,
    categoryRelevance:Object.fromEntries(Object.keys(cats).map(c=>[c,1])),theme_ids:p.legacy_tags.themes,direction_ids:p.legacy_tags.directions};
};
const source=(c,role)=>{
  const p=index.semanticProfiles.get(c.interpretationId);
  return {id:c.id,interpretationId:p.id,role,facet_ids:[p.facets.explanation.id,p.facets.tendency.id,p.facets.application.id],
    attention:p.attention.required,condition_ids:[...(p.attention.required?[p.facets.application.id]:[]),...p.anchors.filter(a=>a.priority==="condition").map(a=>a.id)]};
};
const fortune=(ids,quiet)=>{const allInfluences=ids.map(candidate);return {startTime,endTime,quiet,signIndex:0,allInfluences,periodAdvice:{anchorId:allInfluences[0].id,influenceIds:allInfluences.map(c=>c.id)}};};
const planFor=(f,category,rule)=>{const sources=f.allInfluences.map((c,i)=>source(c,i?"integrated":"primary"));return {category,mode:rule.mode,rule_id:rule.id,primary_id:sources[0].id,sources,omitted:[],required_conditions:sources.flatMap(s=>s.condition_ids.map(id=>({source_id:s.id,facet_or_anchor_id:id})))};};
function verifyActions(d,cat,quiet,expected){
  if(expected)assert.deepEqual(d.actions.map(a=>a.id),expected);
  for(const a of d.actions){
    assert.ok(a.categories.includes(cat)&&!blockedActionIds.has(a.id));
    if(quiet)assert.ok(semanticQuietAllowed(a.id,cat,quietActionIds));
    assert.ok(a.reviewedEvidence?d[a.reviewedEvidence.field].includes(a.reviewedEvidence.cue):semanticHintSupportsAction(d.hint,a.id),a.id+" "+d.hint);
  }
}
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.text="";}
  set textContent(s){this.text=s;this.children=[];}
  get textContent(){return this.text+this.children.map(c=>c.textContent).join("");}
  append(...xs){this.children.push(...xs);}
  find(tag){return this.children.flatMap(x=>[...(x.tag===tag?[x]:[]),...x.find(tag)]);}
}
globalThis.document={createElement:tag=>new Element(tag)};
function verifyDOM(f,d){
  const el=renderFortune({...f,periodAdvice:d},new Date(endTime));
  assert.ok(el.textContent.includes(d.hint));
  for(const t of [d.companion_hint,d.caution_hint].filter(Boolean))assert.ok(el.textContent.includes(t));
  assert.equal(el.find("h4").filter(x=>x.textContent==="星と上手に付き合うヒント").length,
    (d.hint_label==="星と上手に付き合うヒント"?1:0)+Number(!!d.companion_hint)+Number(!!d.caution_hint));
}
let combos=0,companions=0,contexts=0,milestones=0;
for(const [id,p] of index.semanticProse.integrations){
  const rule=index.semanticIntegration.rules.get(id);
  for(const [cat,a] of Object.entries(p.applications))for(const quiet of [false,true]){
    const k=quiet?"quiet":"day",f=fortune(rule.member_ids,quiet),plan=planFor(f,cat,rule),d=renderSemanticAdvice(f,plan,index);
    assert.equal(d.hint,a[k].hint);assert.equal(d.guidance,a[k].guidance??a.guidance??p.guidance);
    assert.equal(d.hint_label,"星の力を活かすヒント");
    assert.equal(d.caution_hint,a[k].caution);assert.equal(d.companion_hint,a[k].companion);
    if(a[k].companion){assert.equal(d.semanticTrace.companion.text,d.companion_hint);assert.ok(!d.semanticTrace.caution);companions++;}
    if(oldIndex){
      const old=renderSemanticAdvice(f,plan,oldIndex);
      for(const key of ["meaning","influenceIds","impact_labels"])assert.deepEqual(d[key],old[key],id+":"+cat+":"+key);
      assert.deepEqual(d.semanticTrace.required_conditions,old.semanticTrace.required_conditions);
    }
    verifyActions(d,cat,quiet,a[k].actions);verifyDOM(f,d);combos++;
  }
}
for(const rule of index.semanticProse.contextOverrides)for(const [cat,a] of Object.entries(rule.applications))for(const quiet of [false,true]){
  for(const ids of [[rule.base_id,rule.event_id],[rule.event_id,rule.base_id]]){
    const f=fortune(ids,quiet),plan=buildSemanticPlan(f,cat,index),d=renderSemanticAdvice(f,plan,index),v=a[quiet?"quiet":"day"];
    assert.equal(d.semanticTrace.context_review_id,rule.id);assert.equal(d.hint,v.hint);assert.equal(d.caution_hint,v.caution);
    verifyActions(d,cat,quiet,v.actions);verifyDOM(f,d);
    if(oldIndex){const b=renderSemanticAdvice(f,plan,oldIndex);assert.equal(d.guidance,b.guidance);assert.equal(d.meaning,b.meaning);assert.deepEqual(d.semanticTrace.required_conditions,b.semanticTrace.required_conditions);}
    const event=f.allInfluences.find(c=>c.interpretationId===rule.event_id);
    event.evidence.event.exactTime="2026-01-01T00:00:00Z";
    assert.equal(renderSemanticAdvice(f,plan,index).semanticTrace.context_review_id,undefined);
    contexts++;
  }
}
for(const rule of index.semanticProse.milestones)for(const [cat,a] of Object.entries(rule.applications))for(const quiet of [false,true]){
  const f=fortune([rule.event_id,rule.base_id],quiet),plan=buildSemanticPlan(f,cat,index),d=renderSemanticAdvice(f,plan,index),v=a.reviewed_display[quiet?"quiet":"day"];
  assert.equal(d.semanticTrace.milestone_review_id,rule.id,cat+":"+quiet);
  if(d.milestoneCandidate)assert.ok(d.milestoneCandidate.guidance.includes(a.reviewed_display.note));
  assert.ok(d.hint.includes(v.hint)&&d.hint.includes(a.reviewed_display.note));
  assert.ok(d.caution_hint.includes(v.caution)&&d.caution_hint.includes(a.base_caution));
  verifyActions(d,cat,quiet,v.actions);verifyDOM(f,d);milestones++;
  f.allInfluences.find(c=>c.interpretationId===rule.event_id).evidence.event.exactTime="2026-01-01T00:00:00Z";
  assert.equal(renderSemanticAdvice(f,plan,index).semanticTrace.milestone_review_id,undefined);
}
// The released milestone match strings may not match the current application
// library (zero actual occurrences in 2027). Test the note branch with a
// controlled exact-match fixture, not by loosening the production merge gate.
{
  const c=structuredClone(cfg),r=c.semanticProse.milestone_notes.find(x=>x.id==="voc-capricorn-sun-ingress"),cat="overall";
  const f=fortune([r.event_id,r.base_id],false);
  f.startTime=exactTime;f.endTime="2027-01-01T02:05:00Z";
  // The single-source event application used before the single-review
  // replacement is visible as the first application in the released pair.
  const noDisplay=structuredClone(c);delete noDisplay.semanticProse.milestone_notes[0].applications.overall.reviewed_display;
  const legacy=createInterpretationIndex(noDisplay),plan=buildSemanticPlan(f,cat,legacy);
  const old=renderSemanticAdvice(f,plan,legacy);
  r.applications.overall.event_hint=old.hint.split("また、")[0];
  const fixture=createInterpretationIndex(c);
  const d=renderSemanticAdvice(f,plan,fixture);
  assert.ok(d.milestoneCandidate,"exact guard fixture matches");
  f.periodAdvice=d;
  const base=fortune([r.base_id],false),basePlan=buildSemanticPlan(base,cat,fixture);
  base.periodAdvice=renderSemanticAdvice(base,basePlan,fixture);
  const left={...base,endTime:f.startTime},right={...base,startTime:f.endTime};
  const schedule={blocks:[left,f,right].map(x=>({timetable:[x]}))};
  const periods=presentationFortunes(schedule,0,cat);
  assert.equal(periods.length,1);
  const card=periods[0];
  assert.equal(card.periodAdvice.hint,base.periodAdvice.hint);
  assert.deepEqual(card.periodAdvice.actions,base.periodAdvice.actions);
  assert.equal(card.periodAdvice.milestones.length,1);
  assert.ok(card.periodAdvice.milestones[0].guidance.includes(r.applications.overall.reviewed_display.note));
  assert.equal(card.periodAdvice.milestones[0].exactTime,exactTime);
  assert.ok(renderFortune(card,new Date(endTime)).textContent.includes(r.applications.overall.reviewed_display.note));
  const broken=structuredClone(schedule);broken.blocks[2].timetable[0].periodAdvice.hint+="変更";
  assert.equal(presentationFortunes(broken,0,cat).length,3,"unequal adjacent advice must not merge");
}
assert.deepEqual([combos,companions,contexts,milestones],[562,174,16,8]);
console.log("PASS all compound day/quiet, supportive notes, required context both orders, milestone standalone and DOM",{combos,companions,contexts,milestones});
for(const mutate of [
  c=>c.semanticProse.integrations["voc-express-thoughts"].applications.work.day.action_evidence[0][2]="存在しない根拠",
  c=>c.semanticProse.integrations["voc-express-thoughts"].applications.work.day.companion="不要な補足",
  c=>c.semanticProse.integrations["voc-express-thoughts"].applications.work.quiet.actions=["meeting"],
  c=>c.semanticProse.milestone_notes[0].basis.voc.hint+="変更"
]){
 const c=structuredClone(cfg);mutate(c);assert.throws(()=>createInterpretationIndex(c),/意味文章設定/);
}
if(!before||!process.argv.includes("--annual"))process.exit(0);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
let raw=0,shown=0,oldShown=0,newCombined=0,oldCombined=0,contextCards=0,notes=0;const seen=new Set();
const rangeStart=process.env.ASTRO_TEST_START??"2027-01-01",rangeEnd=process.env.ASTRO_TEST_END??"2028-01-01";
for(let t=Date.parse(rangeStart+"T00:00:00+09:00");t<Date.parse(rangeEnd+"T00:00:00+09:00");t+=86400000){
  const a=new Date(t),b=new Date(t+86400000),s=await buildJsonSchedule(store,a,b,cfg),old=await buildJsonSchedule(store,a,b,before);
  assert.deepEqual(s.events,old.events);assert.equal(s.blocks.length,old.blocks.length);
  for(const [i,block] of s.blocks.entries()){
    const prev=old.blocks[i];assert.deepEqual(block.semanticPlans,prev.semanticPlans);
    for(const [cat,key] of Object.entries(cats))for(let sign=0;sign<12;sign++){
      const f=block[key][sign],p=prev[key][sign],d=f.periodAdvice,q=p.periodAdvice;
      const {periodAdvice:_,...rest}=f,{periodAdvice:__,...other}=p;assert.deepEqual(rest,other);
      for(const k of ["meaning","influenceIds","stars","impact_labels"])assert.deepEqual(d[k],q[k]);
      assert.deepEqual(d.semanticTrace.required_conditions,q.semanticTrace.required_conditions);
      if(d.semanticTrace.rule_id){const app=index.semanticProse.integrations.get(d.semanticTrace.rule_id).applications[cat][f.quiet?"quiet":"day"];assert.ok(d.hint.includes(app.hint));verifyActions(d,cat,f.quiet,app.actions);seen.add(d.semanticTrace.rule_id+"|"+cat);}
      else if(!d.semanticTrace.context_review_id&&!d.semanticTrace.milestone_review_id)assert.deepEqual(d,q);
      raw++;
    }
  }
  for(const cat of Object.keys(cats))for(let sign=0;sign<12;sign++){
    const pp=presentationFortunes(s,sign,cat),prior=presentationFortunes(old,sign,cat);
    oldShown+=prior.length;oldCombined+=prior.filter(x=>x.periodAdvice.semanticTrace.rule_id).length;
    assert.equal(pp[0].startTime,s.startTime);assert.equal(pp.at(-1).endTime,s.endTime);
    assert.deepEqual(pp.flatMap(x=>x.sourceFortunes),s.blocks.map(b=>b[cats[cat]][sign]));
    const events=ps=>ps.flatMap(p=>p.importantEvents??[]).map(e=>[e.source_id,e.title,e.exactTime]).sort();
    assert.deepEqual(events(pp),events(prior));
    for(const [i,p] of pp.entries()){
      if(i)assert.equal(pp[i-1].endTime,p.startTime);
      if(p.periodAdvice.semanticTrace.rule_id)newCombined++;
      if(p.periodAdvice.semanticTrace.context_review_id)contextCards++;
      notes+=p.periodAdvice.milestones?.length??0;
      assert.deepEqual(selectPresentedFortune(s,sign,Date.parse(p.startTime),cat).periodAdvice,p.periodAdvice);
      shown++;
    }
  }
  if(a.getUTCDate()===1)console.log(a.toISOString().slice(0,10),{raw,shown,oldShown});
}
console.log("PASS comparison",{rangeStart,rangeEnd,raw,shown,oldShown,newCombined,oldCombined,distinct:seen.size,contextCards,notes});
