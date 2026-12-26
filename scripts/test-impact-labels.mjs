// Pilot: labels appear only for individually reviewed category/variant
// applications and never change the schedule, body, or important events.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex} from "../engine/interpretation-data.js";
import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {renderSemanticAdvice} from "../engine/semantic-prose.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes,selectPresentedFortune,minimumAdviceMinutes} from "../engine/timetable-fortune.js";
import {renderFortune,renderPeriod,formatRange} from "../engine/fortune-page.js";
process.env.TZ="Asia/Tokyo";globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const cfg=await loadConfigs("./config/"),base=structuredClone(cfg);
const ids=new Set(["chance","caution","change","review"]),names={chance:"チャンス",caution:"注意",change:"変化",review:"見直し"};
for(const table of [base.semanticProse.integrations,base.semanticProse.single_overrides])for(const entry of Object.values(table))for(const a of Object.values(entry.applications))for(const key of ["day","quiet"])delete a[key].impact_labels;
const invalid=mutate=>{const copy=structuredClone(cfg);mutate(copy.semanticProse);assert.throws(()=>createInterpretationIndex(copy),/影響ラベル/);};
const target=d=>d.integrations["voc-venus-jupiter-enjoyment"].applications.money.day;
invalid(d=>target(d).impact_labels=["unknown"]);
invalid(d=>target(d).impact_labels=["chance","chance"]);
invalid(d=>target(d).impact_labels=["chance","caution","change"]);
invalid(d=>target(d).impact_labels="chance");
invalid(d=>d.integrations["growth-curiosity"].applications.overall.day.impact_labels=["caution"]);
// DOM-only rendering check, including the deliberate absence of labels
// inside the expanded card and on the current fortune card.
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.className="";this.dataset={};this.text="";}
 set textContent(v){this.text=v;this.children=[];}
 get textContent(){return this.text+this.children.map(x=>x.textContent).join("");}
 append(...children){this.children.push(...children);}
 find(tag){return this.children.flatMap(x=>[...(x.tag===tag?[x]:[]),...x.find(tag)]);}
}
globalThis.document={createElement:tag=>new Element(tag)};
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const fields={overall:"timetable",love:"loveTimetable",money:"moneyTimetable",work:"workTimetable"};
const stats={days:0,raw:0,shown:0,short:0,important:0,tagged:0,blank:0,byLabel:{},byCategory:{},examples:{},blankDates:[],completelyBlankSignDays:0,categoryDaysWithoutLabels:0};
const inc=(x,k)=>{x[k]=(x[k]??0)+1;};
const advice=({impact_labels,...a})=>a;
const allowed=(f,category)=>{
 const a=f.periodAdvice,rule=a.semanticTrace.rule_id,sources=a.semanticTrace.tendency;
 if(sources.length!==1&&rule===null)return [];
 if(rule==="voc-venus-jupiter-enjoyment"&&["money","love"].includes(category))return f.quiet?["caution"]:["chance","caution"];
 if(rule==="voc-venus-jupiter-budget"&&category==="money")return ["caution"];
 if(rule==="voc-connect-and-learn"&&category==="work"&&!f.quiet)return ["chance"];
 if(rule==="voc-build-on-progress"&&["overall","work"].includes(category)&&!f.quiet)return ["chance"];
 if(rule==="voc-speak-and-listen"&&category==="love")return ["caution"];
 if(["voc-dreams-and-reality","voc-check-big-ideas"].includes(rule)&&category==="money")return ["caution"];
 if(rule==="voc-try-a-first-step"&&category==="work"&&!f.quiet)return ["chance"];
 if(rule==="voc-act-on-enjoyment"&&category==="love"&&!f.quiet)return ["chance"];
 if(["voc-imagination-and-facts","voc-explore-changing-tastes"].includes(rule)&&category==="money")return ["caution"];
 if(rule==="voc-express-passion"&&category==="love"&&!f.quiet)return ["chance"];
 if(rule==="voc-put-thoughts-into-action"&&category==="work"&&!f.quiet)return ["chance"];
 if(rule==="voc-direct-words-with-care"&&category==="love")return ["caution"];
 if(rule==="voc-focus-without-forcing"&&category==="work")return ["caution"];
 if(rule==="aquarius-moon-pluto-change"&&category==="overall")return ["change"];
 if(rule==="review-before-concluding"&&["overall","work","money"].includes(category))return ["review"];
 if(!rule&&a.semanticTrace.hint.length===1&&a.semanticTrace.hint[0].application.source==="retrograde:mercury#application")return ["review"];
 return [];
};
// Every pilot entry also gets a deterministic check, even if its
// standalone configuration is not selected in the sampled actual dates.
const index=createInterpretationIndex(cfg);
function synthetic(ids,category,quiet){
 const allInfluences=ids.map(id=>{
  const p=index.semanticProfiles.get(id);
  return {id:id+"@test",interpretationId:id,type:p.placement.kind,title:id,
   evidence:{bodies:p.placement.bodies??[p.placement.body??"moon"],interval:{startTime:"2026-12-20T00:00:00Z",endTime:"2026-12-20T04:00:00Z"}},
   strength:0.9,continuityStrength:0.9,background:["residence","retrograde"].includes(p.placement.kind),linkedTo:null,theme_ids:p.legacy_tags.themes,direction_ids:p.legacy_tags.directions};
 });
 const f={allInfluences,quiet,periodAdvice:{anchorId:allInfluences[0].id,influenceIds:allInfluences.map(c=>c.id)}};
 return {...f,periodAdvice:renderSemanticAdvice(f,buildSemanticPlan(f,category,index),index)};
}
for(const quiet of [false,true]){
 for(const c of Object.keys(fields)){
  assert.deepEqual(synthetic(["retrograde:mercury"],c,quiet).periodAdvice.impact_labels,["review"]);
  assert.equal(synthetic(["venus_jupiter:trine"],c,quiet).periodAdvice.impact_labels,undefined,"no automatic trine label");
  assert.equal(synthetic(["ingress:moon:virgo"],c,quiet).periodAdvice.impact_labels,undefined,"no automatic milestone label");
 }
 for(const [aspect,category,labels] of [
  ["venus_mars:conjunction","love",quiet?[]:["chance"]],
  ["mercury_mars:trine","work",quiet?[]:["chance"]],
  ["mercury_mars:square","love",["caution"]],
  ["mars_pluto:square","work",["caution"]],
  ["mars_jupiter:conjunction","work",quiet?[]:["chance"]],
  ["venus_mars:trine","love",quiet?[]:["chance"]],
  ["mercury_neptune:square","money",["caution"]],
  ["venus_uranus:square","money",["caution"]],
 ])assert.deepEqual(synthetic(["voc",aspect],category,quiet).periodAdvice.impact_labels??[],labels);
 const f=synthetic(["voc","venus_jupiter:trine"],"money",quiet);
 assert.deepEqual(f.periodAdvice.impact_labels,quiet?["caution"]:["chance","caution"]);
 const tiny={...f,startTime:"2026-12-20T00:00:00Z",endTime:"2026-12-20T00:05:00Z"};
 const slots=presentationFortunes({blocks:[{moneyTimetable:[tiny]}]},0,"money");
 assert.deepEqual(slots[0].impactLabels,["caution"]);
 assert.deepEqual(synthetic(["voc","venus_jupiter:trine"],"love",quiet).periodAdvice.impact_labels,quiet?["caution"]:["chance","caution"]);
 for(const c of ["overall","work"])assert.equal(synthetic(["voc","venus_jupiter:trine"],c,quiet).periodAdvice.impact_labels,undefined);
}
const dates=Array.from({length:69},(_,i)=>new Date(Date.parse("2026-12-22T00:00+09:00")+i*86400000+9*3600000).toISOString().slice(0,10));
for(const date of dates){
 const t=Date.parse(date+"T00:00+09:00"),a=new Date(t),b=new Date(t+86400000);
 const [before,after]=[await buildJsonSchedule(store,a,b,base),await buildJsonSchedule(store,a,b,cfg)];
 stats.days++;
 for(const k of ["events","voc","windows","adviceBoundaries"])assert.deepEqual(after[k],before[k]);
 assert.deepEqual(after.blocks.map(b=>[b.startTime,b.endTime]),before.blocks.map(b=>[b.startTime,b.endTime]));
 let allTagged=0;const signLabels=Array(12).fill(0);
 for(const [category,key] of Object.entries(fields))for(let sign=0;sign<12;sign++){
  for(let i=0;i<after.blocks.length;i++){
   stats.raw++;
   const f=after.blocks[i][key][sign],g=before.blocks[i][key][sign];
   assert.deepEqual(advice(f.periodAdvice),g.periodAdvice);
   assert.deepEqual(f.periodAdvice.impact_labels??[],allowed(f,category));
  }
  const p=presentationFortunes(after,sign,category),q=presentationFortunes(before,sign,category);
  assert.equal(p.length,q.length);let dayTags=0;
  for(let i=0;i<p.length;i++){
   const x=p[i],y=q[i],labels=x.impactLabels??[];
   stats.shown++;assert.equal(x.startTime,y.startTime);assert.equal(x.endTime,y.endTime);
   assert.deepEqual(advice(x.periodAdvice),y.periodAdvice);assert.deepEqual(x.importantEvents,y.importantEvents);
   assert.deepEqual(x.shortPeriod,y.shortPeriod);assert.deepEqual(x.editorialBridges,y.editorialBridges);
   if(x.shortPeriod){stats.short++;assert.ok(!labels.includes("chance"));}
   if(x.importantEvents?.length)stats.important++;
   if(labels.length){stats.tagged++;dayTags++;allTagged++;signLabels[sign]++;inc(stats.byCategory,category);}
   else stats.blank++;
   assert.ok(labels.length<=2&&new Set(labels).size===labels.length&&labels.every(id=>ids.has(id)&&x.periodAdvice.impact_labels.includes(id)));
   for(const label of labels){
    inc(stats.byLabel,label);
    if(!stats.examples[label]||stats.examples[label].short)stats.examples[label]={date,sign,category,time:formatRange(x,after.endTime),short:!!x.shortPeriod,stars:x.periodAdvice.stars,labels,guide:x.periodAdvice.guidance};
   }
   const ui=renderPeriod(x,after.endTime),card=ui.children[1],summary=ui.children[0];
   const badges=n=>n.find("span").filter(e=>e.className.startsWith("impact-tag "));
   assert.deepEqual(badges(summary).map(n=>n.textContent),labels.map(id=>names[id]));
   assert.equal(badges(card).length,0);assert.equal(card.textContent,renderFortune(y,before.endTime).textContent);
   assert.equal(summary.textContent,formatRange(x,after.endTime)+labels.map(id=>names[id]).join("")+x.periodAdvice.stars.join("・"));
   if(labels.length)assert.deepEqual(selectPresentedFortune(after,sign,Date.parse(x.startTime),category).impactLabels,labels);
  }
  if(!dayTags)stats.categoryDaysWithoutLabels++;
 }
 stats.completelyBlankSignDays+=signLabels.filter(n=>!n).length;
 if(!allTagged)stats.blankDates.push(date);
}
assert.ok(stats.tagged>0&&stats.blank>stats.tagged);
assert.ok(stats.blankDates.length>0);
assert.ok(stats.byLabel.chance>0&&stats.byLabel.caution>0);
console.log("PASS: labels only; astronomy, chronology, advice and all important events unchanged");
console.log(JSON.stringify(stats,null,2));
