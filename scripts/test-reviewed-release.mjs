import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex,quietActionIds,blockedActionIds} from "../engine/interpretation-data.js";
import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {renderSemanticAdvice,semanticQuietAllowed} from "../engine/semantic-prose.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes,selectPresentedFortune} from "../engine/timetable-fortune.js";
import {requiredBoundary} from "../engine/period-advice.js";
import {buildMidtermSummary} from "../engine/midterm-summary.js";
import "../engine/ephemeris-store.js";
process.env.TZ="Asia/Tokyo";globalThis.location={href:"https://test.invalid/oz/index.html"};globalThis.fetch=async p=>new Response(await fs.readFile(p));
const cfg=await loadConfigs("./config/"),index=createInterpretationIndex(cfg);
const previous={...cfg};for(const key of ["reviewedOverall","reviewedLove","reviewedMoney","reviewedWork"])delete previous[key];
const oldIndex=createInterpretationIndex(previous);
const fields={overall:"timetable",love:"loveTimetable",money:"moneyTimetable",work:"workTimetable"};
const cand=id=>{const p=index.semanticProfiles.get(id);return{id:id+"@test",interpretationId:id,type:p.placement.kind,title:id,evidence:{bodies:p.placement.bodies??[p.placement.body??"moon"],interval:{startTime:"2027-01-01T00:00:00Z",endTime:"2027-01-01T04:00:00Z"}},strength:.9,continuityStrength:.9,background:["residence","retrograde"].includes(p.placement.kind),linkedTo:null,theme_ids:p.legacy_tags.themes,direction_ids:p.legacy_tags.directions};};
let frames=0,tags=0,empty=0;
function check(d,cat,quiet,row){
 assert.deepEqual([d.guidance,d.hint,d.caution_hint],row.slice(0,3));
 assert.equal(d.hint_label,"星の力を活かすヒント");
 assert.deepEqual(d.actions.map(a=>a.id),row[3].map(e=>e[0]));
 for(const a of d.actions){assert.ok(a.categories.includes(cat)&&!blockedActionIds.has(a.id));if(quiet)assert.ok(semanticQuietAllowed(a.id,cat,quietActionIds));assert.ok(d[a.reviewedEvidence.field].includes(a.reviewedEvidence.cue));}
}
for(const [id,apps] of index.reviewedSingles)for(const cat of Object.keys(fields))for(const quiet of [false,true]){
 const x=cand(id),f={allInfluences:[x],quiet,periodAdvice:{anchorId:x.id,influenceIds:[x.id]}};
 const plan=buildSemanticPlan(f,cat,index);assert.deepEqual(plan,buildSemanticPlan(f,cat,oldIndex));
 const d=renderSemanticAdvice(f,plan,index),a=renderSemanticAdvice(f,plan,oldIndex);
 const row=apps[cat][quiet?"quiet":"day"];check(d,cat,quiet,row);
 assert.equal(d.meaning,a.meaning);assert.deepEqual(d.influenceIds,a.influenceIds);assert.deepEqual(d.semanticTrace.required_conditions,a.semanticTrace.required_conditions);
 frames++;tags+=d.actions.length;if(!d.actions.length)empty++;
}
assert.deepEqual([frames,tags,empty],[3840,4874,423]);
for(const mutate of [
 c=>delete c.reviewedOverall,
 c=>c.reviewedOverall.entries.voc.day[3].push(["reading",1,"存在しない根拠"]),
 c=>c.reviewedLove.entries.voc.quiet[3]=[["line",1,"LINE"]],
 c=>delete c.reviewedWork.entries.voc
]){const c=structuredClone(cfg);mutate(c);assert.throws(()=>createInterpretationIndex(c),/個別レビュー設定/);}
console.log("PASS all 3840 reviewed variants, evidence, empty tags, category and quiet policy.");
const midterm=JSON.parse(await fs.readFile("./config/midterm-periods.json"));
let midtermChecks=0;
for(const date of ["2027-01-01","2027-04-01","2027-07-01","2027-10-01","2027-12-31"])for(let sign=0;sign<12;sign++)for(const cat of Object.keys(fields)){
 const m=buildMidtermSummary(midterm,sign,cat,new Date(date+"T12:00:00+09:00"));assert.ok(m.available&&m.text&&Array.isArray(m.stars));midtermChecks++;
}
console.log("PASS "+midtermChecks+" midterm summaries");
if(process.argv.includes("--no-ephemeris"))process.exit(0);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
let singles=0,derived=0,shown=0;
for(const date of ["2026-12-19","2026-12-22","2027-01-01","2027-01-10","2027-02-15","2027-04-01","2027-07-01","2027-10-01","2027-12-31"]){
 const start=new Date(date+"T00:00:00+09:00"),end=new Date(+start+86400000),s=await buildJsonSchedule(store,start,end,cfg);
 for(const [cat,field] of Object.entries(fields)){
  for(const b of s.blocks)for(const [sign,f] of b[field].entries()){
   const p=b.semanticPlans[cat][sign],d=f.periodAdvice,old=renderSemanticAdvice(f,p,oldIndex);
   if(p.sources.length===1&&!p.rule_id){
    check(d,cat,f.quiet,index.reviewedSingles.get(p.sources[0].interpretationId)[cat][f.quiet?"quiet":"day"]);singles++;
   }else{
    const {milestoneCandidate:_,...actual}=d,{milestoneCandidate:__,...expected}=old;
    assert.deepEqual(actual,expected,"reviewed compound/context changed");derived++;
   }
   assert.deepEqual(d.influenceIds,old.influenceIds);
  }
  for(let sign=0;sign<12;sign++){
   const periods=presentationFortunes(s,sign,cat);
   assert.equal(periods[0].startTime,s.startTime);assert.equal(periods.at(-1).endTime,s.endTime);
   for(const [i,p] of periods.entries()){
    if(i)assert.equal(periods[i-1].endTime,p.startTime);
    for(const f of p.sourceFortunes)for(const c of f.allInfluences.filter(requiredBoundary))if(f.periodAdvice.influenceIds.includes(c.id))assert.ok(p.periodAdvice.influenceIds.includes(c.id)||p.periodAdvice.milestones?.some(n=>n.source_id===c.id));
    assert.deepEqual(selectPresentedFortune(s,sign,Date.parse(p.startTime),cat).periodAdvice,p.periodAdvice);shown++;
   }
  }
 }
}
assert.ok(singles>0&&derived>0&&shown>0);
console.log("PASS actual ephemeris samples", {singles,derived,shown});
