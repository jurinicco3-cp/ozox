// The 30 explicit solo-source category applications from the full-year audit.
// Compare old and new advice with the same ephemeris & selection engine.
// Usage: node scripts/test-reviewed-single-applications.mjs [start-JST] [end-JST] [report.json]
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex,quietActionIds,blockedActionIds} from "../engine/interpretation-data.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {renderSemanticAdvice,semanticHintSupportsAction,semanticQuietAllowed} from "../engine/semantic-prose.js";
import {presentationFortunes,selectPresentedFortune,minimumAdviceMinutes} from "../engine/timetable-fortune.js";
import {requiredBoundary} from "../engine/period-advice.js";
process.env.TZ="Asia/Tokyo";globalThis.location={href:"https://test.invalid/oz/index.html"};globalThis.fetch=async p=>new Response(await fs.readFile(p));
const historical=process.env.HISTORICAL_SINGLE_REVIEW==="1";
const targets=historical?[["mars_jupiter:trine", "love"], ["venus_jupiter:trine", "work"], ["mars_pluto:conjunction", "overall"], ["mars_pluto:opposition", "overall"], ["mercury_jupiter:conjunction", "love"], ["mars_pluto:conjunction", "work"], ["sun_saturn:trine", "love"]]:[["venus_saturn:conjunction","overall"],["venus_saturn:conjunction","love"],["venus_saturn:conjunction","work"],["venus_pluto:opposition","love"],["sun_pluto:square","overall"],["sun_neptune:opposition","overall"],["mars_jupiter:sextile","overall"],["mars_jupiter:sextile","love"],["sun_mars:square","overall"],["venus_mars:opposition","overall"],["mercury_uranus:opposition","overall"],["sun_jupiter:square","work"],["sun_uranus:square","work"],["venus_uranus:square","overall"],["sun_pluto:opposition","overall"],["sun_saturn:sextile","love"],["mars_uranus:trine","love"],["mercury_saturn:trine","love"],["ingress:venus:aquarius","work"],["ingress:venus:aries","work"],["ingress:venus:cancer","work"],["ingress:venus:leo","work"],["ingress:mercury:cancer","overall"],["station:neptune:retrograde","overall"],["station:saturn:retrograde","overall"],["ingress:venus:libra","overall"],["ingress:sun:scorpio","overall"],["ingress:sun:scorpio","love"],["ingress:sun:scorpio","work"],["ingress:sun:scorpio","money"]];
const cfg=await loadConfigs("./config/"),before=structuredClone(cfg);
const key=(id,c)=>id+"|"+c,reviewed=new Set(targets.map(([id,c])=>key(id,c)));
assert.equal(reviewed.size,historical?7:30);
for(const [id,cat] of targets){
 assert.equal(before.semanticProse.single_overrides[id].applications[cat].primary_only,true);
 delete before.semanticProse.single_overrides[id].applications[cat];
 if(!Object.keys(before.semanticProse.single_overrides[id].applications).length)delete before.semanticProse.single_overrides[id];
}
const index=createInterpretationIndex(cfg),oldIndex=createInterpretationIndex(before);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const stats={days:0,raw:0,changed:0,oldEmpty:0,newEmpty:0,oldShown:0,newShown:0,oldEmptyShown:0,newEmptyShown:0,oldLabeled:0,newLabeled:0,oldShort:0,newShort:0,oldTransitions:0,newTransitions:0,rawByApplication:{},shownByApplication:{},cleared:{},remaining:{}};
const inc=(m,k)=>m[k]=(m[k]??0)+1;
function verifyActions(d,cat,quiet){assert.ok(d.actions.length<=4);for(const a of d.actions){assert.ok(a.categories.includes(cat)&&!blockedActionIds.has(a.id)&&semanticHintSupportsAction(d.hint,a.id));if(quiet)assert.ok(semanticQuietAllowed(a.id,cat,quietActionIds));}}
function invariant(a,b){for(const k of ["anchorId","ruleId","influenceIds","stars","meaning","hint_label","caution_hint","impact_labels"])assert.deepEqual(b[k],a[k],k);for(const k of ["mode","rule_id","explanation","explanation_groups","tendency","required_conditions","omitted","caution","context_review_id"])assert.deepEqual(b.semanticTrace[k],a.semanticTrace[k],k);}
const cand=id=>{const p=index.semanticProfiles.get(id);return{id:id+"@test",interpretationId:id,type:p.placement.kind,title:id,evidence:{bodies:p.placement.bodies??[p.placement.body??"moon"],interval:{startTime:"2026-12-20T00:00:00Z",endTime:"2026-12-20T04:00:00Z"}},strength:0.9,continuityStrength:0.9,background:["residence","retrograde"].includes(p.placement.kind),linkedTo:null,theme_ids:p.legacy_tags.themes,direction_ids:p.legacy_tags.directions};};
for(const [id,cat] of targets)for(const quiet of [false,true]){
 const x=cand(id),f={allInfluences:[x],quiet,periodAdvice:{anchorId:x.id,influenceIds:[x.id]}};
 const p=buildSemanticPlan(f,cat,index);assert.deepEqual(p,buildSemanticPlan(f,cat,oldIndex));
 const a=renderSemanticAdvice(f,p,oldIndex),b=renderSemanticAdvice(f,p,index);
 invariant(a,b);const app=cfg.semanticProse.single_overrides[id].applications[cat],v=app[quiet?"quiet":"day"];
 assert.equal(b.hint,v.hint);assert.deepEqual(b.actions.map(a=>a.id),v.actions);verifyActions(b,cat,quiet);
}
const start=process.argv[2]??(historical?"2026-01-02":"2027-01-01"),end=process.argv[3]??(historical?"2026-12-31":"2027-12-31"),report=process.argv[4];
assert.ok(start>="2026-01-02"&&end<="2027-12-31"&&start<=end);
const events=p=>p.flatMap(f=>(f.importantEvents??[]).map(e=>[e.title,e.exactTime,e.source_id]));
for(let ms=Date.parse(start+"T00:00+09:00");ms<=Date.parse(end+"T00:00+09:00");ms+=86400000){
 const date=new Date(ms+9*3600000).toISOString().slice(0,10),a=new Date(ms),b=new Date(ms+86400000);
 // Build the astronomical schedule and semantic selection once; the
 // unchanged selector gives identical plans with both dictionaries.
 const s=await buildJsonSchedule(store,a,b,cfg);
 const old={...s,blocks:s.blocks.map(block=>{const o={...block};for(const [cat,field] of Object.entries(fields))o[field]=block[field].map((f,i)=>{
  const p=block.semanticPlans[cat][i],d=f.periodAdvice;
  // Render the existing plan under the previous source-backed dictionary.
  const oldAdvice=renderSemanticAdvice(f,p,oldIndex);
  stats.raw++;if(!oldAdvice.actions.length)stats.oldEmpty++;if(!d.actions.length)stats.newEmpty++;
  invariant(oldAdvice,d);verifyActions(d,cat,f.quiet);
  const primary=key(p.sources[0].interpretationId,cat);
  const target=p.rule_id?[]:p.sources.filter(x=>x.role==="primary"&&reviewed.has(key(x.interpretationId,cat)));
  if(!target.length){assert.deepEqual(d,oldAdvice,date+" unaffected");}
  else{
   for(const x of target)inc(stats.rawByApplication,key(x.interpretationId,cat));
   if(JSON.stringify(d)!==JSON.stringify(oldAdvice))stats.changed++;
   if(!p.rule_id&&reviewed.has(primary)){
    assert.ok(d.actions.length,date+" primary reviewed action "+primary);
    if(!oldAdvice.actions.length)inc(stats.cleared,primary);
   }
  }
  assert.ok(oldAdvice.actions.length===0||d.actions.length>0,date+" no new action gap");
  if(!d.actions.length)inc(stats.remaining,primary);
  return {...f,periodAdvice:oldAdvice};});return o;})};
 for(const [cat,field] of Object.entries(fields))for(let sign=0;sign<12;sign++){
  const pp=presentationFortunes(s,sign,cat),qq=presentationFortunes(old,sign,cat);
  assert.deepEqual(events(pp),events(qq),date+" milestones");
  assert.deepEqual(pp.flatMap(p=>p.sourceFortunes),s.blocks.map(b=>b[field][sign]));
  assert.equal(pp[0].startTime,s.startTime);assert.equal(pp.at(-1).endTime,s.endTime);
  stats.oldShown+=qq.length;stats.newShown+=pp.length;stats.oldEmptyShown+=qq.filter(p=>!p.periodAdvice.actions.length).length;stats.newEmptyShown+=pp.filter(p=>!p.periodAdvice.actions.length).length;
  stats.oldLabeled+=qq.filter(p=>p.impactLabels?.length).length;stats.newLabeled+=pp.filter(p=>p.impactLabels?.length).length;
  stats.oldShort+=qq.filter(p=>p.shortPeriod).length;stats.newShort+=pp.filter(p=>p.shortPeriod).length;
  stats.oldTransitions+=qq.filter(p=>p.shortPeriod?.kind==="transition").length;stats.newTransitions+=pp.filter(p=>p.shortPeriod?.kind==="transition").length;
  for(let i=0;i<pp.length;i++){
   const p=pp[i],d=p.periodAdvice;
   if(i)assert.equal(pp[i-1].endTime,p.startTime);
   assert.ok(Date.parse(p.endTime)>Date.parse(p.startTime));
   assert.equal(!!p.shortPeriod,Date.parse(p.endTime)-Date.parse(p.startTime)<minimumAdviceMinutes*60000);
   if(p.shortPeriod)assert.ok(!p.impactLabels?.includes("chance"));
   for(const f of p.sourceFortunes)for(const c of f.allInfluences.filter(requiredBoundary))assert.ok(d.influenceIds.includes(c.id)||d.milestones?.some(n=>n.source_id===c.id));
   for(const t of [Date.parse(p.startTime),Date.parse(p.endTime)-1])assert.deepEqual(selectPresentedFortune(s,sign,t,cat).periodAdvice,d);
   const primary=d.semanticTrace.hint[0];if(!d.semanticTrace.rule_id&&primary.application.kind==="reviewed_override"){
    const id=primary.application.source.replace(/#application$/,"");
    if(reviewed.has(key(id,cat)))inc(stats.shownByApplication,key(id,cat));
   }
  }
 }
 stats.days++;
 if(stats.days===1||stats.days%20===0){console.log(date,stats.days,stats.raw,stats.oldEmpty,stats.newEmpty);if(report)await fs.writeFile(report,JSON.stringify({start,end,...stats},null,2));}
}
if(report)await fs.writeFile(report,JSON.stringify({start,end,...stats},null,2));
if(historical&&start==="2026-01-02"&&end==="2026-12-31"){
 assert.equal(stats.oldEmptyShown,108,"historical pre-review baseline");
 assert.equal(stats.newEmpty,0);assert.equal(stats.newEmptyShown,0);
 assert.deepEqual(new Set(Object.keys(stats.shownByApplication)),reviewed);
}
if(historical&&start==="2027-01-01"&&end==="2027-12-31"){
 assert.equal(stats.oldEmptyShown,0);assert.equal(stats.newEmpty,0);assert.equal(stats.newEmptyShown,0);
}
if(!historical&&start==="2027-01-01"&&end==="2027-12-31"){
 assert.equal(stats.oldEmptyShown,563,"pre-review baseline");
 assert.equal(stats.newEmpty,0);assert.equal(stats.newEmptyShown,0);
 assert.deepEqual(new Set(Object.keys(stats.shownByApplication)),reviewed);
}
console.log("PASS: unchanged selection, astronomical sources, prior integrations and required conditions; reviewed category applications",JSON.stringify(stats));
