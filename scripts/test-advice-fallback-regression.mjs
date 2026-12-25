// Compare the actual old and new engines and their dictionaries, with the
// same astronomical data. Run from the current repo root:
// node scripts/test-advice-fallback-regression.mjs /path/to/previous/repo [start-JST] [end-JST]
import fs from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes} from "../engine/timetable-fortune.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
assert.ok(process.argv[2],"Specify previous repository directory");
const previous=path.resolve(process.argv[2]);
const oldBuild=(await import(pathToFileURL(path.join(previous,"engine/json-schedule-engine.js")).href)).buildJsonSchedule;
const oldLoad=(await import(pathToFileURL(path.join(previous,"engine/config-loader.js")).href)).loadConfigs;
const old=await oldLoad(path.join(previous,"config")+"/"),now=await loadConfigs("./config/");
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const start=process.argv[3]??"2026-12-22",end=process.argv[4]??"2027-02-28";
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(start)&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&start>= "2026-01-02"&&end<= "2027-12-31"&&start<=end);
const fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const oldRules=new Map(old.semanticIntegration.rules.map(r=>[r.id,r]));
const addedFallbacks=new Map(now.semanticIntegration.rules.map(r=>[r.id,(r.fallback_categories??[]).filter(c=>!oldRules.get(r.id)?.categories.includes(c))]).filter(([,cats])=>cats.length));
assert.ok(addedFallbacks.size,"No new fallback applications");
let previousIntegrated=0,oldSingle=0,added=0,unchangedSingle=0,rawCount=0,days=0;
const counts={},rawAdds={},dates={};
const sig=a=>[a.stars,a.meaning,a.guidance,a.hint_label,a.hint,a.caution_hint??null,a.actions.map(x=>[x.id,x.label]),a.milestones??[]];
for(let t=Date.parse(start+"T00:00+09:00");t<=Date.parse(end+"T00:00+09:00");t+=86400000){
  const date=new Date(t+9*3600000).toISOString().slice(0,10);days++;
  const a=await oldBuild(store,new Date(t),new Date(t+86400000),old),b=await buildJsonSchedule(store,new Date(t),new Date(t+86400000),now);
  assert.deepEqual(a.events,b.events);assert.deepEqual(a.windows,b.windows);
  assert.deepEqual(a.blocks.map(x=>[x.startTime,x.endTime]),b.blocks.map(x=>[x.startTime,x.endTime]));
  for(const [cat,key] of Object.entries(fields))for(let i=0;i<a.blocks.length;i++)for(let sign=0;sign<12;sign++){
    const x=a.blocks[i][key][sign].periodAdvice,y=b.blocks[i][key][sign].periodAdvice;rawCount++;
    const rule=y.semanticTrace.rule_id,label=[date,cat,sign,i].join(" / ");
    if(x.semanticTrace.rule_id){
      assert.equal(rule,x.semanticTrace.rule_id,label);
      assert.deepEqual(sig(x),sig(y),label);previousIntegrated++;
    }else{
      oldSingle++;
      if(rule){assert.ok(addedFallbacks.get(rule)?.includes(cat),label);added++;const k=rule+" / "+cat;rawAdds[k]=(rawAdds[k]??0)+1;}
      else{assert.deepEqual(sig(x),sig(y),label);unchangedSingle++;}
    }
  }
  for(const cat of Object.keys(fields))for(let sign=0;sign<12;sign++)for(const f of presentationFortunes(b,sign,cat)){
    const r=f.periodAdvice.semanticTrace.rule_id;if(!addedFallbacks.get(r)?.includes(cat))continue;
    const k=r+" / "+cat;counts[k]=(counts[k]??0)+1;(dates[k]??={})[date]=((dates[k]??{})[date]??0)+1;
  }
}
assert.equal(rawCount,previousIntegrated+oldSingle);assert.equal(oldSingle,added+unchangedSingle);
console.log(JSON.stringify({days,rawCount,previousIntegrated,oldSingle,added,unchangedSingle,counts,rawAdds,dates},null,2));
console.log("PASS: unchanged astronomical events, windows, raw boundaries and existing advice");
