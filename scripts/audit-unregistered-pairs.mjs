// Candidate audit only: co-occurrence does not imply a meaningful integration.
// Usage: node scripts/audit-unregistered-pairs.mjs [start-JST] [end-JST] [full-json-output]
import fs from "node:fs/promises";import assert from "node:assert/strict";import "../engine/ephemeris-store.js";import {loadConfigs} from "../engine/config-loader.js";import {createInterpretationIndex} from "../engine/interpretation-data.js";import {buildJsonSchedule} from "../engine/json-schedule-engine.js";import {compatibleTime} from "../engine/fortune-candidates.js";import {requiredContext,lunarThemeMinimum} from "../engine/period-advice.js";
process.env.TZ="Asia/Tokyo";globalThis.location={href:"https://test.invalid/oz/index.html"};globalThis.fetch=async p=>new Response(await fs.readFile(p));const configs=await loadConfigs("./config/"),idx=createInterpretationIndex(configs);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const start=process.argv[2]??"2026-12-25",end=process.argv[3]??"2027-02-28",output=process.argv[4];
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(start)&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&start>= "2026-01-02"&&end<= "2027-12-31"&&start<=end);
const fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};const out={};const totals={};let days=0;
const strong=c=>c.type!=="aspect"||c.continuityStrength>=lunarThemeMinimum;
for(let t=Date.parse(start+"T00:00+09:00");t<=Date.parse(end+"T00:00+09:00");t+=86400000){
 const date=new Date(t+9*3600000).toISOString().slice(0,10),s=await buildJsonSchedule(store,new Date(t),new Date(t+86400000),configs,{semanticProse:false});days++;
 for(const [cat,key] of Object.entries(fields))for(const b of s.blocks)for(let sign=0;sign<12;sign++){
  const f=b[key][sign],plan=b.semanticPlans[cat][sign];if(plan.rule_id)continue;
  const a=f.allInfluences.find(c=>c.id===plan.primary_id);if(!a||a.linkedTo||!strong(a)||(requiredContext(a)&&a.type!=="voc")||f.allInfluences.some(c=>c!==a&&requiredContext(c)))continue;
  const dur=(Date.parse(f.endTime)-Date.parse(f.startTime))/60000;
  const scope=(totals[cat]??={single:0,minutes:0});scope.single++;scope.minutes+=dur;
  for(const c of f.allInfluences){
   if(c===a||c.linkedTo||requiredContext(c)||!strong(c)||!compatibleTime(a,c)||!["aspect","residence","retrograde"].includes(c.type))continue;
   const cr=c.categoryRelevance?.[cat]??0;if(cr<=0)continue;
   const p=idx.semanticProfiles.get(a.interpretationId),q=idx.semanticProfiles.get(c.interpretationId);
   if(a.type==="voc"&&(c.type!=="aspect"||c.evidence.bodies.includes("moon")||q.attention.required||q.anchors.some(x=>x.priority==="condition")))continue;
   const related=(idx.semanticIntegration.byProfile.get(a.interpretationId)??[]).filter(r=>r.member_ids.includes(c.interpretationId));
   if(related.some(r=>r.categories.includes(cat)))continue;
   const kind=a.type==="voc"?"voc":a.type==="aspect"&&c.type==="aspect"?"aspects":"states";
   const members=[a.interpretationId,c.interpretationId].sort(),k=[kind,cat,...members].join(" / ");
   const row=out[k]??={kind,cat,members,backgroundCompanion:0,count:0,minutes:0,legacy:0,strengthWeight:0,scoreWeight:0,days:{},primaryCounts:{},sample:{date,sign,primary:a.interpretationId,companion:c.interpretationId,primaryRelevance:a.categoryRelevance?.[cat],companionRelevance:cr,companionStrength:c.continuityStrength,related:related.map(r=>({id:r.id,categories:r.categories,mode:r.mode}))}};
   row.count++;row.backgroundCompanion+=Number(c.background);row.minutes+=dur;row.legacy+=Number(f.periodAdvice.influenceIds.includes(c.id));row.strengthWeight+=dur*c.continuityStrength;row.scoreWeight+=dur*cr*c.continuityStrength;row.days[date]=(row.days[date]??0)+1;row.primaryCounts[a.interpretationId]=(row.primaryCounts[a.interpretationId]??0)+1;
  }
 }
}
const rows=Object.values(out).map(x=>({...x,dayCount:Object.keys(x.days).length,meanRelevanceStrength:x.scoreWeight/x.minutes,meanStrength:x.strengthWeight/x.minutes})).sort((a,b)=>b.minutes-a.minutes);
const kinds=Object.fromEntries(["voc","aspects","states"].map(k=>[k,rows.filter(r=>r.kind===k).length]));
const report={start,end,days,totals,kinds,candidateApplications:rows.length,rows};
if(output)await fs.writeFile(output,JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,rows:Object.fromEntries(["voc","aspects","states"].map(k=>[k,rows.filter(r=>r.kind===k).slice(0,10).map(({days,primaryCounts,...r})=>r)]))},null,2));
