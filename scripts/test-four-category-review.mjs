import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {createInterpretationIndex} from "../engine/interpretation-data.js";
import {compatibleTime} from "../engine/fortune-candidates.js";
import {loadConfigs} from "../engine/config-loader.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes,selectPresentedFortune,minimumAdviceMinutes} from "../engine/timetable-fortune.js";
import {requiredBoundary,requiredContext,lunarThemeMinimum} from "../engine/period-advice.js";
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const configs=await loadConfigs("./config/");
const index=createInterpretationIndex(configs);
const semanticStats={single:0,common:0,complement:0,adjust:0};
const usedRules=new Set();
let semanticChecks=0,growthChecks=0;
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const fields={overall:"timetable",love:"loveTimetable",money:"moneyTimetable",work:"workTimetable"};
const days=[...Array.from({length:15},(_,i)=>"2026-12-"+(12+i)),"2026-12-31","2027-01-01","2027-07-09","2027-12-15"];
const signature=p=>JSON.stringify([p.periodAdvice.stars,p.periodAdvice.meaning,p.periodAdvice.guidance,
  p.periodAdvice.hint_label,p.periodAdvice.hint,p.periodAdvice.actions.map(a=>[a.id,a.label])]);
const duration=p=>(Date.parse(p.endTime)-Date.parse(p.startTime))/60000;
const selectedBoundary=(p,c)=>p.allInfluences.some(x=>requiredBoundary(x)&&(c==="overall"||p.periodAdvice.influenceIds.includes(x.id)));
const stats=Object.fromEntries(Object.keys(fields).map(c=>[c,{raw:0,shown:0,bridges:0,short:0,shortImportant:0,mixed:0}]));
let checks=0;
for(const day of days){
  const a=new Date(day+"T00:00:00+09:00"),b=new Date(+a+86400000);
  const schedule=await buildJsonSchedule(store,a,b,configs);
  for(const block of schedule.blocks)for(let sign=0;sign<12;sign++){
    const base=block.timetable[sign];
    for(const [category,key] of Object.entries(fields)){
      const f=block[key][sign],advice=f.periodAdvice;
      stats[category].raw++;
      assert.equal(f.startTime,base.startTime);
      assert.equal(f.endTime,base.endTime);
      assert.deepEqual(f.allInfluences,base.allInfluences);
      assert.ok(advice.guidance&&advice.hint&&advice.guidance!==advice.hint&&advice.actions.length);
      const active=new Map(f.allInfluences.map(c=>[c.id,c]));
      assert.ok(advice.influenceIds.every(id=>active.has(id)));
      const plan=block.semanticPlans[category][sign];
      assert.equal(plan.primary_id,advice.anchorId);
      assert.equal(plan.category,category);
      semanticStats[plan.mode]++;semanticChecks++;
      const sourceSet=new Set(plan.sources.map(s=>s.id));
      assert.equal(sourceSet.size,plan.sources.length);
      assert.equal(plan.sources[0].role,"primary");
      assert.deepEqual([...sourceSet,...plan.omitted.map(s=>s.id)].sort(),[...active.keys()].sort());
      assert.ok(f.allInfluences.filter(requiredContext).every(c=>sourceSet.has(c.id)));
      for(const source of plan.sources){
        const c=active.get(source.id),p=index.semanticProfiles.get(c.interpretationId);
        assert.equal(source.interpretationId,p.id);
        assert.deepEqual(source.facet_ids,[p.facets.explanation.id,p.facets.tendency.id,p.facets.application.id]);
        assert.deepEqual(source.anchor_ids,p.anchors.map(a=>a.id));
        if(p.attention.required)assert.ok(plan.required_conditions.some(x=>x.source_id===source.id&&x.facet_or_anchor_id===p.facets.application.id));
        for(const a of p.anchors.filter(a=>a.priority==="condition"))assert.ok(plan.required_conditions.some(x=>x.source_id===source.id&&x.facet_or_anchor_id===a.id));
      }
      for(const action of plan.action_candidates){
        assert.ok(sourceSet.has(action.source_id)&&index.actions.get(action.id).categories.includes(category));
        assert.ok(["legacy_candidate","pending_application_review"].includes(action.status));
        if(f.quiet)assert.ok(action.quiet_allowed||action.quiet_policy==="quiet_internal_possible");
      }
      const integrated=plan.sources.filter(s=>s.role!=="context").map(s=>active.get(s.id));
      if(plan.rule_id){
        const rule=index.semanticIntegration.rules.get(plan.rule_id);usedRules.add(rule.id);
        assert.equal(rule.mode,plan.mode);
        assert.ok(rule.categories.includes(category));
        assert.deepEqual(integrated.map(c=>c.interpretationId).sort(),rule.member_ids.slice().sort());
        assert.ok(integrated.every(c=>!requiredContext(c)&&!c.linkedTo&&(c.type!=="aspect"||c.continuityStrength>=lunarThemeMinimum)));
        assert.ok(integrated.every((c,i)=>integrated.slice(i+1).every(d=>compatibleTime(c,d))));
        if(rule.id==="growth-curiosity"||rule.id==="learning-in-daily-practice")growthChecks++;
      }else assert.equal(integrated.length,1);

      assert.ok(advice.actions.every(x=>x.categories.includes(category)&&x.evidenceIds.every(id=>active.has(id))));
    }
  }
  for(let sign=0;sign<12;sign++)for(const [category,key] of Object.entries(fields)){
    const periods=presentationFortunes(schedule,sign,category),st=stats[category];
    assert.equal(periods[0].startTime,schedule.startTime);
    assert.equal(periods.at(-1).endTime,schedule.endTime);
    assert.deepEqual(periods.flatMap(p=>p.sourceFortunes),schedule.blocks.map(b=>b[key][sign]));
    for(const [i,p] of periods.entries()){
      st.shown++;
      st.bridges+=p.editorialBridges.length;
      if(p.sourceFortunes.some(q=>q.quiet!==p.quiet))st.mixed++;
      if(duration(p)<minimumAdviceMinutes){
        st.short++;
        if(selectedBoundary(p.sourceFortunes[0],category)||periods[i+1]&&selectedBoundary(periods[i+1].sourceFortunes[0],category))st.shortImportant++;
      }
      if(i){
        assert.equal(periods[i-1].endTime,p.startTime);
        if(!selectedBoundary(p.sourceFortunes[0],category))assert.notEqual(signature(periods[i-1]),signature(p),"no redundant display split");
      }
      for(const t of [Date.parse(p.startTime),Date.parse(p.endTime)-1]){
        assert.deepEqual(selectPresentedFortune(schedule,sign,t,category).periodAdvice,p.periodAdvice);checks++;
      }
      // Every raw source remains intact; a short bridge may show another
      // compatible interpretation, but never one without active evidence.
      for(const [j,raw] of p.sourceFortunes.entries()){
        if(j)assert.ok(!selectedBoundary(raw,category),"no selected important boundary hidden");
        const bridge=p.editorialBridges.find(x=>x.startTime<=raw.startTime&&raw.endTime<=x.endTime);
        if(!bridge){assert.equal(signature(raw),signature(p));continue;}
        assert.ok(duration(bridge)<minimumAdviceMinutes);
        assert.ok(!raw.allInfluences.some(requiredBoundary));
        assert.ok(!raw.allInfluences.some(c=>requiredContext(c)&&raw.periodAdvice.influenceIds.includes(c.id)&&!p.periodAdvice.influenceIds.includes(c.id)));
        const active=new Map(raw.allInfluences.map(x=>[x.id,x]));
        for(const id of p.periodAdvice.influenceIds){
          const c=active.get(id);
          assert.ok(c&&(c.type!=="aspect"||c.continuityStrength>=lunarThemeMinimum));
        }
        assert.ok(p.periodAdvice.actions.every(a=>a.evidenceIds.every(id=>active.has(id))));
        assert.ok(p.sourceFortunes.some(q=>q.quiet===raw.quiet&&signature(q)===signature(p)),"neighbouring application valid at the same lifestyle");
      }
    }
    if(day==="2026-12-12"&&sign===0&&category==="work"){
      assert.equal(periods.length,1,"same VOC advice over the whole day needs only one display card");
      assert.ok(periods[0].periodAdvice.stars.includes("月のボイドタイム"));
    }
    if(day==="2026-12-24"&&[1,9].includes(sign)&&category==="money"){
      assert.ok(periods.every(p=>duration(p)>=minimumAdviceMinutes),"one- and eight-minute ordinary intervals resolved");
      for(const e of schedule.events.filter(e=>e.type==="voc_start")){
        assert.ok(periods.some(p=>Date.parse(p.startTime)===Date.parse(e.exactTime)&&p.periodAdvice.stars.includes("月のボイドタイム")),"VOC starts at its actual instant");
      }
      assert.ok(periods.some(p=>p.editorialBridges.length>0));
    }
  }
}
// Synthetic counterexample: a brief interval with genuinely different stars
// must remain rather than extrapolate a neighbouring inactive influence.
const candidate=id=>({id,type:"aspect",title:id,continuityStrength:0.9,evidence:{bodies:["moon","mercury"]}});
const A=candidate("A"),B=candidate("B"),C=candidate("C");
const moment=m=>new Date(Date.parse("2026-12-19T09:00:00+09:00")+m*60000).toISOString();
const fixture=(start,end,primary,active)=>({signIndex:0,startTime:moment(start),endTime:moment(end),quiet:false,allInfluences:active,
  periodAdvice:{anchorId:primary.id,influenceIds:[primary.id],stars:[primary.title],meaning:primary.title,guidance:"過ごし方",hint_label:"ヒント",hint:"確認してみましょう。",
    actions:[{id:"checking",label:"確認作業",categories:["overall"],evidenceIds:[primary.id]}]}});
const synthetic=(middle)=>({blocks:[fixture(0,30,A,[A]),middle,fixture(32,60,C,[C])].map(f=>({timetable:[f]}))});
assert.equal(presentationFortunes(synthetic(fixture(30,32,B,[B])),0).length,3,"distinct active star must retain its own interval");
assert.equal(presentationFortunes(synthetic(fixture(30,32,B,[A,B])),0).length,2,"short interval can use still-active neighbouring advice");
const important={id:"VOC",type:"voc",title:"月のボイドタイム",continuityStrength:1,evidence:{events:[{id:"event"}],bodies:["moon"]}};
assert.equal(presentationFortunes(synthetic(fixture(30,32,important,[A,important])),0).length,3,"important event cannot be absorbed");
assert.ok(Object.values(stats).some(s=>s.bridges>0));
assert.ok(Object.values(stats).some(s=>s.mixed>0));
console.log("PASS: "+days.length+" days × 12 signs × four categories; "+checks+" current/timetable checks.");
console.log(JSON.stringify(stats));

assert.ok(growthChecks>0,"known growth/curiosity case occurs in real schedules");
assert.ok(semanticStats.common&&semanticStats.complement&&semanticStats.adjust);
console.log("PASS semantic plans:",JSON.stringify({semanticChecks,semanticStats,usedRules:usedRules.size,growthChecks}));
