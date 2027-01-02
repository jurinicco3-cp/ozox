import {blockedActionIds,quietActionIds} from "../engine/interpretation-data.js";
import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {renderSemanticAdvice,semanticHintSupportsAction,semanticQuietAllowed} from "../engine/semantic-prose.js";
import {buildTimetableBlock} from "../engine/timetable-fortune.js";
import {compileLoveEntries,buildLoveFortune} from "../engine/love-fortune.js";
import {compileWorkEntries,buildWorkFortune} from "../engine/work-fortune.js";
import {compileMoneyEntries,buildMoneyFortune} from "../engine/money-fortune.js";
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
const days=[...Array.from({length:15},(_,i)=>"2026-12-"+(12+i)),"2026-12-29","2026-12-31","2027-01-01","2027-07-09","2027-12-15"];
const signature=p=>JSON.stringify([p.periodAdvice.stars,p.periodAdvice.meaning,p.periodAdvice.guidance,
  p.periodAdvice.hint_label,p.periodAdvice.hint,p.periodAdvice.caution_hint??null,p.periodAdvice.actions.map(a=>[a.id,a.label])]);
const duration=p=>(Date.parse(p.endTime)-Date.parse(p.startTime))/60000;
const selectedBoundary=(p,c)=>p.allInfluences.some(x=>requiredBoundary(x)&&(c==="overall"||p.periodAdvice.influenceIds.includes(x.id)));
const stats=Object.fromEntries(Object.keys(fields).map(c=>[c,{raw:0,shown:0,bridges:0,short:0,shortImportant:0,mixed:0}]));
let checks=0;
for(const day of days){
  const a=new Date(day+"T00:00:00+09:00"),b=new Date(+a+86400000);
  const schedule=await buildJsonSchedule(store,a,b,configs,{semanticProse:false});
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
        assert.ok(integrated.every(c=>(!requiredContext(c)||c.type==="voc"&&plan.sources[0].id===c.id&&rule.member_ids.includes("voc"))&&!c.linkedTo&&(c.type!=="aspect"||c.continuityStrength>=lunarThemeMinimum)));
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

// Default semantic renderer: exhaustive source/combination tests and actual
// 41-day display validation. The existing CI already runs this script.
{
process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const configs=await loadConfigs("./config/");
// This regression retains the exact previously published compound prose.
// The live compound dictionary is separately validated by test-reviewed-combined.mjs.
configs.semanticProse=JSON.parse(await fs.readFile("docs/semantic-prose-pre-compound-review.json","utf8"));
// This historical regression asserts the exact pre-2027 editorial rules.
// The current reviewed dictionary is exhaustively tested in test-reviewed-release.mjs.
for(const key of ["reviewedOverall","reviewedLove","reviewedMoney","reviewedWork"])delete configs[key];
const index=createInterpretationIndex(configs);
const categories=["overall","love","work","money"],fields={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const words=/起きている時間なら|のもおすすめです。|必ず成功|絶対にうまく/;
const fixed=a=>[a.stars,a.meaning,a.guidance,a.ruleId,a.hint_label,a.caution_hint??null];
const lifestyleSpecific=g=>["reviewed_variant","reviewed_integration_variant"].includes(g.kind);
const canonicalSymbol=Object.fromEntries(configs.planets.planets.map(p=>[p.id,p.display_symbol+"を象徴する"+p.name]));
const originalSymbol={sun:"自分らしさを象徴する太陽",moon:"気持ちを象徴する月",mercury:"考えや会話を象徴する水星",venus:"愛情や喜びを象徴する金星",mars:"行動力を象徴する火星",jupiter:"成長や可能性を象徴する木星",saturn:"責任や努力を象徴する土星",uranus:"変化や自由を象徴する天王星",neptune:"夢や想像力を象徴する海王星",pluto:"大きな変化を象徴する冥王星"};
assert.deepEqual(canonicalSymbol,{...originalSymbol,moon:"感情や内面を象徴する月",mercury:"思考や言葉を象徴する水星"});
assert.equal(Object.values(configs.semanticProse.integrations).filter(r=>r.reviewed_explanation).length,22);

function assertSameSky(a,b,label){
  // Sky, meaning and cautions never depend on lifestyle. Only explicitly
  // reviewed bundles may vary the guidance, along with the hint/actions.
  assert.deepEqual([a.stars,a.meaning,a.ruleId,a.hint_label,a.caution_hint],[b.stars,b.meaning,b.ruleId,b.hint_label,b.caution_hint],label);
  const ag=a.semanticTrace.rendered_tendency,bg=b.semanticTrace.rendered_tendency;
  assert.equal(ag.length,bg.length,label);
  for(let i=0;i<ag.length;i++){
    assert.deepEqual(ag[i].source_ids,bg[i].source_ids,label);
    assert.equal(ag[i].kind,bg[i].kind,label);
    if(lifestyleSpecific(ag[i])){
      assert.notEqual(ag[i].variant,bg[i].variant,label);
      assert.ok(ag[i].purpose&&bg[i].purpose,label);
    }else assert.equal(ag[i].text,bg[i].text,label);
  }
}
const seenActions=new Set();
const semanticStats=Object.fromEntries(categories.map(c=>[c,{raw:0,shown:0,empty:0,short:0,shortImportant:0,context:0,sourceOnly:0,quietFallback:0,integrated:0,maxHint:0,actions:0,multipleActions:0,categoryGuidance:0,mergedExplanations:0}]));
function verify(f,plan,advice,category){
  const actual=new Map(f.allInfluences.map(c=>[c.id,c]));
  assert.ok(advice.semanticTrace&&advice.meaning&&advice.guidance&&advice.hint);
  assert.notEqual(advice.guidance,advice.hint);
  assert.ok(!words.test(advice.meaning+advice.guidance+advice.hint+(advice.caution_hint??"")));
  assert.doesNotMatch(advice.meaning,/気持ちや安心感を象徴する月|気持ちを象徴する月|自分の感情や内面を表す月|考えや会話を象徴する水星|思考や言葉を表す水星/);

  assert.equal(advice.anchorId,plan.primary_id);
  assert.deepEqual([...advice.influenceIds].sort(),plan.sources.map(s=>s.id).sort());
  assert.deepEqual(advice.stars,advice.influenceIds.map(id=>actual.get(id).title));
  assert.ok(f.allInfluences.filter(requiredContext).every(c=>advice.influenceIds.includes(c.id)));
  assert.deepEqual(advice.semanticTrace.required_conditions,plan.required_conditions);
  const explanationGroups=advice.semanticTrace.explanation_groups,tendencies=advice.semanticTrace.rendered_tendency;
  assert.deepEqual(explanationGroups.flatMap(g=>g.source_ids).sort(),advice.influenceIds.slice().sort());
  assert.equal(advice.meaning,[...new Set(explanationGroups.map(g=>g.text))].join(""));
  assert.deepEqual(tendencies.flatMap(g=>g.source_ids).sort(),advice.influenceIds.slice().sort());
  assert.equal(advice.guidance,[...new Set(tendencies.map((g,i)=>i?"また、"+g.text:g.text))].join(""));
  for(const g of explanationGroups){
    const ps=g.source_ids.map(id=>index.semanticProfiles.get(actual.get(id).interpretationId));
    if(g.kind==="reviewed_integration"){
      assert.equal(g.rule_id,plan.rule_id);
      const e=configs.semanticProse.integrations[plan.rule_id].reviewed_explanation;
      assert.deepEqual(ps.map(p=>p.id),e.interpretation_ids);
      assert.equal(g.text,e.text);
      for(const name of new Set(ps.flatMap(p=>p.symbols.map(x=>x.name))))assert.ok(g.text.includes(name));
      for(const b of new Set(ps.flatMap(p=>p.symbols.filter(x=>x.kind==="body").map(x=>x.id))))assert.equal(g.text.split(canonicalSymbol[b]).length,2);
    }else if(g.kind==="shared_aspect"){
      assert.ok(ps.length>1&&ps.every(p=>p.placement.kind==="aspect"&&p.placement.aspect===g.aspect&&p.placement.bodies.includes(g.shared_body)));
      const names=new Set(ps.flatMap(p=>p.symbols.filter(x=>x.kind==="body").map(x=>x.name)));
      for(const name of names)assert.equal(g.text.split(name).length,2,g.text+" shared symbol once");
      assert.match(g.text,/それぞれ/);
    }else if(g.kind==="shared_mixed_aspects"){
      assert.equal(ps.length,2);
      assert.ok(ps.every(p=>p.placement.kind==="aspect"&&p.placement.bodies.includes(g.shared_body)));
      assert.deepEqual(g.aspects,g.source_ids.map((source_id,i)=>({source_id,aspect:ps[i].placement.aspect})));
      const names=new Set(ps.flatMap(p=>p.symbols.filter(x=>x.kind==="body").map(x=>x.name)));
      for(const name of names)assert.equal(g.text.split(name).length,2,g.text+" shared symbols once");
      const words={conjunction:/重な/,sextile:/調和/,trine:/調和/,square:/ぶつかり合/,opposition:/向かい合/};
      for(const p of ps)assert.match(g.text,words[p.placement.aspect]);
    }else{
      assert.equal(ps.length,1);
      const normalized=ps[0].facets.explanation.text.replaceAll("気持ちや安心感を象徴する月",canonicalSymbol.moon).replaceAll(originalSymbol.moon,canonicalSymbol.moon).replaceAll(originalSymbol.mercury,canonicalSymbol.mercury);
      assert.equal(g.text,normalized);
    }
  }
  for(const s of plan.sources){
    const p=index.semanticProfiles.get(s.interpretationId);
    assert.ok(advice.semanticTrace.explanation.some(v=>v.source_id===s.id&&v.facet_ids.includes(p.facets.explanation.id)));
    assert.ok(advice.semanticTrace.tendency.some(v=>v.source_id===s.id&&v.facet_ids.includes(p.facets.tendency.id)));
    assert.ok(advice.semanticTrace.hint.some(v=>v.source_id===s.id&&v.facet_ids.includes(p.facets.application.id)));
    const application=advice.semanticTrace.hint.find(v=>v.source_id===s.id).application;
    if(application.kind==="literal_application"){
      const recipe=configs.semanticProse.single_recipes.find(r=>r.id===application.recipe_id);
      assert.ok(recipe&&recipe.cues.includes(application.quote)&&p.facets.application.text.includes(application.quote));
      assert.ok(recipe.source_actions.some(id=>p.action_candidates.some(a=>a.id===id)));
    }
    if(s.role==="context"||!plan.rule_id){
      const g=tendencies.find(g=>g.source_ids.includes(s.id));
      const reviewed=configs.semanticProse.single_overrides[s.interpretationId]?.applications[category]?.guidance;
      if(g.kind==="reviewed_variant"){
        const variant=f.quiet?"quiet":"day",bundle=configs.semanticProse.single_overrides[s.interpretationId].applications[category][variant];
        assert.equal(g.variant,variant);assert.equal(g.purpose,bundle.purpose);assert.equal(g.text,bundle.guidance);
        assert.ok(advice.hint.includes(bundle.hint));
        if(s.role!=="context"&&!plan.rule_id)assert.deepEqual(advice.actions.map(a=>a.id),bundle.actions);
      }else if(g.kind==="reviewed_category")assert.equal(g.text,reviewed);
      else if(g.kind==="source_with_category_focus"){
        const recipe=configs.semanticProse.single_recipes.find(r=>r.id===g.recipe_id);
        assert.ok(recipe.cues.includes(g.quote)&&p.facets.application.text.includes(g.quote));
        assert.ok(recipe.source_actions.some(id=>p.action_candidates.some(a=>a.id===id)));
        assert.equal(g.text,p.facets.tendency.text+recipe.applications[category].focus);
      }else assert.equal(g.text,p.facets.tendency.text);
    }
  }
  if(plan.rule_id){
    const rule=configs.semanticProse.integrations[plan.rule_id],variant=f.quiet?"quiet":"day",bundle=rule.applications[category][variant];
    assert.equal(tendencies[0].text,bundle.guidance??rule.applications[category].guidance??rule.guidance);
    assert.ok(advice.hint.startsWith(bundle.hint));
    assert.deepEqual(advice.actions.map(a=>a.id),bundle.actions);
    assert.equal(!!advice.caution_hint,!!bundle.caution,"reviewed presentation policy");
    if(bundle.guidance!==undefined){assert.equal(tendencies[0].kind,"reviewed_integration_variant");assert.equal(tendencies[0].variant,variant);assert.equal(tendencies[0].purpose,bundle.purpose);assert.ok(advice.hint.includes(bundle.hint));assert.deepEqual(advice.actions.map(a=>a.id),bundle.actions);}
  }
  if(advice.caution_hint){
    assert.equal(advice.hint_label,"星の力を活かすヒント");
    assert.ok(plan.required_conditions.length&&advice.hint!==advice.caution_hint);
    assert.equal(advice.semanticTrace.caution.text,advice.caution_hint);
    assert.deepEqual(advice.semanticTrace.caution.condition_ids,plan.required_conditions);
    assert.deepEqual(advice.semanticTrace.caution.source_ids,[...new Set(plan.required_conditions.map(c=>c.source_id))]);
    const primary=plan.sources[0],v=f.quiet?"quiet":"day";
    const review=configs.semanticProse.context_overrides?.find(r=>r.id===advice.semanticTrace.context_review_id);
    const expected=review?review.applications[category][v].caution:plan.rule_id?configs.semanticProse.integrations[plan.rule_id].applications[category][v].caution:
      configs.semanticProse.single_overrides[primary.interpretationId].applications[category][v].caution;
    if(review){
      const bundle=review.applications[category][v];
      assert.equal(plan.rule_id,null);
      assert.deepEqual(plan.sources.map(s=>s.interpretationId).sort(),[review.base_id,review.event_id].sort());
      assert.equal(advice.hint,bundle.hint);assert.equal(advice.caution_hint,bundle.caution);
      assert.deepEqual(advice.actions.map(a=>a.id),bundle.actions);
    }
    assert.ok(expected&&advice.caution_hint.startsWith(expected));
  }else if(plan.required_conditions.length)assert.equal(advice.hint_label,"星と上手に付き合うヒント");
  assert.ok(advice.actions.length<=4);
  for(const a of advice.actions){
    seenActions.add(a.id);
    assert.ok(a.categories.includes(category)&&!blockedActionIds.has(a.id)&&a.evidenceIds.length);
    assert.ok(a.evidenceIds.every(id=>advice.influenceIds.includes(id)));
    assert.deepEqual(a.sourceEvidence.map(e=>e.source_id),a.evidenceIds);
    for(const e of a.sourceEvidence){
      const p=index.semanticProfiles.get(actual.get(e.source_id).interpretationId);
      assert.ok(e.facet_ids.includes(p.facets.application.id));
      assert.ok(e.facet_ids.every(id=>p.facets.application.id===id||p.anchors.some(a=>a.id===id)));
    }
    assert.ok(semanticHintSupportsAction(advice.hint,a.id),a.id+" "+advice.hint);
    if(f.quiet)assert.ok(semanticQuietAllowed(a.id,category,quietActionIds),a.id+" night");
  }
}
const cand=id=>{
  const p=index.semanticProfiles.get(id);
  return {id:id+"@test",interpretationId:id,type:p.placement.kind,title:id,
    evidence:{bodies:p.placement.bodies??[p.placement.body??"moon"],interval:{startTime:"2026-12-20T00:00:00Z",endTime:"2026-12-20T04:00:00Z"}},
    strength:0.9,continuityStrength:0.9,background:["residence","retrograde"].includes(p.placement.kind),linkedTo:null,theme_ids:p.legacy_tags.themes,direction_ids:p.legacy_tags.directions};
};
const fortune=(ids,quiet)=>({allInfluences:ids.map(cand),quiet,periodAdvice:{anchorId:ids[0]+"@test",influenceIds:ids.map(id=>id+"@test")}});
function synthesized(ids,category,quiet){
  const f=fortune(ids,quiet),p=buildSemanticPlan(f,category,index),a=renderSemanticAdvice(f,p,index);
  verify(f,p,a,category);return a;
}
// All 480 source interpretations in all four categories and both lifestyles.
let singles=0,syntheticEmpty=0;
for(const id of index.semanticProfiles.keys())for(const category of categories){
  const day=synthesized([id],category,false),night=synthesized([id],category,true);
  assertSameSky(day,night,id+" "+category+" same sky");
  singles+=2;syntheticEmpty+=Number(!day.actions.length)+Number(!night.actions.length);
}
// Every reviewed combination, not just the combinations that occur in a
// limited sample of dates. Unrelated reviewed pairs must remain separate.
let combinations=0;
for(const r of index.semanticIntegration.rules.values())for(const category of r.categories){
  const day=synthesized(r.member_ids,category,false),night=synthesized(r.member_ids,category,true);
  assertSameSky(day,night,r.id+" "+category);
  assert.equal(day.ruleId,r.mode==="separate"?"semantic:single":"semantic:"+r.id);
  combinations+=2;
}
// Time-slot forecasts use the same time frame for both source tendencies.
// Preserve the astronomical background explanation and spell out the
// user's explicitly approved work-category text.
const approvedBackgroundRules=["thoughts-into-practical-steps","focused-small-improvements","review-before-concluding","new-ideas-and-realistic-evidence","lasting-enjoyment-within-limits"];
let timeWordingChecks=0;
for(const id of approvedBackgroundRules){
  const r=index.semanticIntegration.rules.get(id);
  for(const category of r.categories)for(const quiet of [false,true]){
    const a=synthesized(r.member_ids,category,quiet);
    assert.match(a.guidance,/時間です。この時間は/);
    assert.doesNotMatch(a.guidance,/時期/);
    if(id==="review-before-concluding"&&category==="work")assert.equal(a.guidance,"これまでの連絡や情報の扱い方を見直したい時間です。この時間は意見を早く伝えたい気持ちと、相手の意見を聞く必要との間で迷うかもしれません。");
    timeWordingChecks++;
  }
}
assert.equal(timeWordingChecks,20);
// Mercury retrograde: interpretation stays intact, but reviewing something
// is a means to a constructive action, not a reason to stop daily activities.
for(const category of categories){
  const a=synthesized(["retrograde:mercury"],category,false),b=synthesized(["retrograde:mercury"],category,true);
  assertSameSky(a,b,category+" mercury retrograde");
  assert.ok(a.caution_hint&&a.caution_hint===b.caution_hint);
  assert.equal(a.hint_label,"星の力を活かすヒント");
  assert.match(a.guidance,/時間です/);
  assert.doesNotMatch(a.guidance,/時期/);
  assert.doesNotMatch(a.hint+a.caution_hint,/延期|控え|中止|自重/);
}
assert.deepEqual(synthesized(["retrograde:mercury"],"love",false).actions.map(a=>a.id),["reflection","conversation","line"]);
assert.deepEqual(synthesized(["retrograde:mercury"],"love",true).actions.map(a=>a.id),["reflection","self_expression"]);
assert.deepEqual(synthesized(["retrograde:mercury"],"work",false).actions.map(a=>a.id),["materials","proposal","meeting"]);
assert.deepEqual(synthesized(["retrograde:mercury"],"work",true).actions.map(a=>a.id),["materials"]);
const reviewedCommunication=["moon_mercury:square","retrograde:mercury"];
assert.ok(synthesized(reviewedCommunication,"love",false).actions.some(a=>a.id==="conversation"));
assert.ok(!synthesized(reviewedCommunication,"love",true).actions.some(a=>a.id==="conversation"));
assert.ok(synthesized(reviewedCommunication,"work",false).actions.some(a=>a.id==="meeting"));
assert.ok(!synthesized(reviewedCommunication,"work",true).actions.some(a=>a.id==="meeting"));
// Moon residence is reviewed as a temporary emotional tendency, not a
// personality label for the user's natal Sun sign. All 48 applications have
// independent positive suggestions, explicit sourced cautions and quiet fit.
let moonResidenceChecks=0;
for(const p of index.semanticProfiles.values()){
  if(p.placement.kind!=="residence"||p.placement.body!=="moon")continue;
  assert.ok(p.anchors.some(a=>a.priority==="primary"));
  assert.ok(p.anchors.some(a=>a.priority==="condition"));
  const entry=configs.semanticProse.single_overrides[p.id];
  assert.equal(entry.caution_policy,"split");
  assert.equal(Object.keys(entry.applications).length,4);
  for(const c of categories){
    const a=synthesized([p.id],c,false),b=synthesized([p.id],c,true);
    assertSameSky(a,b,p.id+" "+c);
    assert.match(a.guidance,/時間です/);
    assert.doesNotMatch(a.guidance,/時期/);
    assert.ok(a.caution_hint&&a.hint!==a.caution_hint&&a.actions.length&&b.actions.length);
    moonResidenceChecks+=2;
  }
}
assert.equal(moonResidenceChecks,96);
// VOC kept as context must not lose the original caution or helpful guidance.
const vocContext=synthesized(["sun_jupiter:trine","voc"],"overall",false);
assert.match(vocContext.hint,/セルフケア/);
assert.match(vocContext.hint,/契約は条件をよく確認/);
assert.equal(vocContext.hint_label,"星と上手に付き合うヒント");
// All non-VOC adjustments were explicitly reviewed. A combined hint
// remains appropriate when the original sources do not have a distinct caution.
const otherAdjustments=[...index.semanticIntegration.rules.values()].filter(r=>r.mode==="adjust"&&!r.member_ids.includes("voc"));
let splitAdjustmentApplications=0,combinedAdjustmentApplications=0;
assert.equal(otherAdjustments.length,28);
for(const r of otherAdjustments){
  const cfg=configs.semanticProse.integrations[r.id];
  for(const c of r.categories){
    const a=synthesized(r.member_ids,c,false),b=synthesized(r.member_ids,c,true);
    const reversed=synthesized(r.member_ids.slice().reverse(),c,true);
    assertSameSky(a,b,r.id+" "+c+" day/night");
    const backgroundFallback=r.fallback_categories.includes(c)&&r.member_ids.some(id=>/^(residence|retrograde):/.test(id));
    if(backgroundFallback){
      // The reviewed long-term background may support an aspect, never
      // the reverse. A state primary keeps its own original interpretation.
      assert.equal(reversed.ruleId,"semantic:single");
    }else{
      assert.deepEqual(fixed(b),fixed(reversed),r.id+" "+c+" reverse anchor display");
      assert.deepEqual(b.actions.map(x=>x.id),reversed.actions.map(x=>x.id));
      assert.equal(b.hint,reversed.hint);
    }
    if(cfg.caution_policy==="split"){
      splitAdjustmentApplications++;
      assert.ok(a.caution_hint&&a.caution_hint===b.caution_hint);
      assert.equal(a.hint_label,"星の力を活かすヒント");
    }else{
      combinedAdjustmentApplications++;
      assert.equal(r.id,"life-method-change");
      assert.equal(cfg.caution_policy,"combined");
      assert.ok(!a.caution_hint);
      assert.equal(a.hint_label,"星と上手に付き合うヒント");
    }
  }
}
assert.equal(splitAdjustmentApplications,81);
assert.equal(combinedAdjustmentApplications,3);
// Confirmed Scorpio Moon + Pluto square: strong features remain visible;
 // positive suggestions and independent caution both survive day/night.
const scorpioPlutoIds=["moon_pluto:square","residence:moon:scorpio"];
for(const c of categories){
  const a=synthesized(scorpioPlutoIds,c,false),b=synthesized(scorpioPlutoIds,c,true);
  assertSameSky(a,b,c+" Scorpio Moon + Pluto");
  assert.equal(a.ruleId,"semantic:scorpio-moon-pluto-depth");
  assert.equal(a.meaning,"感情や内面を象徴する月が、物事の本質を深く知ろうとする蠍座に滞在し、大きな変化を象徴する冥王星とぶつかり合う配置です。");
  assert.equal(a.meaning.split("月").length,2);
  assert.equal(a.semanticTrace.explanation_groups.length,1);
  assert.equal(a.semanticTrace.explanation_groups[0].kind,"reviewed_integration");
  assert.equal(a.semanticTrace.explanation_groups[0].source_ids.length,2);

  assert.equal(a.stars.length,2);
  assert.match(a.guidance,/時間です/);
  assert.ok(a.caution_hint&&a.hint!==a.caution_hint&&a.actions.length&&b.actions.length);
  assert.doesNotMatch(a.hint+a.caution_hint,/延期|中止|自重/);
}
const scorpioLoveDay=synthesized(scorpioPlutoIds,"love",false),scorpioLoveNight=synthesized(scorpioPlutoIds,"love",true);
assert.match(scorpioLoveDay.guidance,/疑いや嫉妬/);
assert.deepEqual(scorpioLoveDay.actions.map(a=>a.id),["conversation","affection"]);
assert.deepEqual(scorpioLoveNight.actions.map(a=>a.id),["self_expression"]);
assert.match(synthesized(scorpioPlutoIds,"overall",false).guidance,/執着が強まり/);
// Approved Gemini Moon + Pluto trine: the only required condition is
// Gemini's shifting attention, not a manufactured dark side of the trine.
const geminiPlutoIds=["moon_pluto:trine","residence:moon:gemini"];
for(const c of categories){
  const a=synthesized(geminiPlutoIds,c,false),b=synthesized(geminiPlutoIds,c,true);
  assertSameSky(a,b,c+" Gemini Moon + Pluto");
  assert.equal(a.ruleId,"semantic:gemini-moon-pluto-curiosity");
  assert.match(a.guidance,/時間です/);
  assert.ok(a.caution_hint&&a.hint!==a.caution_hint&&a.actions.length&&b.actions.length);
  assert.equal(a.semanticTrace.required_conditions.length,1);
  assert.equal(a.semanticTrace.required_conditions[0].facet_or_anchor_id,"residence:moon:gemini#emotional-excess");
  assert.doesNotMatch(a.guidance+a.hint+a.caution_hint,/執着|嫉妬|疑い|延期|中止|自重/);
}
assert.deepEqual(synthesized(geminiPlutoIds,"love",false).actions.map(a=>a.id),["conversation","discussion"]);
assert.deepEqual(synthesized(geminiPlutoIds,"love",true).actions.map(a=>a.id),["self_expression"]);
assert.match(synthesized(geminiPlutoIds,"overall",false).guidance,/好奇心が高まり.*深い気づき/);
// Explicitly approved wording: respect one's own intentions as well as
// others, without hiding the tension of social harmony and responsibility.
const libraSaturnIds=["moon_saturn:opposition","residence:moon:libra"];
for(const c of categories){
  const a=synthesized(libraSaturnIds,c,false),b=synthesized(libraSaturnIds,c,true);
  assertSameSky(a,b,c+" Libra Moon + Saturn");
  assert.equal(a.ruleId,"semantic:libra-moon-saturn-responsibility");
  assert.match(a.guidance,/時間です/);
  assert.ok(a.caution_hint&&a.hint!==a.caution_hint&&a.actions.length&&b.actions.length);
  assert.equal(a.semanticTrace.required_conditions.length,3);
  assert.doesNotMatch(a.hint+a.caution_hint,/延期|中止|自重/);
}
assert.equal(synthesized(libraSaturnIds,"overall",false).caution_hint,"周りの期待だけを基準にせず、自分の意思も尊重しましょう。");
assert.deepEqual(synthesized(libraSaturnIds,"love",false).actions.map(a=>a.id),["discussion"]);
assert.deepEqual(synthesized(libraSaturnIds,"love",true).actions.map(a=>a.id),["self_expression"]);
assert.deepEqual(synthesized(libraSaturnIds,"work",false).actions.map(a=>a.id),["coordination","checking","planning"]);
assert.deepEqual(synthesized(libraSaturnIds,"work",true).actions.map(a=>a.id),["checking","planning"]);
// Exact approved plain-language Aquarius Moon + Pluto conjunction wording.
const aquariusPlutoIds=["moon_pluto:conjunction","residence:moon:aquarius"];
for(const c of categories){
  const a=synthesized(aquariusPlutoIds,c,false),b=synthesized(aquariusPlutoIds,c,true);
  assertSameSky(a,b,c+" Aquarius Moon + Pluto");
  assert.equal(a.ruleId,"semantic:aquarius-moon-pluto-change");
  assert.match(a.guidance,/時間です/);
  assert.ok(a.caution_hint&&a.hint!==a.caution_hint&&a.actions.length&&b.actions.length);
  assert.equal(a.semanticTrace.required_conditions.length,1);
  assert.equal(a.semanticTrace.required_conditions[0].facet_or_anchor_id,"residence:moon:aquarius#emotional-excess");
  assert.doesNotMatch(a.hint+a.caution_hint,/これまでの方法の良さ|相手が望む関わり方も尊重|継続する費用/);
}
assert.equal(synthesized(aquariusPlutoIds,"overall",false).caution_hint,"自分の考えを大切にしながら、異なる意見にも耳を傾けましょう。");
assert.equal(synthesized(aquariusPlutoIds,"love",false).caution_hint,"自分の自由を大切にするのと同じように、相手の望みも尊重しましょう。");
assert.equal(synthesized(aquariusPlutoIds,"money",false).caution_hint,"新しさだけで判断せず、実際に使いやすいか、毎月いくらかかるかも確かめましょう。");
assert.deepEqual(synthesized(aquariusPlutoIds,"overall",false).actions.map(a=>a.id),["reflection","challenge"]);
assert.deepEqual(synthesized(aquariusPlutoIds,"overall",true).actions.map(a=>a.id),["reflection","ideation"]);
assert.deepEqual(synthesized(aquariusPlutoIds,"love",false).actions.map(a=>a.id),["reflection","discussion"]);
assert.deepEqual(synthesized(aquariusPlutoIds,"love",true).actions.map(a=>a.id),["reflection","self_expression"]);
// Approved Virgo Moon + Mars conjunction, with only the residence condition.
const virgoMarsIds=["moon_mars:conjunction","residence:moon:virgo"];
const virgoMarsExpected={
  "overall": {
    "guidance": "身の回りの乱れや不便に気づき、すぐに改善したくなる時間です。小さなことまで気になり、すべてを完璧に整えたくなるかもしれません。",
    "day": "気になっていた場所の片づけや、後回しにしていた家事を進めてみましょう。",
    "dayActions": [
      "tidying",
      "housework"
    ],
    "caution": "今必要なことから取り組み、できたことにも目を向けましょう。",
    "quiet": "短時間でできる身の回りの片づけから進めてみましょう。",
    "quietActions": [
      "tidying"
    ]
  },
  "love": {
    "guidance": "相手の小さな変化に気づき、自分から力になりたい気持ちが高まる時間です。一方で、相手の言動で気になるところがあると、すぐに指摘したくなるかもしれません。",
    "day": "相手が喜ぶことを考えたり、困っていることがあれば話を聞いて手伝いを申し出たりしてみましょう。",
    "dayActions": [
      "conversation"
    ],
    "caution": "アドバイスをする前に、相手がそれを求めているか確かめましょう。",
    "quiet": "相手が喜びそうなことや、次に会ったときに手伝えそうなことを書き留めておきましょう。",
    "quietActions": [
      "self_expression"
    ]
  },
  "money": {
    "guidance": "細かな出費にも目が向き、見つけた無駄をすぐに減らしたくなる時間です。節約に熱が入り、必要な出費まで減らそうとすることもありそうです。",
    "day": "家計簿や支払い明細を見直し、使っていないサービスや無駄な支出がないか確認してみましょう。",
    "dayActions": [
      "household_ledger",
      "checking"
    ],
    "caution": "節約することだけを目標にせず、生活に必要なものや楽しみも大切にしましょう。",
    "quiet": "家計簿や支払い明細を見直し、使っていないサービスや無駄な支出がないか確認してみましょう。",
    "quietActions": [
      "household_ledger",
      "checking"
    ]
  },
  "work": {
    "guidance": "仕事のミスや改善点に気づき、すぐに修正したくなる時間です。細かな部分まで完璧に仕上げようとして、ほかの仕事に手が回らなくなることもありそうです。",
    "day": "手間がかかっている作業の手順を見直したり、後回しにしていた修正作業を進めたりしてみましょう。",
    "dayActions": [
      "process_improvement",
      "task"
    ],
    "caution": "作業の目的と期限を確認し、どこまで仕上げれば十分かを決めましょう。",
    "quiet": "手間がかかっている作業の手順を見直し、次に修正したい箇所を確認してみましょう。",
    "quietActions": [
      "process_improvement",
      "checking"
    ]
  }
};
for(const c of categories){
  const a=synthesized(virgoMarsIds,c,false),b=synthesized(virgoMarsIds,c,true),expected=virgoMarsExpected[c];
  assertSameSky(a,b,c+" Virgo Moon + Mars");
  assert.equal(a.ruleId,"semantic:virgo-moon-mars-improvement");
  assert.equal(a.guidance,expected.guidance);
  assert.equal(a.hint,expected.day);
  assert.equal(b.hint,expected.quiet);
  assert.equal(a.caution_hint,expected.caution);
  assert.equal(a.semanticTrace.required_conditions.length,1);
  assert.equal(a.semanticTrace.required_conditions[0].facet_or_anchor_id,"residence:moon:virgo#emotional-excess");
  assert.deepEqual(a.actions.map(x=>x.id),expected.dayActions);
  assert.deepEqual(b.actions.map(x=>x.id),expected.quietActions);
}
// Approved Sagittarius Moon + Pluto sextile; preserve the exact reviewed prose.
const sagPlutoIds=["moon_pluto:sextile","residence:moon:sagittarius"];
const sagPlutoExpected={
  "overall": {
    "guidance": "視野が広がり、これまで悩んでいたことを違う角度から考えられそうな時間です。新しいことへの興味が高まり、予定を詰め込みすぎることもありそうです。",
    "day": "行ったことのない場所へ出かけたり、普段は選ばない本を読んだりして、新しい考え方に触れてみましょう。",
    "dayActions": [
      "outing",
      "reading"
    ],
    "caution": "やってみたいことが増えたら、使える時間や体力に合わせて予定を立てましょう。",
    "quiet": "普段は選ばない本を読んだり、新しい趣味について調べたりして、新しい考え方に触れてみましょう。",
    "quietActions": [
      "reading",
      "research"
    ]
  },
  "love": {
    "guidance": "自分の気持ちを素直に伝えたり、相手との関係を前向きに変えたりしやすい時間です。新しい経験を一緒に楽しみたい気持ちが高まり、相手の都合を見落とすこともありそうです。",
    "day": "いつもとは違うデートを楽しんだり、これから一緒にやってみたいことを話題にして会話を楽しんだりしましょう。",
    "dayActions": [
      "date",
      "conversation"
    ],
    "caution": "自分が楽しみたいことだけでなく、相手の希望や都合も尊重しましょう。",
    "quiet": "これから一緒にやってみたいことや、相手に伝えたい気持ちを文章にしてみましょう。",
    "quietActions": [
      "self_expression"
    ]
  },
  "money": {
    "guidance": "旅行や学び、新しい経験にお金を使いたい気持ちが高まり、これまでのお金の使い方を見直すきっかけが得られそうです。一方で、楽しみが先に立ち、必要な費用を少なく見積もってしまうかもしれません。",
    "day": "家計簿などで普段の支出を振り返り、自分が本当に楽しみたいことや学びたいことに使える予算を考えてみましょう。",
    "dayActions": [
      "household_ledger",
      "budget"
    ],
    "caution": "楽しみな計画ほど、実際にかかる費用を確認して予算を立てましょう。",
    "quiet": "家計簿などで普段の支出を振り返り、自分が本当に楽しみたいことや学びたいことに使える予算を考えてみましょう。",
    "quietActions": [
      "household_ledger",
      "budget"
    ]
  },
  "work": {
    "guidance": "新しい知識や考え方を取り入れることで、行き詰まっていた仕事にも解決の糸口が見つかりそうな時間です。可能性に期待が膨らみ、実行に必要な条件を見落とすこともありそうです。",
    "day": "これまで試したことのない方法を調べたり、新しい知識を作業の改善に活かしたりしてみましょう。",
    "dayActions": [
      "research",
      "process_improvement"
    ],
    "caution": "思いついたアイデアは、必要な時間や人手を確認し、実行できる計画にしていきましょう。",
    "quiet": "これまで試したことのない方法を調べたり、新しい知識を作業の改善に活かしたりしてみましょう。",
    "quietActions": [
      "research",
      "process_improvement"
    ]
  }
};
for(const c of categories){
  const a=synthesized(sagPlutoIds,c,false),b=synthesized(sagPlutoIds,c,true),expected=sagPlutoExpected[c];
  assertSameSky(a,b,c+" Sagittarius Moon + Pluto");
  assert.equal(a.ruleId,"semantic:sagittarius-moon-pluto-perspective");
  assert.equal(a.meaning,"感情や内面を象徴する月が、自由や新しい経験を大切にする射手座に滞在し、大きな変化を象徴する冥王星と調和する配置です。");
  assert.equal(a.guidance,expected.guidance);
  assert.equal(a.hint,expected.day);
  assert.equal(b.hint,expected.quiet);
  assert.equal(a.caution_hint,expected.caution);
  assert.equal(a.semanticTrace.required_conditions.length,1);
  assert.equal(a.semanticTrace.required_conditions[0].facet_or_anchor_id,"residence:moon:sagittarius#emotional-excess");
  assert.deepEqual(a.actions.map(x=>x.id),expected.dayActions);
  assert.deepEqual(b.actions.map(x=>x.id),expected.quietActions);
}
// Approved Sagittarius Moon + Uranus opposition; preserve the exact reviewed work prose.
const sagUranusIds=["moon_uranus:opposition","residence:moon:sagittarius"];
const sagUranusExpected={
  "overall": {
    "guidance": "新しいことに挑戦したい気持ちと、慣れた環境で安心して過ごしたい気持ちの間で揺れやすい時間です。急に予定を変えたくなることもありそうです。",
    "day": "いつもの予定に新しい楽しみを一つ取り入れてみましょう。行ったことのない場所へ出かけたり、新しい趣味を試したりしてみましょう。",
    "dayActions": [
      "outing",
      "hobby"
    ],
    "caution": "予定を変えるときは、時間や体力に無理がないか確かめましょう。",
    "quiet": "いつもの予定に新しい楽しみを一つ取り入れてみましょう。新しい趣味を試したり、行ってみたい場所を調べたりしてみましょう。",
    "quietActions": [
      "hobby",
      "research"
    ]
  },
  "love": {
    "guidance": "親しい人とのつながりに安心感を求める一方で、一人で自由に過ごしたくなるなど、気持ちが変わりやすい時間です。",
    "day": "一緒に体験してみたいことや、一人で楽しみたいことを話し合い、どちらの時間も楽しめる予定を考えてみましょう。",
    "dayActions": [
      "discussion",
      "planning"
    ],
    "caution": "自分の気持ちが変わったときは、相手にもその気持ちを伝えましょう。約束を変更する場合は、相手の都合も尊重しましょう。",
    "quiet": "一緒に体験してみたいことや、一人で楽しみたいことを書き留め、どちらの時間も楽しめる予定を考えてみましょう。",
    "quietActions": [
      "self_expression",
      "planning"
    ]
  },
  "money": {
    "guidance": "旅行や趣味などにお金を自由に使いたい気持ちと、いつもの予算内に収めたい気持ちの間で迷いやすい時間です。思いつきで予算を変えたくなることもありそうです。",
    "day": "家計簿で毎月の支出を見直し、新しい楽しみや学びに使える予算を考えてみましょう。",
    "dayActions": [
      "household_ledger",
      "budget"
    ],
    "caution": "楽しみたい気持ちを大切にしながら、生活に必要な費用も確保しましょう。",
    "quiet": "家計簿で毎月の支出を見直し、新しい楽しみや学びに使える予算を考えてみましょう。",
    "quietActions": [
      "household_ledger",
      "budget"
    ]
  },
  "work": {
    "guidance": "慣れた方法で仕事を進めたい気持ちと、新しい方法を自由に試したい気持ちの間で揺れやすい時間です。面白そうな方法を見つけると、必要な準備をせずに試したくなるかもしれません。",
    "day": "不便を感じている作業を一つ選び、新しい方法を調べて、小さな改善から試してみましょう。",
    "dayActions": [
      "research",
      "process_improvement"
    ],
    "caution": "仕事の目的や期限を確認し、必要な準備や周囲への影響も考えましょう。",
    "quiet": "不便を感じている作業を一つ選び、新しい方法を調べて、小さな改善から試してみましょう。",
    "quietActions": [
      "research",
      "process_improvement"
    ]
  }
};
for(const c of categories){
  const a=synthesized(sagUranusIds,c,false),b=synthesized(sagUranusIds,c,true),expected=sagUranusExpected[c];
  assertSameSky(a,b,c+" Sagittarius Moon + Uranus");
  assert.equal(a.ruleId,"semantic:sagittarius-moon-uranus-freedom");
  assert.equal(a.meaning,"感情や内面を象徴する月が、自由や新しい経験を大切にする射手座に滞在し、変化や自由を象徴する天王星と向かい合う配置です。");
  assert.equal(a.guidance,expected.guidance);
  assert.equal(a.hint,expected.day);
  assert.equal(b.hint,expected.quiet);
  assert.equal(a.caution_hint,expected.caution);
  assert.deepEqual(new Set(a.semanticTrace.required_conditions.map(x=>x.facet_or_anchor_id)),new Set(["moon_uranus:opposition#application","residence:moon:sagittarius#emotional-excess"]));
  assert.deepEqual(a.actions.map(x=>x.id),expected.dayActions);
  assert.deepEqual(b.actions.map(x=>x.id),expected.quietActions);
}
// Approved Scorpio Moon + Jupiter square across all four categories.
const scorpioJupiterIds=["moon_jupiter:square", "residence:moon:scorpio"];
const scorpioJupiterExpected={
  "overall": {
    "guidance": "興味のあることを深く追求したい気持ちが強まる時間です。夢中になるほど、もっと知りたい、もっと楽しみたいという気持ちが膨らみそうです。",
    "day": "以前から興味のあったことを調べたり、本を読んだり、好きな趣味を深く楽しんだりしてみましょう。",
    "dayActions": [
      "research",
      "reading",
      "hobby"
    ],
    "caution": "夢中になるあまり、ほかの予定を忘れないように、使える時間も確認しておきましょう。",
    "quiet": "以前から興味のあったことを調べたり、本を読んだり、好きな趣味を深く楽しんだりしてみましょう。",
    "quietActions": [
      "research",
      "reading",
      "hobby"
    ]
  },
  "love": {
    "guidance": "相手のことをもっと深く知り、親密な関係を築きたい気持ちが強まる時間です。その分、相手に求めるものや期待も大きくなりやすいでしょう。",
    "day": "相手の好きなことや大切にしていることに関心を持ち、お互いを深く知る会話を楽しんでみましょう。",
    "dayActions": [
      "conversation"
    ],
    "caution": "自分の気持ちを大切にしながら、相手の気持ちやペースも尊重しましょう。",
    "quiet": "相手の好きなことや大切にしていることを振り返り、次に話してみたいことを書き留めてみましょう。",
    "quietActions": [
      "reflection",
      "self_expression"
    ]
  },
  "money": {
    "guidance": "好きなことやこだわりのあるものに、お金を使いたい気持ちが強まる時間です。夢中になるほど、予定していた金額を超えてしまうかもしれません。",
    "day": "趣味や学びなど、自分が本当に価値を感じるものに使う予算を考え、価格や内容を比べてみましょう。",
    "dayActions": [
      "budget",
      "price_comparison"
    ],
    "caution": "購入費用だけでなく、今後かかる費用も確認し、無理なく楽しめる予算を決めましょう。",
    "quiet": "趣味や学びなど、自分が本当に価値を感じるものに使う予算を考え、価格や内容を比べてみましょう。",
    "quietActions": [
      "budget",
      "price_comparison"
    ]
  },
  "work": {
    "guidance": "仕事で気になる課題を深く掘り下げ、理解を深めたい気持ちが強まる時間です。調べるほど関心が広がり、当初の目的から外れてしまうこともありそうです。",
    "day": "仕事で解決したい課題を一つ選び、その原因や仕組みを詳しく調べてみましょう。",
    "dayActions": [
      "research"
    ],
    "caution": "調べる目的と使える時間を明確にし、得られた知識を実際の仕事に活かしましょう。",
    "quiet": "仕事で解決したい課題を一つ選び、その原因や仕組みを詳しく調べてみましょう。",
    "quietActions": [
      "research"
    ]
  }
};
for(const c of categories){
  const a=synthesized(scorpioJupiterIds,c,false),b=synthesized(scorpioJupiterIds,c,true),expected=scorpioJupiterExpected[c];
  assertSameSky(a,b,c+" Scorpio Moon + Jupiter");
  assert.equal(a.ruleId,"semantic:scorpio-moon-jupiter-expansion");
  assert.equal(a.meaning,"感情や内面を象徴する月が、物事の本質を深く知ろうとする蠍座に滞在し、成長や可能性を象徴する木星とぶつかり合う配置です。");
  assert.equal(a.guidance,expected.guidance);
  assert.equal(a.hint,expected.day);
  assert.equal(b.hint,expected.quiet);
  assert.equal(a.caution_hint,expected.caution);
  assert.deepEqual(new Set(a.semanticTrace.required_conditions.map(x=>x.facet_or_anchor_id)),new Set(["moon_jupiter:square#application","residence:moon:scorpio#emotional-excess"]));
  assert.deepEqual(a.actions.map(x=>x.id),expected.dayActions);
  assert.deepEqual(b.actions.map(x=>x.id),expected.quietActions);
}
// Approved Leo Moon + Mercury opposition across all four categories.
const leoMercuryIds=["moon_mercury:opposition", "residence:moon:leo"];
const leoMercuryExpected={
  "overall": {
    "guidance": "自分の好きなことや気持ちを自由に表現したくなる時間です。一方で、周りからどう思われるかが気になり、素直に自分を表現できないこともありそうです。",
    "day": "好きなことを文章にしたり、創作や趣味を通じて自分らしさを表現したりしてみましょう。",
    "dayActions": [
      "self_expression",
      "creation",
      "hobby"
    ],
    "caution": "周りからの評価だけでなく、自分が楽しめたか、満足できたかも大切にしましょう。",
    "quiet": "好きなことを文章にしたり、創作や趣味を通じて自分らしさを表現したりしてみましょう。",
    "quietActions": [
      "self_expression",
      "creation",
      "hobby"
    ]
  },
  "love": {
    "guidance": "自分の気持ちを伝えたい、相手にも自分のことを理解してほしいという思いが強まる時間です。頭では相手の事情を理解していても、期待した反応が返ってこないと寂しさや不満を感じるかもしれません。",
    "day": "自分の好きなことや嬉しかったことを素直に言葉にして、相手との会話を楽しんでみましょう。",
    "dayActions": [
      "conversation",
      "self_expression"
    ],
    "caution": "思い通りの反応が返ってこなくても、相手の気持ちを決めつけず、気になることは穏やかに聞いてみましょう。",
    "quiet": "自分の好きなことや嬉しかったことを書き留め、次の会話で伝えたい気持ちを整理してみましょう。",
    "quietActions": [
      "self_expression",
      "reflection"
    ]
  },
  "money": {
    "guidance": "趣味やファッションなど、自分らしさを表現できるものに魅力を感じやすい時間です。予算や必要性を頭では理解していても、欲しいという気持ちが勝ってしまうかもしれません。",
    "day": "自分が楽しむための予算を決め、その中で価格や内容を比べながら、満足できるものを選んでみましょう。",
    "dayActions": [
      "budget",
      "price_comparison"
    ],
    "caution": "欲しいと感じたものがあれば、実際に使う場面や今月の支出も確認してみましょう。",
    "quiet": "自分が楽しむための予算を決め、その中で価格や内容を比べながら、満足できるものを選んでみましょう。",
    "quietActions": [
      "budget",
      "price_comparison"
    ]
  },
  "work": {
    "guidance": "自分ならではの考えやアイデアを仕事に活かしたくなる時間です。伝えたい気持ちが先に立って、説明がうまくまとまらなかったり、周りの評価が気になったりすることもありそうです。",
    "day": "提案したいアイデアを資料にまとめ、自分ならではの視点や工夫を伝えてみましょう。",
    "dayActions": [
      "materials",
      "proposal"
    ],
    "caution": "自分の意見と客観的な事実を分けて整理し、相手にも理解しやすい伝え方を考えましょう。",
    "quiet": "提案したいアイデアを資料にまとめ、自分ならではの視点や工夫が伝わるよう準備してみましょう。",
    "quietActions": [
      "materials",
      "preparation"
    ]
  }
};
for(const c of categories){
  const a=synthesized(leoMercuryIds,c,false),b=synthesized(leoMercuryIds,c,true),expected=leoMercuryExpected[c];
  assertSameSky(a,b,c+" Leo Moon + Mercury");
  assert.equal(a.ruleId,"semantic:leo-moon-mercury-expression");
  assert.equal(a.meaning,"感情や内面を象徴する月が、自分らしい表現を大切にする獅子座に滞在し、思考や言葉を象徴する水星と向かい合う配置です。");
  assert.equal(a.guidance,expected.guidance);
  assert.equal(a.hint,expected.day);
  assert.equal(b.hint,expected.quiet);
  assert.equal(a.caution_hint,expected.caution);
  assert.deepEqual(new Set(a.semanticTrace.required_conditions.map(x=>x.facet_or_anchor_id)),new Set(["moon_mercury:opposition#application","residence:moon:leo#emotional-excess"]));
  assert.deepEqual(a.actions.map(x=>x.id),expected.dayActions);
  assert.deepEqual(b.actions.map(x=>x.id),expected.quietActions);
}
// Approved Cancer Moon + Saturn square across all four categories.
const cancerSaturnIds=["moon_saturn:square", "residence:moon:cancer"];
const cancerSaturnExpected={
  "overall": {
    "guidance": "安心して過ごせる環境を整えたい気持ちが強まる時間です。家のことや身近な人のことが気にかかり、やらなければいけないことを一人で抱え込みやすくなりそうです。",
    "day": "家事や片づけなど、気になっていたことを一つずつ進めて、落ち着ける空間をつくってみましょう。",
    "dayActions": [
      "housework",
      "tidying"
    ],
    "caution": "すべてを自分でやろうとせず、必要なときは周りに頼ったり、休憩を取ったりしましょう。",
    "quiet": "短時間でできる身の回りの片づけから進めて、落ち着ける空間をつくってみましょう。",
    "quietActions": [
      "tidying"
    ]
  },
  "love": {
    "guidance": "親しい人との心のつながりを求める一方で、素直に甘えたり頼ったりすることをためらいやすい時間です。相手に負担をかけたくないという思いから、寂しさや不安を抱え込んでしまうかもしれません。",
    "day": "信頼できる相手に、自分の気持ちを素直に言葉にしてみましょう。困っていることがあれば、小さなことから相談してみましょう。",
    "dayActions": [
      "self_expression",
      "consultation"
    ],
    "caution": "相手に迷惑をかけているのではないかと、一人で決めつけず、相手の気持ちも聞いてみましょう。",
    "quiet": "信頼できる相手に伝えたい気持ちを書き留め、次に相談したいことを整理してみましょう。",
    "quietActions": [
      "self_expression",
      "reflection"
    ]
  },
  "money": {
    "guidance": "日々の生活費や将来への備えに意識が向きやすい時間です。生活を守りたい気持ちが強まるあまり、お金のことを必要以上に心配してしまうかもしれません。",
    "day": "家計簿で毎月の支出を確認し、生活費や貯蓄に回す金額を考え、無理のない予算を立ててみましょう。",
    "dayActions": [
      "household_ledger",
      "budget"
    ],
    "caution": "不安から必要な支出まで減らそうとせず、実際の収支を確認して判断しましょう。",
    "quiet": "家計簿で毎月の支出を確認し、生活費や貯蓄に回す金額を考え、無理のない予算を立ててみましょう。",
    "quietActions": [
      "household_ledger",
      "budget"
    ]
  },
  "work": {
    "guidance": "周りの人が安心して仕事を進められるよう、自分の役割をしっかり果たしたい気持ちが強まる時間です。責任感が強くなり、ほかの人の仕事まで抱え込んでしまうかもしれません。",
    "day": "周囲と仕事の進め方を話し合い、お互いに協力しながら、必要な作業を一つずつ進めてみましょう。",
    "dayActions": [
      "discussion"
    ],
    "caution": "自分が担当する仕事や使える時間を確認し、負担が大きいときは周囲に相談しましょう。",
    "quiet": "必要な作業を一つずつ確認し、周囲と協力して進めたいことを整理して、次の仕事の準備をしてみましょう。",
    "quietActions": [
      "checking",
      "preparation"
    ]
  }
};
for(const c of categories){
  const a=synthesized(cancerSaturnIds,c,false),b=synthesized(cancerSaturnIds,c,true),expected=cancerSaturnExpected[c];
  assertSameSky(a,b,c+" Cancer Moon + Saturn");
  assert.equal(a.ruleId,"semantic:cancer-moon-saturn-care");
  assert.equal(a.meaning,"感情や内面を象徴する月が、安心できる居場所や身近な人とのつながりを大切にする蟹座に滞在し、責任や努力を象徴する土星とぶつかり合う配置です。");
  assert.equal(a.guidance,expected.guidance);
  assert.equal(a.hint,expected.day);
  assert.equal(b.hint,expected.quiet);
  assert.equal(a.caution_hint,expected.caution);
  assert.deepEqual(new Set(a.semanticTrace.required_conditions.map(x=>x.facet_or_anchor_id)),new Set(["moon_saturn:square#application","moon_saturn:square#rest","residence:moon:cancer#application","residence:moon:cancer#emotional-excess"]));
  assert.deepEqual(a.actions.map(x=>x.id),expected.dayActions);
  assert.deepEqual(b.actions.map(x=>x.id),expected.quietActions);
}
const vocPairs=[...index.semanticIntegration.rules.values()].filter(r=>r.member_ids.includes("voc"));
assert.equal(vocPairs.length,39);
for(const c of categories){
  const a=synthesized(["voc"],c,false),b=synthesized(["voc"],c,true);
  assert.ok(a.caution_hint&&a.caution_hint===b.caution_hint);
  assert.equal(a.hint_label,"星の力を活かすヒント");
  assert.match(a.caution_hint,/確認|確かめ/);
  assert.ok(a.actions.length);
}
for(const rule of vocPairs)for(const c of rule.categories){
  const a=synthesized(rule.member_ids,c,false),b=synthesized(rule.member_ids,c,true);
  assert.ok(a.caution_hint&&a.caution_hint===b.caution_hint);
  assert.equal(a.hint_label,"星の力を活かすヒント");
  assert.match(a.caution_hint,/確認|確かめ/);
  assert.ok(a.stars.includes("voc"));
  const f=fortune(rule.member_ids,false);f.allInfluences[1].continuityStrength=0.39;
  assert.equal(buildSemanticPlan(f,c,index).rule_id,null);
  f.allInfluences[1].continuityStrength=0.9;f.allInfluences[1].evidence.interval={startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T05:00:00Z"};
  assert.equal(buildSemanticPlan(f,c,index).rule_id,null);
}
const shared=synthesized(["moon_jupiter:trine","sun_jupiter:trine"],"overall",false);
assert.equal(shared.semanticTrace.explanation_groups.length,1);
assert.equal(shared.semanticTrace.explanation_groups[0].shared_body,"jupiter");
assert.match(shared.meaning,/感情や内面を象徴する月/);
assert.equal(shared.meaning.split("木星").length,2);
const moonSpeech=categories.map(c=>synthesized(["moon_mercury:trine"],c,false));
assert.equal(new Set(moonSpeech.map(a=>a.meaning)).size,1);
assert.equal(new Set(moonSpeech.map(a=>a.guidance)).size,4);
assert.match(moonSpeech[0].guidance,/感じていることを素直に言葉に/);
assert.deepEqual(moonSpeech[2].actions.map(a=>a.id),["coordination","meeting","report","materials"]);
assert.deepEqual(moonSpeech[3].actions.map(a=>a.id),["household_ledger","budget","consultation"]);
// Reviewed choices must fit the original placement, application and lifestyle.
const expandedActions = (ids,category,quiet,expected) => {
  const advice=synthesized(ids,category,quiet);
  assert.deepEqual(advice.actions.map(a=>a.id),expected,ids.join("+")+" "+category+" "+quiet);
  return advice;
};
expandedActions(["moon_uranus:sextile"],"overall",false,["reading","hobby","walk"]);
expandedActions(["moon_uranus:sextile"],"overall",true,["reading","hobby"]);
expandedActions(["moon_neptune:sextile"],"love",false,["conversation","line","affection"]);
expandedActions(["moon_neptune:sextile"],"love",true,["reflection","self_expression"]);
expandedActions(["moon_neptune:sextile"],"money",false,["budget","hobby","leisure"]);
expandedActions(["moon_neptune:sextile"],"money",true,["reflection","research","budget"]);
expandedActions(["moon_saturn:conjunction"],"money",false,["household_ledger","cashflow_review","fixed_cost_review"]);
expandedActions(["voc"],"love",true,["planning","self_expression","personal_time"]);
// Keep the original tendency, but make the category application genuinely useful.
for(const quiet of [false,true]){
  const saturnMoney=expandedActions(["sun_saturn:square"],"money",quiet,["payment_review","household_ledger","budget"]);
  assert.match(saturnMoney.guidance,/心に余裕がなくなる/);
  assert.match(saturnMoney.hint,/必要な支払いは普段通り対応/);
  assert.match(saturnMoney.hint,/一つずつ/);
  expandedActions(["sun_saturn:square"],"work",quiet,["planning","administration","checking","break"]);
  expandedActions(["sun_saturn:square"],"love",quiet,["planning","personal_time"]);
}
expandedActions(["sun_mars:trine"],"love",false,["line","approach","planning"]);
expandedActions(["sun_mars:trine"],"love",true,["planning","self_expression"]);
expandedActions(["sun_mercury:conjunction"],"love",false,["conversation","line","self_expression"]);
expandedActions(["sun_mercury:conjunction"],"love",true,["self_expression"]);
// Final review: a source-backed concrete application where the original
// wording did not expose a category-appropriate action.
for(const quiet of [false,true]){
  expandedActions(["venus_saturn:square"],"overall",quiet,["hobby","planning"]);
  expandedActions(["sun_uranus:square"],"overall",quiet,["planning","ideation"]);
  expandedActions(["ingress:venus:sagittarius"],"work",quiet,["research","study"]);
  expandedActions(["station:mercury:retrograde"],"overall",quiet,["reflection","checking"]);
  const moonVenus=expandedActions(["moon_venus:square"],"love",quiet,quiet?["personal_time","planning"]:["discussion","personal_time","planning"]);
  assert.match(moonVenus.guidance,/相手に合わせたい気持ち/);
}
expandedActions(["venus_pluto:sextile"],"overall",false,["tidying","decluttering"]);
expandedActions(["venus_pluto:sextile"],"overall",true,["tidying"]);
expandedActions(["venus_pluto:sextile"],"love",false,["reflection","discussion","planning"]);
expandedActions(["venus_pluto:sextile"],"love",true,["reflection","planning"]);
const changeOptions=expandedActions(["moon_uranus:conjunction","uranus_pluto:trine"],"overall",false,["tidying","redecorating"]);
assert.equal(changeOptions.ruleId,"semantic:change-and-system");
for(const category of categories){
  const combo=synthesized(["moon_mars:square","moon_saturn:sextile"],category,false);
  const swapped=synthesized(["moon_saturn:sextile","moon_mars:square"],category,true);
  assert.deepEqual(fixed(combo),fixed(swapped));
  assert.equal(combo.hint,swapped.hint);
  assert.equal(combo.ruleId,"semantic:reactivity-and-routine");
  assert.match(combo.meaning,/火星とぶつかり合う一方、責任や努力を象徴する土星とは調和/);
  assert.equal(combo.meaning.split("月").length,2);
  assert.match(combo.guidance,/急いでしまうかもしれません/);
  assert.match(combo.guidance,/落ち着きやす/);
  assert.ok(combo.actions.length>=2);
}
const growth=synthesized(["sun_jupiter:trine","residence:mercury:sagittarius"],"overall",false);
assert.match(growth.guidance,/身につけてきたことに手応え/);assert.match(growth.guidance,/新しい知識や経験/);
assert.doesNotMatch(growth.guidance,/集中|見直し/);
const expression=synthesized(["mercury_jupiter:trine","sun_mercury:conjunction"],"work",false);
assert.match(expression.guidance,/情報をつなげ/);assert.match(expression.guidance,/意見を言葉に/);
assert.ok(expression.actions.some(a=>a.id==="interview_preparation"));
const change=synthesized(["sun_uranus:square","residence:mars:aquarius"],"work",false);
assert.match(change.guidance,/窮屈/);assert.match(change.guidance,/新しい方法/);assert.match(change.caution_hint,/安全/);assert.match(change.hint,/改善/);
const separate=synthesized(["moon_mercury:square","uranus_neptune:sextile"],"overall",false);
assert.equal(separate.influenceIds.length,1);assert.match(separate.hint,/読み返/);
const inter=synthesized(["sun_mercury:conjunction"],"work",false);
assert.ok(inter.actions.some(a=>a.id==="interview")&&inter.actions.some(a=>a.id==="interview_preparation"));
const interNight=synthesized(["sun_mercury:conjunction"],"work",true);
assert.deepEqual(interNight.actions.map(a=>a.id),["interview_preparation"]);
const first=synthesized(["mercury_venus:sextile"],"love",false),firstNight=synthesized(["mercury_venus:sextile"],"love",true);
assert.ok(first.actions.some(a=>a.id==="first_meeting"));assert.ok(!firstNight.actions.some(a=>a.id==="first_meeting"));
// User-reported Moon/Venus trine: choosing the quiet bundle also chooses
// its guidance, so the reader is not told to both meet people and be alone.
const mvDay=synthesized(["moon_venus:trine"],"love",false),mvNight=synthesized(["moon_venus:trine"],"love",true);
assertSameSky(mvDay,mvNight,"Moon/Venus lifestyle bundle");
assert.notEqual(mvDay.guidance,mvNight.guidance);
assert.match(mvNight.guidance,/つながりに心が和み/);
assert.deepEqual(mvNight.actions.map(a=>a.id),["reflection","planning"]);
assert.deepEqual(mvDay.actions.map(a=>a.id),["date","meal","conversation"]);
assert.doesNotMatch(mvNight.hint,/一人で/);
// Review manifest covers every configuration with a different day/quiet
// hint or action list. Fixed snapshot counts document this review stage;
// extending the dictionary requires extending the review record as well.
const applicationsForReview=[];
for(const [kind,table] of [["統合",configs.semanticProse.integrations],["個別",configs.semanticProse.single_overrides],["応用",Object.fromEntries(configs.semanticProse.single_recipes.map(r=>[r.id,r]))]]){
  for(const [id,entry] of Object.entries(table))for(const [category,a] of Object.entries(entry.applications)){
    if(a.day.hint!==a.quiet.hint||JSON.stringify(a.day.actions)!==JSON.stringify(a.quiet.actions))applicationsForReview.push({kind,id,category,reviewedVariants:a.day.guidance!==undefined});
  }
}
const japaneseCategory={overall:"総合",love:"恋愛対人",work:"仕事",money:"金運"};
const reviewText=await fs.readFile("docs/advice-coherence-day-night-review.md","utf8");
const reviewedKeys=new Set([...reviewText.matchAll(/^\|\d+\|(統合|個別|応用)\|([^|]+)\|(総合|恋愛対人|仕事|金運)\|/gm)].map(m=>m.slice(1,4).join("|")));
assert.deepEqual(new Set(applicationsForReview.map(r=>[r.kind,r.id,japaneseCategory[r.category]].join("|"))),reviewedKeys);
assert.equal(applicationsForReview.length,216);
assert.equal(applicationsForReview.filter(r=>r.reviewedVariants).length,34);
for(const id of ["interview_preparation","job_listing_search","resume_writing","social_media_posting","first_meeting"])assert.ok(seenActions.has(id),id+" new action represented");
// Conjunction, sextile, trine and the two tension aspects no longer reuse
// a pair-wide category tendency: all use the source placement wording.
const pairIds=new Set([...index.aspects.keys()].map(id=>id.split(":")[0]));
for(const pair of pairIds)for(const category of categories){
  const ids=[...index.aspects.keys()].filter(id=>id.startsWith(pair+":"));
  const original=ids.map(id=>index.semanticProfiles.get(id).facets.tendency.text);
  const visible=ids.map(id=>synthesized([id],category,false).guidance);
  if(category==="overall")assert.deepEqual(visible,original);
  assert.equal(new Set(visible).size,new Set(original).size,"distinct aspects retain distinct tendencies");
}
function invalid(change){
  const c=structuredClone(configs);change(c.semanticProse);
  assert.throws(()=>createInterpretationIndex(c),/意味文章設定/);
}
invalid(d=>delete d.integrations["growth-curiosity"]);
invalid(d=>d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation={interpretation_ids:["moon_pluto:square"],text:"月が冥王星とぶつかり合う配置です。"});
invalid(d=>d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation.text="月と冥王星がぶつかり合う配置です。");
invalid(d=>d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation.interpretation_ids.reverse());
invalid(d=>d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation.text="");
invalid(d=>d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation.text=d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation.text.replace("感情や内面を象徴する月","気持ちや安心感を象徴する月"));
invalid(d=>d.integrations["scorpio-moon-pluto-depth"].reviewed_explanation.text+="感情や内面を象徴する月です。");


invalid(d=>delete d.integrations["initiative-responsibility-pressure"].caution_policy);
invalid(d=>d.integrations["initiative-responsibility-pressure"].caution_policy="unknown");
invalid(d=>delete d.integrations["initiative-responsibility-pressure"].applications.overall.quiet.caution);
invalid(d=>d.integrations["initiative-responsibility-pressure"].applications.overall.quiet.caution+="別の注意");
invalid(d=>d.integrations["life-method-change"].applications.money.day.caution="不要な注意");
invalid(d=>d.integrations["growth-curiosity"].caution_policy="split");
invalid(d=>d.single_overrides["venus_pluto:opposition"].applications.love.primary_only=false);
invalid(d=>delete d.single_overrides["retrograde:mercury"].applications.overall.quiet.caution);
invalid(d=>d.single_overrides["retrograde:mercury"].applications.overall.quiet.caution+="別の注意");
invalid(d=>delete d.single_overrides["retrograde:mercury"].applications.money);
invalid(d=>d.single_overrides["retrograde:mercury"].caution_policy="unknown");
invalid(d=>d.single_overrides["sun_mercury:conjunction"].caution_policy="split");
invalid(d=>delete d.single_overrides.voc.applications.overall.quiet.caution);
invalid(d=>d.single_overrides.voc.applications.overall.quiet.caution+="別の注意");
invalid(d=>delete d.integrations["voc-express-thoughts"].applications.work.quiet.caution);
invalid(d=>d.integrations["voc-express-thoughts"].applications.work.day.caution="");
invalid(d=>d.integrations["voc-express-thoughts"].applications.work.quiet.caution+="別の注意");
invalid(d=>d.integrations["growth-curiosity"].applications.overall.day.caution="不要な注意");
invalid(d=>d.milestone_notes[0].basis.voc.hint+="未確認の変更");
invalid(d=>d.milestone_notes[0].event_id="voc_end");
invalid(d=>delete d.integrations["growth-curiosity"].applications.work.guidance);
invalid(d=>d.single_overrides["sun_mercury:conjunction"].basis.hint+="改変");
invalid(d=>d.integrations["growth-curiosity"].applications.overall.day.actions=["contract"]);
invalid(d=>d.single_overrides["sun_mercury:conjunction"].applications.work.quiet.actions=["interview"]);
invalid(d=>d.integrations["growth-curiosity"].applications.overall.day.actions=["reading","social_media_posting"]);
invalid(d=>delete d.single_overrides["moon_venus:trine"].applications.love.quiet.guidance);
invalid(d=>delete d.single_overrides["moon_venus:trine"].applications.love.day.purpose);
invalid(d=>d.single_overrides["moon_venus:trine"].applications.love.quiet.guidance=d.single_overrides["moon_venus:trine"].applications.love.quiet.hint);
// Actual occurrences of all 28 reviewed non-VOC applications, sampled
// from the 2026–2027 ephemeris (not just synthetic simultaneous placements).
const adjustmentDates=["2027-10-22","2026-02-15","2026-12-24","2026-06-06","2026-09-20","2027-10-19","2027-04-15","2027-09-15"];
const seenAdjustmentApplications=new Set(),seenFallbackApplications=new Set();
const newFallbackDates=["2026-12-30","2027-02-19","2027-01-04","2027-01-31","2027-02-28","2026-12-28","2027-01-25","2027-02-21","2027-01-02","2026-12-29","2026-12-31","2027-01-09","2027-01-15","2027-01-20","2027-02-07","2026-12-27","2027-01-07","2027-01-27","2027-02-11","2027-02-13"];
const continuousVocDates=Array.from({length:69},(_,i)=>new Date(Date.parse("2026-12-22T00:00+09:00")+i*86400000+9*3600000).toISOString().slice(0,10));
const wave3Dates=["2027-03-16", "2027-03-24", "2027-03-26", "2027-05-11", "2027-05-14", "2027-06-03", "2027-06-05", "2027-06-08", "2027-06-29", "2027-07-01", "2027-09-21", "2027-09-23", "2027-09-29", "2027-10-01", "2027-10-11", "2027-11-07", "2027-11-08"];
const wave4Dates=["2027-04-14", "2027-04-16", "2027-04-20", "2027-05-09", "2027-05-22", "2027-07-05", "2027-07-26", "2027-07-29", "2027-08-24", "2027-09-02", "2027-09-09", "2027-11-23"];
const dates=[...new Set([...wave4Dates,...wave3Dates,...continuousVocDates,"2027-02-10",...adjustmentDates,...newFallbackDates,...Array.from({length:15},(_,i)=>"2026-12-"+(12+i)),"2026-12-29","2026-12-31","2027-01-01","2027-07-09","2027-12-15",...["2026","2027"].flatMap(y=>Array.from({length:12},(_,i)=>y+"-"+String(i+1).padStart(2,"0")+"-15"))])];
let currentChecks=0,lifestyleChecks=0,milestoneChecks=0,historicMilestoneChecks=0;
const noteBaselineConfig=structuredClone(configs);
for(const r of noteBaselineConfig.semanticIntegration.rules.filter(r=>r.voc_review_wave>0))delete noteBaselineConfig.semanticProse.integrations[r.id];
noteBaselineConfig.semanticIntegration.rules=noteBaselineConfig.semanticIntegration.rules.filter(r=>!(r.voc_review_wave>0));
const love=compileLoveEntries(configs,index),work=compileWorkEntries(configs,index),money=compileMoneyEntries(configs,index);
const reviewExamples={};
for(const day of dates){
  const a=new Date(day+"T00:00:00+09:00"),b=new Date(+a+86400000),schedule=await buildJsonSchedule(store,a,b,configs);
  const noteBaseline=day==="2026-12-22"?await buildJsonSchedule(store,a,b,noteBaselineConfig):null;
  // Compare old and new astronomical/raw boundaries, not editorial cards.
  if(["2026-12-19","2027-01-01","2027-12-15"].includes(day)){
    const old=await buildJsonSchedule(store,a,b,configs,{semanticProse:false});
    assert.deepEqual(schedule.events,old.events);assert.deepEqual(schedule.windows,old.windows);
    assert.deepEqual(schedule.blocks.map(x=>[x.startTime,x.endTime]),old.blocks.map(x=>[x.startTime,x.endTime]));
  }
  for(const block of schedule.blocks){
    // Alternate the lifestyle without moving the astronomical instant,
    // then exercise the same primary-selection path that production uses.
    const alt=buildTimetableBlock(block,configs,index,!block.timetable[0].quiet);
    for(let sign=0;sign<12;sign++)for(const c of categories){
      const f=block[fields[c]][sign],plan=block.semanticPlans[c][sign],ad=f.periodAdvice,st=semanticStats[c];
      verify(f,plan,ad,c);st.raw++;
      if(plan.rule_id)st.integrated++;
      if(plan.sources.some(s=>s.role==="context"))st.context++;
      const kind=ad.semanticTrace.hint[0].application.kind;
      if(kind==="source_only")st.sourceOnly++;
      if(kind==="quiet_planning_fallback")st.quietFallback++;
      if(!ad.actions.length)st.empty++;
      if(day==="2026-12-29")assert.ok(ad.actions.length,"reviewed sample date must have at least one supported action");
      st.actions+=ad.actions.length;if(ad.actions.length>1)st.multipleActions++;
      if(ad.semanticTrace.rendered_tendency[0].kind!=="source")st.categoryGuidance++;
      if(ad.semanticTrace.explanation_groups.some(g=>g.kind==="shared_aspect"))st.mergedExplanations++;
      st.maxHint=Math.max(st.maxHint,ad.hint.length);
      const alternate=c==="overall"?alt[sign]:c==="love"?buildLoveFortune(alt[sign],block,index,love):c==="work"?buildWorkFortune(alt[sign],block,index,work):buildMoneyFortune(alt[sign],block,index,money);
      const alternatePlan=buildSemanticPlan(alternate,c,index);
      const alternateAdvice=renderSemanticAdvice(alternate,alternatePlan,index);
      verify(alternate,alternatePlan,alternateAdvice,c);
      assertSameSky(ad,alternateAdvice,day+" "+c+" "+sign+" same sky");
      lifestyleChecks++;
      if(plan.rule_id&&!reviewExamples[plan.rule_id+":"+c])reviewExamples[plan.rule_id+":"+c]={day,sign,stars:ad.stars,guidance:ad.guidance,hint:ad.hint,actions:ad.actions.map(a=>a.label)};
    }
  }
  for(let sign=0;sign<12;sign++)for(const c of categories){
    const periods=presentationFortunes(schedule,sign,c),st=semanticStats[c];
    assert.equal(periods[0].startTime,schedule.startTime);assert.equal(periods.at(-1).endTime,schedule.endTime);
    assert.deepEqual(periods.flatMap(p=>p.sourceFortunes),schedule.blocks.map(b=>b[fields[c]][sign]));
    if(day==="2026-12-29"&&sign===3){
      if(c==="love"){
        const t=periods.find(p=>p.periodAdvice.stars.includes("太陽と水星のコンジャンクション"));
        assert.ok(t);
        assert.deepEqual(t.periodAdvice.actions.map(a=>a.id),["conversation","line","self_expression"]);
      }
      if(c==="money"||c==="work"){
        const t=periods.find(p=>p.periodAdvice.stars.includes("太陽と土星のスクエア"));
        assert.ok(t);
        assert.deepEqual(t.periodAdvice.actions.map(a=>a.id),c==="money"?["payment_review","household_ledger","budget"]:["planning","administration","checking","break"]);
      }
      if(c==="work"){
        const rest=periods.find(p=>p.periodAdvice.stars.includes("月と金星のセクスタイル"));
        assert.ok(rest&&duration(rest)>10&&duration(rest)<15);
        assert.deepEqual(rest.periodAdvice.actions.map(a=>a.id),["break"]);
      }
    }
    if(noteBaseline){
      const prior=presentationFortunes(noteBaseline,sign,c).filter(p=>p.periodAdvice.milestones?.length);
      assert.equal(prior.length,1,"historical reviewed solar ingress retained");
      assert.equal(prior[0].periodAdvice.milestones[0].title,"太陽の山羊座入り");
      historicMilestoneChecks++;
      const event=schedule.events.find(e=>e.type==="ingress"&&e.body==="sun");
      const current=selectPresentedFortune(schedule,sign,Date.parse(event.exactTime),c);
      assert.ok(current.periodAdvice.stars.includes("太陽の山羊座入り")||current.periodAdvice.milestones?.some(n=>n.title==="太陽の山羊座入り"));
    }
    if(day==="2026-12-22"&&sign===0){
      const evening=periods.at(-1),rawEvening=evening.sourceFortunes;
      assert.equal(evening.startTime.slice(0,19),c==="work"?"2026-12-22T07:30:27":"2026-12-22T08:30:00");
      assert.equal(evening.endTime,schedule.endTime);
      assert.equal(evening.periodAdvice.ruleId,"semantic:reactivity-and-routine");
      assert.deepEqual(evening.periodAdvice.stars,["月と火星のスクエア","月と土星のセクスタイル"]);
      for(const f of rawEvening){
        const active=f.allInfluences.filter(x=>["moon_mars:square","moon_saturn:sextile"].includes(x.interpretationId));
        assert.equal(active.length,2);assert.ok(active.every(x=>x.continuityStrength>=lunarThemeMinimum));
        assert.ok(active.every(x=>Date.parse(x.evidence.interval.startTime)<=Date.parse(f.startTime)&&Date.parse(x.evidence.interval.endTime)>=Date.parse(f.endTime)));
        assert.equal(f.periodAdvice.semanticTrace.required_conditions.find(x=>x.facet_or_anchor_id==="moon_mars:square#application")?.source_id,active.find(x=>x.interpretationId==="moon_mars:square").id);
      }
      // The new surrounding advice is genuinely different; the
      // reviewed old note remains valid only in its historical baseline.
      const currentEvent=periods.find(p=>p.periodAdvice.stars.includes("太陽の山羊座入り"));
      assert.ok(currentEvent?.shortPeriod&&currentEvent.importantEvents.some(e=>e.title==="太陽の山羊座入り"));
      const withNote=presentationFortunes(noteBaseline,sign,c).filter(p=>p.periodAdvice.milestones?.length);
      assert.equal(withNote.length,1,c+" reviewed solar ingress retained");
      const period=withNote[0],note=period.periodAdvice.milestones[0];
      assert.equal(period.startTime,"2026-12-21T17:26:16.160Z");
      assert.equal(period.endTime,"2026-12-21T22:27:06.044Z");
      assert.deepEqual(period.periodAdvice.stars,["月のボイドタイム"]);
      assert.equal(note.exactTime,schedule.events.find(e=>e.type==="ingress"&&e.body==="sun").exactTime);
      assert.equal(note.title,"太陽の山羊座入り");
      assert.ok(period.sourceFortunes.some(f=>f.periodAdvice.stars.includes(note.title)));
      assert.deepEqual(selectPresentedFortune(noteBaseline,sign,Date.parse(note.exactTime),c).periodAdvice,period.periodAdvice);
      // A meaningful new application or mismatched source must keep the
      // original interval rather than silently being discarded.
      const changed=structuredClone(noteBaseline);
      const target=changed.blocks.find(b=>b[fields[c]][sign].periodAdvice.milestoneCandidate)[fields[c]][sign].periodAdvice;
      target.milestoneCandidate.base.hint+="別の過ごし方";
      assert.ok(presentationFortunes(changed,sign,c).some(p=>p.periodAdvice.stars.includes(note.title)));
      const changedCaution=structuredClone(noteBaseline);
      changedCaution.blocks.find(b=>b[fields[c]][sign].periodAdvice.milestoneCandidate)[fields[c]][sign].periodAdvice.milestoneCandidate.base.caution_hint+="別の注意";
      assert.ok(presentationFortunes(changedCaution,sign,c).some(p=>p.periodAdvice.stars.includes(note.title)));
    }
    for(const [i,p] of periods.entries()){
      const shownRule=p.periodAdvice.semanticTrace.rule_id;
      if(index.semanticIntegration.rules.get(shownRule)?.fallback_categories.includes(c))seenFallbackApplications.add(shownRule+"|"+c);
      const policy=configs.semanticProse.integrations[shownRule]?.caution_policy;
      if(policy){
        assert.equal(!!p.periodAdvice.caution_hint,policy==="split",day+" "+shownRule+" "+c);
        seenAdjustmentApplications.add(shownRule+"|"+c);
      }
      st.shown++;
      if(i)assert.equal(periods[i-1].endTime,p.startTime);
      if(Date.parse(p.endTime)-Date.parse(p.startTime)<minimumAdviceMinutes*60000){
        st.short++;if(p.sourceFortunes.some(f=>f.allInfluences.some(requiredBoundary)))st.shortImportant++;
      }
      for(const t of [Date.parse(p.startTime),Date.parse(p.endTime)-1]){
        assert.deepEqual(selectPresentedFortune(schedule,sign,t,c).periodAdvice,p.periodAdvice);currentChecks++;
      }
      for(const f of p.sourceFortunes){
        const note=p.periodAdvice.milestones?.find(m=>m.source_id===f.periodAdvice.milestoneCandidate?.source_id);
        if(note){
          const original=f.periodAdvice.milestoneCandidate;
          assert.deepEqual(f.periodAdvice.influenceIds.slice().sort(),[note.source_id,...p.periodAdvice.influenceIds].sort());
          assert.equal(note.meaning,original.meaning);assert.equal(note.guidance,original.guidance);
          assert.equal(note.original_hint,original.original_hint);
          assert.equal(note.exactTime,original.exactTime);
          assert.ok(Date.parse(note.exactTime)>=Date.parse(f.startTime)&&Date.parse(note.exactTime)<Date.parse(f.endTime));
          const candidate=f.allInfluences.find(x=>x.id===note.source_id);
          assert.ok(requiredBoundary(candidate));assert.equal(note.exactTime,candidate.evidence.event.exactTime);
          assert.equal(p.periodAdvice.hint,original.base.hint);
          assert.equal(p.periodAdvice.caution_hint??null,original.base.caution_hint??null);
          assert.equal(p.periodAdvice.guidance,original.base.guidance);
          assert.deepEqual(p.periodAdvice.actions.map(x=>x.id),original.base.actions);
          assert.deepEqual(p.periodAdvice.semanticTrace.required_conditions,f.periodAdvice.semanticTrace.required_conditions);
          milestoneChecks++;
        }else{
          assert.deepEqual(fixed(p.periodAdvice),fixed(f.periodAdvice),"no displayed semantic changes hidden");
          assert.equal(p.periodAdvice.hint,f.periodAdvice.hint);
        }
        for(const candidate of f.allInfluences.filter(requiredBoundary)){
          assert.ok(p.periodAdvice.influenceIds.includes(candidate.id)||p.periodAdvice.milestones?.some(n=>n.source_id===candidate.id),"important boundary remains visible");
        }
      }
    }
  }
}
assert.deepEqual(seenAdjustmentApplications,new Set(otherAdjustments.flatMap(r=>r.categories.map(c=>r.id+"|"+c))),"all reviewed adjustment applications appear in real displayed schedules");
console.log("PASS: all "+seenAdjustmentApplications.size+" non-VOC adjustment applications appear in actual dates");
const fallbackApplications=new Set([...index.semanticIntegration.rules.values()].flatMap(r=>r.fallback_categories.map(c=>r.id+"|"+c)));
assert.equal(fallbackApplications.size,156);
assert.deepEqual(seenFallbackApplications,fallbackApplications,"all new fallback applications appear on actual sampled dates");
console.log("PASS: all "+seenFallbackApplications.size+" new fallback applications appear in actual dates");
assert.ok(Object.values(semanticStats).every(st=>st.integrated&&st.raw&&st.empty/st.raw<0.06),"real samples include useful actions; no padding");
console.log("PASS: semantic single variants",singles,"reviewed combination variants",combinations,"synthetic single variants with no supported action",syntheticEmpty);
assert.equal(historicMilestoneChecks,48);
console.log("PASS:",dates.length,"days; same-sky checks",lifestyleChecks,"current/timetable checks",currentChecks,"milestones",milestoneChecks,"historical milestone checks",historicMilestoneChecks);
console.log("Semantic display stats:",JSON.stringify(semanticStats));
if(process.argv.includes("--sample"))console.log(JSON.stringify(reviewExamples,null,2));

}
