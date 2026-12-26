// Final selection audit: compare with the pre-ten-combinations revision and
// separately isolate the ten explicit additions using the current engine.
// Usage: node scripts/test-moon-selection-final.mjs <pre-review-checkout>
// Run from the current repository root with data/ephemeris present.
import fs from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex} from "../engine/interpretation-data.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {renderSemanticAdvice} from "../engine/semantic-prose.js";
import {presentationFortunes} from "../engine/timetable-fortune.js";

process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
assert.ok(process.argv[2],"Pass checkout of pre-review revision 6749670908fbdbc9811890045cf696f7d1514467");
const previous=path.resolve(process.argv[2]);
const {loadConfigs:oldLoad}=await import(pathToFileURL(path.join(previous,"engine/config-loader.js")).href);
const {buildJsonSchedule:oldBuild}=await import(pathToFileURL(path.join(previous,"engine/json-schedule-engine.js")).href);
const old=await oldLoad(path.join(previous,"config")+"/"),now=await loadConfigs("./config/");
// This historical audit isolates the ten Moon rules; later VOC additions
// are covered by test-voc-venus-jupiter.mjs instead.
const laterVocRules=new Set(["voc-venus-jupiter-enjoyment","voc-venus-jupiter-budget",...now.semanticIntegration.rules.filter(r=>r.voc_review_wave>0).map(r=>r.id)]);
now.semanticIntegration.rules=now.semanticIntegration.rules.filter(r=>!laterVocRules.has(r.id));
for(const id of laterVocRules)delete now.semanticProse.integrations[id];
const index=createInterpretationIndex(now);
const categories=["overall","love","money","work"];
const fields={overall:"timetable",love:"loveTimetable",money:"moneyTimetable",work:"workTimetable"};
const expected=[
 ["scorpio-moon-pluto-depth","moon_pluto:square","scorpio"],
 ["gemini-moon-pluto-curiosity","moon_pluto:trine","gemini"],
 ["libra-moon-saturn-responsibility","moon_saturn:opposition","libra"],
 ["aquarius-moon-pluto-change","moon_pluto:conjunction","aquarius"],
 ["virgo-moon-mars-improvement","moon_mars:conjunction","virgo"],
 ["sagittarius-moon-pluto-perspective","moon_pluto:sextile","sagittarius"],
 ["sagittarius-moon-uranus-freedom","moon_uranus:opposition","sagittarius"],
 ["scorpio-moon-jupiter-expansion","moon_jupiter:square","scorpio"],
 ["leo-moon-mercury-expression","moon_mercury:opposition","leo"],
 ["cancer-moon-saturn-care","moon_saturn:square","cancer"]
];
const newIds=new Set(expected.map(x=>x[0]));
assert.equal(old.semanticIntegration.rules.length,65);
assert.equal(now.semanticIntegration.rules.length,75);
assert.deepEqual(now.semanticIntegration.rules.filter(r=>!newIds.has(r.id)),old.semanticIntegration.rules);
for(const [id,aspect,sign] of expected){
 const r=index.semanticIntegration.rules.get(id),p=now.semanticProse.integrations[id];
 assert.equal(r.mode,"adjust",id);
 assert.deepEqual(r.member_ids,[aspect,"residence:moon:"+sign],id);
 assert.deepEqual(new Set(r.categories),new Set(categories),id);
 assert.deepEqual(new Set(r.fallback_categories),new Set(categories),id);
 assert.deepEqual(p.reviewed_explanation.interpretation_ids,r.member_ids,id);
 assert.equal(p.caution_policy,"split",id);
 for(const c of categories){
  assert.ok(p.applications[c].day.caution,id);
  assert.equal(p.applications[c].day.caution,p.applications[c].quiet.caution,id);
 }
}
const reduced=structuredClone(now);
reduced.semanticIntegration.rules=reduced.semanticIntegration.rules.filter(r=>!newIds.has(r.id));
for(const id of newIds)delete reduced.semanticProse.integrations[id];
const reducedIndex=createInterpretationIndex(reduced);

// Independent checks against the actual candidate evidence.
const ms=s=>Date.parse(s);
const milestone=c=>c.type==="voc"||["station","ingress","voc_end"].includes(c.type)||
 (c.type==="aspect"&&(!!c.evidence.event||!!c.evidence.exactEvents?.length&&c.evidence.bodies.every(b=>["jupiter","saturn","uranus","neptune","pluto"].includes(b))));
function simultaneous(a,b){
 const x=a.evidence,y=b.evidence;
 if(x.event&&y.event)return x.event.exactTime===y.event.exactTime;
 if(x.event&&y.interval)return ms(y.interval.startTime)<=ms(x.event.exactTime)&&ms(x.event.exactTime)<ms(y.interval.endTime);
 if(y.event&&x.interval)return ms(x.interval.startTime)<=ms(y.event.exactTime)&&ms(y.event.exactTime)<ms(x.interval.endTime);
 return !!(x.interval&&y.interval&&Math.max(ms(x.interval.startTime),ms(y.interval.startTime))<Math.min(ms(x.interval.endTime),ms(y.interval.endTime)));
}
const sig=a=>[a.ruleId,a.anchorId,a.influenceIds,a.stars,a.meaning,a.guidance,a.hint_label,a.hint,a.caution_hint??null,a.actions,a.milestoneCandidate??null];
const bump=(obj,k,n=1)=>obj[k]=(obj[k]??0)+n;
function stats(){return {days:0,raw:0,rawBlocks:0,existingIntegrated:0,existingSingle:0,added:0,withVoc:0,withMilestone:0,linkedMoonStates:0,moonResidencePrimary:0,unreviewedEligiblePairs:0,unreviewedTypes:{},exclusions:{},byRule:{},byCategory:{},byDayNight:{},actualDates:{},presentedBaseline:0,presentedNow:0};}
const reports={continuous:stats(),seasonal:stats()};
const dates=[];
for(let t=ms("2026-12-22T00:00+09:00");t<=ms("2027-02-28T00:00+09:00");t+=86400000)dates.push(["continuous",new Date(t+9*3600000).toISOString().slice(0,10)]);
for(const y of [2026,2027])for(let m=1;m<=12;m++){const d=y+"-"+String(m).padStart(2,"0")+"-15";if(d<"2026-12-22"||d>"2027-02-28")dates.push(["seasonal",d]);}
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
for(const [group,date] of dates){
 const report=reports[group],t=ms(date+"T00:00+09:00");
 const [a,b]=[await oldBuild(store,new Date(t),new Date(t+86400000),old,{semanticProse:false}),await buildJsonSchedule(store,new Date(t),new Date(t+86400000),now,{semanticProse:false})];
 for(const k of ["events","voc","windows","adviceBoundaries"])assert.deepEqual(b[k],a[k],date+" "+k);
 assert.deepEqual(b.blocks.map(q=>[q.startTime,q.endTime]),a.blocks.map(q=>[q.startTime,q.endTime]),date+" raw boundaries");
 report.days++;report.rawBlocks+=b.blocks.length;
 // Render both versions using the same current prose engine so that the
 // separate canonical-planet-description update is not a confounder.
 const baselineRendered={...b,blocks:[]},currentRendered={...b,blocks:[]};
 for(let i=0;i<b.blocks.length;i++){
  const ob=a.blocks[i],nb=b.blocks[i],rb={...nb},rc={...nb};
  const moonSign=now.signs.signs[nb.positions.planets.moon.sign_index].id;
  for(const c of categories){
   const field=fields[c];rb[field]=[];rc[field]=[];
   for(let sign=0;sign<12;sign++){
    const tag=[date,i,c,sign].join(" / "),f=nb[field][sign],of=ob[field][sign],plan=nb.semanticPlans[c][sign],op=ob.semanticPlans[c][sign];
    report.raw++;
    assert.deepEqual(f.allInfluences,of.allInfluences,tag+" candidates");
    assert.equal(f.periodAdvice.anchorId,of.periodAdvice.anchorId,tag+" anchor");
    assert.equal(plan.primary_id,op.primary_id,tag+" primary");
    const base=buildSemanticPlan(f,c,reducedIndex);
    assert.equal(base.rule_id,op.rule_id,tag+" existing selection");
    const all=f.allInfluences,byId=new Map(all.map(x=>[x.id,x])),primary=byId.get(plan.primary_id);
    const sources=new Set(plan.sources.map(x=>x.id));
    assert.equal(sources.size,plan.sources.length,tag+" duplicate source");
    assert.ok(all.filter(milestone).every(x=>sources.has(x.id)),tag+" required context lost");
    const moon=all.find(x=>x.interpretationId==="residence:moon:"+moonSign);
    assert.ok(moon,tag+" actual Moon sign");
    if(all.some(x=>x.type==="voc"))report.withVoc++;
    if(all.some(x=>milestone(x)&&x.type!=="voc"))report.withMilestone++;
    if(moon.linkedTo){report.linkedMoonStates++;assert.ok(!sources.has(moon.id),tag+" linked residence duplicated");}
    if(primary.type==="residence"&&primary.evidence.bodies.includes("moon"))report.moonResidencePrimary++;
    if(plan.rule_id){
     const r=index.semanticIntegration.rules.get(plan.rule_id),members=plan.sources.filter(s=>s.role!=="context");
     assert.ok(r?.categories.includes(c)&&r.mode!=="separate",tag+" registered rule");
     assert.deepEqual(members.map(s=>s.interpretationId).sort(),r.member_ids.slice().sort(),tag+" exact members");
     const candidates=members.map(s=>byId.get(s.id));
     assert.ok(candidates.every(x=>!x.linkedTo&&(x.type!=="aspect"||x.continuityStrength>=0.4)),tag+" source strength and linkage");
     assert.ok(candidates.every((x,j)=>candidates.slice(j+1).every(y=>simultaneous(x,y))),tag+" true overlap");
    }else assert.equal(plan.sources.filter(s=>s.role!=="context").length,1,tag+" no inferred integration");
    const match=expected.find(([,aspect,sign])=>aspect===primary.interpretationId&&sign===moonSign);
    const eligibleLunar=primary.type==="aspect"&&primary.evidence.bodies.includes("moon")&&!primary.linkedTo&&primary.continuityStrength>=0.4&&!moon.linkedTo&&moon.background&&simultaneous(primary,moon)&&
     ((moon.categoryRelevance?.[c]??1)>0||(primary.categoryRelevance?.[c]??0)>0);
    const hasContext=all.some(milestone);
    const wants=match&&eligibleLunar&&!hasContext&&!base.rule_id?match[0]:null;
    if(match){
     if(base.rule_id)bump(report.exclusions,"existing_rule");
     else if(hasContext)bump(report.exclusions,"voc_or_milestone");
     else if(!eligibleLunar)bump(report.exclusions,"candidate_gate");
    }
    if(!match&&eligibleLunar&&!hasContext&&!base.rule_id){
     report.unreviewedEligiblePairs++;
     bump(report.unreviewedTypes,moon.interpretationId+" / "+primary.interpretationId);
     assert.equal(plan.rule_id,null,tag+" unreviewed pair");
    }
    const expectedRule=base.rule_id??wants;
    assert.equal(plan.rule_id,expectedRule,tag+" only eligible reviewed fallback");
    const before=renderSemanticAdvice(f,base,reducedIndex),after=renderSemanticAdvice(f,plan,index);
    rb[field].push({...f,periodAdvice:before});rc[field].push({...f,periodAdvice:after});
    if(wants){
     assert.equal(plan.sources.length,2,tag+" exactly two");
     assert.ok(!hasContext&&primary.evidence.bodies.includes("moon"),tag+" lunar primary only");
     assert.equal(after.semanticTrace.explanation_groups.length,1,tag+" single integrated explanation");
     assert.ok(after.caution_hint&&after.hint_label==="星の力を活かすヒント",tag+" independent caution");
     assert.equal(after.meaning.split("感情や内面を象徴する月").length,2,tag+" Moon explained once");
     report.added++;bump(report.byRule,wants);bump(report.byCategory,c);bump(report.byDayNight,wants+" / "+c+" / "+(f.quiet?"quiet":"day"));bump(report.actualDates,date);
    }else{
     assert.deepEqual(sig(after),sig(before),tag+" unchanged presentation");
     if(base.rule_id)report.existingIntegrated++;else report.existingSingle++;
    }
   }
  }
  baselineRendered.blocks.push(rb);currentRendered.blocks.push(rc);
 }
 for(const c of categories)for(let sign=0;sign<12;sign++){
  report.presentedBaseline+=presentationFortunes(baselineRendered,sign,c).length;
  report.presentedNow+=presentationFortunes(currentRendered,sign,c).length;
 }
}
for(const r of Object.values(reports))assert.equal(r.raw,r.existingIntegrated+r.existingSingle+r.added);
assert.equal(reports.continuous.days,69);
assert.equal(reports.continuous.raw,55296);
for(const [id] of expected)for(const c of categories)for(const q of ["day","quiet"])assert.ok(reports.continuous.byDayNight[id+" / "+c+" / "+q],id+" "+c+" "+q+" actual occurrence");
for(const report of Object.values(reports))report.unreviewedTypes=Object.entries(report.unreviewedTypes).sort((a,b)=>b[1]-a[1]);
console.log(JSON.stringify(reports,null,2));
console.log("PASS: preserved pre-review astronomical data, selections, required contexts and existing prose; all ten exact fallback rules and all day/night applications verified.");
