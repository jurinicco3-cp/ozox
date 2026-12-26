import {buildSemanticPlan} from "../engine/semantic-integration.js";
import {overallHintSupportsAction,alignOverallHint} from "../engine/overall-advice-fit.js";
import {actionFamily,diverseActions} from "../engine/action-selection.js";
import {requiredContext,requiredBoundary,isLunar} from "../engine/period-advice.js";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {loadConfigs,validateConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex,quietActionIds,blockedActionIds} from "../engine/interpretation-data.js";
import {buildTimetableBlock,selectCurrentFortune,quietHours,findIntegration} from "../engine/timetable-fortune.js";
import {buildCandidates,personalizeCandidates} from "../engine/fortune-candidates.js";
import {buildJsonSchedule,lunarAdviceBoundaries} from "../engine/json-schedule-engine.js";
import {buildTimeBlocks} from "../engine/time-block-builder.js";
import {aspectWindows} from "../engine/event-priority.js";
process.env.TZ="Asia/Tokyo";
const fetchConfig=async path=>new Response(await fs.readFile(path));
globalThis.fetch=fetchConfig;
const configs=await loadConfigs("./config/");
assert.equal(validateConfigs(configs),true);
// Reviewed zodiac symbolism: preserve the ephemeris ordering and both
// modern and traditional rulership conventions. No traits are luck scores.
const zodiacRulers=["mars","venus","mercury","moon","sun","mercury","venus","pluto","jupiter","saturn","uranus","neptune"];
const traditional={scorpio:"mars",aquarius:"saturn",pisces:"jupiter"};
assert.deepEqual(configs.signs.signs.map(s=>s.ruling_planet),zodiacRulers);
assert.deepEqual(Object.fromEntries(configs.signs.signs.filter(s=>s.traditional_ruler).map(s=>[s.id,s.traditional_ruler])),traditional);
for(const field of ["principle","constructive","challenging","application"]){
  const values=configs.signs.signs.map(s=>field==="principle"?s.principle:s.reviewed_traits[field]);
  assert.equal(new Set(values).size,12,"distinct zodiac meanings: "+field);
}
for(const category of ["overall","love","money","work"])assert.equal(new Set(configs.signs.signs.map(s=>s.category_interpretations[category])).size,12);
const badSigns=edit=>{const copy=structuredClone(configs);edit(copy.signs);assert.throws(()=>validateConfigs(copy),/星座設定/);};
badSigns(d=>d.signs.reverse());
badSigns(d=>d.signs[0].element="earth");
badSigns(d=>d.signs[0].modality="fixed");
badSigns(d=>delete d.signs[0].reviewed_traits.challenging);
badSigns(d=>d.signs[0].reviewed_traits.application=" ");
badSigns(d=>delete d.signs[0].category_interpretations.love);
badSigns(d=>d.signs[0].category_interpretations.other="未レビュー");
badSigns(d=>d.zodiac_system="sidereal");
console.log("PASS: 12 symbolic sign principles, 36 reviewed traits, 48 category themes and zodiac metadata");
assert.deepEqual(Object.fromEntries(configs.planets.planets.map(p=>[p.id,p.display_symbol])),{
 sun:"自分らしさ",moon:"感情や内面",mercury:"思考や言葉",venus:"愛情や喜び",mars:"行動力",
 jupiter:"成長や可能性",saturn:"責任や努力",uranus:"変化や自由",neptune:"夢や想像力",pluto:"大きな変化"
});
for(const invalid of [undefined,"","感情を象徴する月"]){
 const bad=structuredClone(configs);bad.planets.planets.find(p=>p.id==="moon").display_symbol=invalid;
 assert.throws(()=>validateConfigs(bad),/天体の基本象徴/);
}
console.log("PASS: 10 canonical display symbols, missing and malformed values rejected");

const index=createInterpretationIndex(configs);
assert.equal(index.aspects.size,214);assert.equal(index.states.size,266);
assert.equal(index.actions.size,113);
assert.ok([...index.actions.keys()].every(id=>actionFamily(id)));
for(const [id,label,categories,family] of [
  ["interview_preparation","面接準備",["work"],"career"],
  ["job_listing_search","求人検索",["work"],"career"],
  ["resume_writing","履歴書作成",["work"],"career"],
  ["social_media_posting","SNS発信",["overall","work"],"presenting"],
  ["first_meeting","初対面",["love"],"social"]
]){
  const action=index.actions.get(id);
  assert.equal(action.label,label);
  assert.deepEqual(action.categories,categories);
  assert.equal(actionFamily(id),family);
}
assert.equal(index.actions.get("interview").label,"面接");
assert.notEqual(index.actions.get("interview").id,index.actions.get("interview_preparation").id);
assert.equal(index.actions.get("reconciliation").label,"仲直り");
// Semantic-data migration: every source remains intact. Annotated phrases
// point into the original text; tags and proposed actions never become facts.
assert.equal(index.semanticProfiles.size,480);
assert.equal(index.semanticConcepts.size,60);
let anchored=0,anchors=0,proposed=0;
for(const [id,e] of [...index.aspects,...index.states]){
  const p=index.semanticProfiles.get(id);
  assert.ok(p&&p.id===id);
  assert.deepEqual(p.placement,e.aspect?{kind:"aspect",bodies:e.bodies,aspect:e.aspect}:e.match);
  assert.equal(p.facets.explanation.text,e.meaning);
  assert.equal(p.facets.tendency.text,e.guidance);
  assert.equal(p.facets.application.text,e.hint);
  assert.equal(p.facets.quiet_application?.text,e.quiet_hint);
  assert.equal(p.relation.explanation_id,p.facets.explanation.id);
  assert.equal(p.attention.label,e.hint_label);
  assert.equal(p.attention.required,e.hint_label==="星と上手に付き合うヒント");
  assert.equal(p.attention.facet_id,p.attention.required?p.facets.application.id:null);
  assert.deepEqual(p.legacy_tags.directions,e.direction_ids);
  assert.deepEqual(p.legacy_tags.themes,e.theme_ids);
  assert.deepEqual(p.action_candidates.map(a=>a.id),e.action_ids);
  assert.deepEqual(p.action_candidates.filter(a=>a.quiet_allowed).map(a=>a.id).sort(),[...e.quiet_action_ids].sort());
  const ids=new Set(Object.values(p.facets).filter(Boolean).map(f=>f.id));
  for(const a of p.anchors){
    assert.ok(!ids.has(a.id));ids.add(a.id);
    assert.ok(ids.has(a.source.facet_id));
    assert.equal(e[a.source.field].slice(a.source.start,a.source.end),a.text);
    assert.ok(index.semanticConcepts.has(a.concept_id));anchors++;
  }
  if(p.anchors.length){anchored++;assert.ok(p.anchors.some(a=>a.priority==="primary"));}
  assert.equal(p.annotation_status,p.anchors.length?"anchored_examples":"source_preserved");
  for(const a of p.application_candidates){
    assert.equal(a.status,"pending_application_review");
    assert.ok(index.actions.get(a.id).categories.includes(a.category));
    assert.ok(a.source_facet_ids.every(k=>p.anchors.some(x=>x.id===k)));
    assert.ok(!blockedActionIds.has(a.id));
    proposed++;
  }
  for(const x of p.symbols){
    assert.equal(x.principle,(x.kind==="body"?index.planets:index.signs).get(x.id).principle);
  }
}
assert.equal(anchored,40);assert.equal(anchors,84);assert.equal(proposed,14);
const semantic=id=>index.semanticProfiles.get(id);
const sunJupiter=semantic("sun_jupiter:trine"), mercurySagittarius=semantic("residence:mercury:sagittarius");
assert.ok(sunJupiter.anchors.some(a=>a.concept_id==="accumulated_progress"&&a.priority==="primary"));
assert.ok(sunJupiter.anchors.some(a=>a.concept_id==="curiosity"));
assert.ok(mercurySagittarius.anchors.some(a=>a.concept_id==="curiosity"&&a.priority==="primary"));
assert.ok(mercurySagittarius.anchors.some(a=>a.concept_id==="broaden_perspective"&&a.priority==="primary"));
// Reviewed semantic relationships: exact sources, caution and non-merging.
{
const relationIndex=index.semanticIntegration;
assert.equal(relationIndex.rules.size,107);
const cand=(id,override={})=>{
  const p=semantic(id);
  return {id:id+"@test",interpretationId:id,type:p.placement.kind,
    evidence:{bodies:p.placement.bodies??[p.placement.body??"moon"],interval:{startTime:"2026-12-20T00:00:00Z",endTime:"2026-12-20T04:00:00Z"}},
    strength:0.9,continuityStrength:0.9,background:["residence","retrograde"].includes(p.placement.kind),linkedTo:null,theme_ids:p.legacy_tags.themes,direction_ids:p.legacy_tags.directions,...override};
};
const plan=(members,category="overall",quiet=false)=>buildSemanticPlan({allInfluences:members,quiet,
  periodAdvice:{anchorId:members[0].id,influenceIds:members.map(c=>c.id)}},category,index);
const sj=cand("sun_jupiter:trine"),msag=cand("residence:mercury:sagittarius"),moonSat=cand("moon_saturn:conjunction");
const growth=plan([sj,msag]);
assert.equal(growth.rule_id,"growth-curiosity");
assert.equal(growth.mode,"common");
assert.deepEqual(growth.shared_concepts,["curiosity"]);
assert.ok(growth.sources[0].required_anchor_ids.includes(sunJupiter.id+"#progress"));
assert.ok(growth.sources[1].required_anchor_ids.includes(mercurySagittarius.id+"#perspective"));
assert.deepEqual(growth.sources,plan([sj,msag],"overall",true).sources);
assert.equal(plan([sj,msag],"money").mode,"single","unreviewed category");
assert.equal(plan([sj,msag,moonSat]).rule_id,"learning-in-daily-practice");
assert.equal(plan([msag,sj,moonSat]).rule_id,"learning-in-daily-practice");
assert.equal(plan([sj,moonSat]).mode,"single","no inferred subset of triple");
assert.equal(plan([sj,{...msag,linkedTo:sj.id}]).mode,"single");
assert.equal(plan([msag,{...sj,continuityStrength:0.39}]).mode,"single");
assert.equal(plan([sj,{...msag,evidence:{...msag.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}]).mode,"single");
assert.equal(plan([sj,cand("sun_jupiter:sextile")]).mode,"single","shared planet or old tags not enough");
const complement=plan([cand("mercury_jupiter:trine"),cand("sun_mercury:conjunction")]);
assert.equal(complement.rule_id,"information-expression");
assert.equal(complement.mode,"complement");
const adjustment=plan([cand("moon_mars:sextile"),cand("moon_saturn:square")]);
assert.equal(adjustment.mode,"adjust");
assert.ok(adjustment.required_conditions.some(x=>x.facet_or_anchor_id==="moon_saturn:square#application"));
assert.ok(adjustment.sources.every(s=>s.facet_ids.includes(s.interpretationId+"#tendency")));
// Moon–Mars tension and Moon–Saturn routine must coexist rather than
// alternately suppress each other's meaning as their relative rank changes.
const tense=cand("moon_mars:square"),steady=cand("moon_saturn:sextile");
for(const category of ["overall","love","work","money"]){
  for(const members of [[tense,steady],[steady,tense]])for(const quiet of [false,true]){
    const p=plan(members,category,quiet);
    assert.equal(p.rule_id,"reactivity-and-routine");
    assert.equal(p.mode,"adjust");
    assert.ok(p.required_conditions.some(x=>x.source_id===tense.id&&x.facet_or_anchor_id==="moon_mars:square#application"));
  }
  assert.equal(plan([tense],category).mode,"single");
  assert.equal(plan([steady,{...tense,continuityStrength:0.39}],category).mode,"single");
  assert.equal(plan([tense,{...steady,evidence:{...steady.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).mode,"single");
}
const separate=plan([cand("moon_mercury:square"),cand("uranus_neptune:sextile")]);
assert.equal(separate.mode,"single");
assert.equal(separate.omitted[0].reason,"reviewed_separate");
const voc=cand("voc"),context=plan([sj,msag,voc]);
assert.equal(context.mode,"common");
assert.equal(context.sources.find(s=>s.id===voc.id).role,"context");
assert.ok(context.required_conditions.some(x=>x.source_id===voc.id));
assert.equal(plan([voc,sj,msag]).rule_id,"voc-build-on-progress");
const express=cand("sun_mercury:conjunction");
assert.equal(plan([voc,express],"work").rule_id,"voc-express-thoughts");
assert.equal(plan([voc,{...express,categoryRelevance:{work:0}}],"work").rule_id,null);
assert.equal(plan([voc,express,cand("ingress:sun:capricorn")],"work").rule_id,null);
assert.equal(plan([express,voc],"work").rule_id,null);
// Fallback applications fill single-source gaps; an established eligible
// relation, required milestone, or irrelevant companion takes precedence.
const marsTrine=cand("sun_mars:trine"),venusJupiterSquare=cand("venus_jupiter:square");
assert.equal(plan([express,marsTrine],"overall").rule_id,"express-and-act-on-intentions");
assert.equal(plan([express,cand("mercury_jupiter:trine"),venusJupiterSquare],"overall").rule_id,"information-expression");
assert.equal(plan([express,marsTrine,cand("ingress:sun:capricorn")],"overall").rule_id,null);
assert.equal(plan([express,{...marsTrine,categoryRelevance:{overall:0}}],"overall").rule_id,null);
assert.equal(plan([express,{...marsTrine,continuityStrength:0.39}],"overall").rule_id,null);
const capMercury=cand("residence:mercury:capricorn");
assert.equal(plan([express,capMercury],"work").rule_id,"thoughts-into-practical-steps");
assert.equal(plan([capMercury,express],"work").rule_id,null,"background cannot be the primary");
assert.equal(plan([express,{...capMercury,background:false}],"work").rule_id,null);
assert.equal(plan([express,{...capMercury,categoryRelevance:{work:0}}],"work").rule_id,null);
assert.equal(plan([express,capMercury,cand("ingress:sun:capricorn")],"work").rule_id,null);
assert.equal(plan([express,capMercury,marsTrine],"work").rule_id,"express-and-act-on-intentions");
assert.equal(plan([express,capMercury,cand("mercury_jupiter:trine")],"work").rule_id,"information-expression");
const mercMars=cand("mercury_mars:opposition"),mercRetro=cand("retrograde:mercury");
const recheck=plan([mercMars,mercRetro],"work");
assert.equal(recheck.rule_id,"review-before-concluding");
assert.equal(recheck.required_conditions.length,2);
assert.equal(plan([{...mercMars,continuityStrength:0.39},mercRetro],"work").rule_id,null);
assert.equal(plan([mercMars,{...mercRetro,linkedTo:mercMars.id}],"work").rule_id,null);
// First explicitly reviewed lunar residence + lunar aspect: only the
// actual active, relevant residence supports an already-selected aspect.
const scorpioMoon=cand("residence:moon:scorpio"),plutoSquare=cand("moon_pluto:square");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([plutoSquare,scorpioMoon],category,quiet);
    assert.equal(p.rule_id,"scorpio-moon-pluto-depth");
    assert.ok(p.required_conditions.some(x=>x.facet_or_anchor_id==="moon_pluto:square#application"));
    assert.ok(p.required_conditions.some(x=>x.facet_or_anchor_id==="residence:moon:scorpio#emotional-excess"));
  }
  assert.equal(plan([scorpioMoon,plutoSquare],category).rule_id,null);
  assert.equal(plan([plutoSquare],category).rule_id,null);
  assert.equal(plan([plutoSquare,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([plutoSquare,{...scorpioMoon,linkedTo:plutoSquare.id}],category).rule_id,null);
  assert.equal(plan([{...plutoSquare,continuityStrength:0.39},scorpioMoon],category).rule_id,null);
  assert.equal(plan([plutoSquare,{...scorpioMoon,categoryRelevance:{[category]:0}}],category).rule_id,null);
  assert.equal(plan([plutoSquare,{...scorpioMoon,evidence:{...scorpioMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([plutoSquare,scorpioMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([plutoSquare,scorpioMoon,cand("ingress:moon:scorpio")],category).rule_id,null);
}
// A lunar residence qualifies the Moon in a category-relevant aspect;
// it may contextualize money even without a standalone lunar money weight.
const noMoneyMoon={...scorpioMoon,categoryRelevance:{money:0}};
assert.equal(plan([{...plutoSquare,categoryRelevance:{money:1}},noMoneyMoon],"money").rule_id,"scorpio-moon-pluto-depth");
assert.equal(plan([{...plutoSquare,categoryRelevance:{money:0}},noMoneyMoon],"money").rule_id,null);
assert.equal(plan([{...express,categoryRelevance:{work:1}},{...capMercury,categoryRelevance:{work:0}}],"work").rule_id,null);
// Gemini Moon complements the harmonious Pluto trine. Only the explicitly
// reviewed residence condition is retained; the trine does not add a risk.
const geminiMoon=cand("residence:moon:gemini"),plutoTrine=cand("moon_pluto:trine");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([plutoTrine,geminiMoon],category,quiet);
    assert.equal(p.rule_id,"gemini-moon-pluto-curiosity");
    assert.deepEqual(p.required_conditions,[{source_id:geminiMoon.id,facet_or_anchor_id:"residence:moon:gemini#emotional-excess"}]);
  }
  assert.equal(plan([geminiMoon,plutoTrine],category).rule_id,null);
  assert.equal(plan([plutoTrine,cand("residence:moon:taurus")],category).rule_id,null);
  assert.equal(plan([{...plutoTrine,continuityStrength:0.39},geminiMoon],category).rule_id,null);
  assert.equal(plan([plutoTrine,{...geminiMoon,linkedTo:plutoTrine.id}],category).rule_id,null);
  assert.equal(plan([plutoTrine,{...geminiMoon,evidence:{...geminiMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([plutoTrine,geminiMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([plutoTrine,geminiMoon,cand("ingress:moon:gemini")],category).rule_id,null);
}
assert.equal(plan([plutoTrine,geminiMoon,cand("residence:sun:scorpio")],"overall").rule_id,"reflection-and-depth");
for(const c of ["overall","work"])assert.equal(plan([plutoTrine,geminiMoon,cand("mars_saturn:trine")],c).rule_id,"focused-change");
const geminiNoMoney={...geminiMoon,categoryRelevance:{money:0}};
assert.equal(plan([{...plutoTrine,categoryRelevance:{money:1}},geminiNoMoney],"money").rule_id,"gemini-moon-pluto-curiosity");
assert.equal(plan([{...plutoTrine,categoryRelevance:{money:0}},geminiNoMoney],"money").rule_id,null);
// Libra Moon and Saturn opposition retain both roles and the explicit
// residence condition. They never manufacture a relationship merely from tags.
const libraMoon=cand("residence:moon:libra"),saturnOpp=cand("moon_saturn:opposition");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([saturnOpp,libraMoon],category,quiet);
    assert.equal(p.rule_id,"libra-moon-saturn-responsibility");
    assert.deepEqual(new Set(p.required_conditions.map(c=>c.facet_or_anchor_id)),new Set(["moon_saturn:opposition#application","residence:moon:libra#application","residence:moon:libra#emotional-excess"]));
  }
  assert.equal(plan([libraMoon,saturnOpp],category).rule_id,null);
  assert.equal(plan([saturnOpp,cand("residence:moon:virgo")],category).rule_id,null);
  assert.equal(plan([{...saturnOpp,continuityStrength:0.39},libraMoon],category).rule_id,null);
  assert.equal(plan([saturnOpp,{...libraMoon,linkedTo:saturnOpp.id}],category).rule_id,null);
  assert.equal(plan([saturnOpp,{...libraMoon,evidence:{...libraMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([saturnOpp,libraMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([saturnOpp,libraMoon,cand("ingress:moon:libra")],category).rule_id,null);
}
const libraNoMoney={...libraMoon,categoryRelevance:{money:0}};
assert.equal(plan([{...saturnOpp,categoryRelevance:{money:1}},libraNoMoney],"money").rule_id,"libra-moon-saturn-responsibility");
assert.equal(plan([{...saturnOpp,categoryRelevance:{money:0}},libraNoMoney],"money").rule_id,null);
// Aquarius Moon + Pluto conjunction complements reflection and independent
// ideas, retaining only the residence's explicit condition.
const aquariusMoon=cand("residence:moon:aquarius"),plutoConj=cand("moon_pluto:conjunction");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([plutoConj,aquariusMoon],category,quiet);
    assert.equal(p.rule_id,"aquarius-moon-pluto-change");
    assert.deepEqual(p.required_conditions,[{source_id:aquariusMoon.id,facet_or_anchor_id:"residence:moon:aquarius#emotional-excess"}]);
  }
  assert.equal(plan([aquariusMoon,plutoConj],category).rule_id,null);
  assert.equal(plan([plutoConj,cand("residence:moon:capricorn")],category).rule_id,null);
  assert.equal(plan([{...plutoConj,continuityStrength:0.39},aquariusMoon],category).rule_id,null);
  assert.equal(plan([plutoConj,{...aquariusMoon,linkedTo:plutoConj.id}],category).rule_id,null);
  assert.equal(plan([plutoConj,{...aquariusMoon,evidence:{...aquariusMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([plutoConj,aquariusMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([plutoConj,aquariusMoon,cand("ingress:moon:aquarius")],category).rule_id,null);
}
const aqNoMoney={...aquariusMoon,categoryRelevance:{money:0}};
assert.equal(plan([{...plutoConj,categoryRelevance:{money:1}},aqNoMoney],"money").rule_id,"aquarius-moon-pluto-change");
assert.equal(plan([{...plutoConj,categoryRelevance:{money:0}},aqNoMoney],"money").rule_id,null);
// Virgo Moon + Mars conjunction: observation and action; the only
// required condition is the Moon residence's perfectionism.
const virgoMoon=cand("residence:moon:virgo"),marsConj=cand("moon_mars:conjunction");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([marsConj,virgoMoon],category,quiet);
    assert.equal(p.rule_id,"virgo-moon-mars-improvement");
    assert.deepEqual(p.required_conditions,[{source_id:virgoMoon.id,facet_or_anchor_id:"residence:moon:virgo#emotional-excess"}]);
  }
  assert.equal(plan([virgoMoon,marsConj],category).rule_id,null);
  assert.equal(plan([marsConj,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([{...marsConj,continuityStrength:0.39},virgoMoon],category).rule_id,null);
  assert.equal(plan([marsConj,{...virgoMoon,linkedTo:marsConj.id}],category).rule_id,null);
  assert.equal(plan([marsConj,{...virgoMoon,evidence:{...virgoMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([marsConj,virgoMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([marsConj,virgoMoon,cand("ingress:moon:virgo")],category).rule_id,null);
}
const virgoNoMoney={...virgoMoon,categoryRelevance:{money:0}};
assert.equal(plan([{...marsConj,categoryRelevance:{money:1}},virgoNoMoney],"money").rule_id,"virgo-moon-mars-improvement");
assert.equal(plan([{...marsConj,categoryRelevance:{money:0}},virgoNoMoney],"money").rule_id,null);
// Sagittarius Moon + Pluto sextile: new experiences and a wider perspective.
const sagMoon=cand("residence:moon:sagittarius"),plutoSextile=cand("moon_pluto:sextile");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([plutoSextile,sagMoon],category,quiet);
    assert.equal(p.rule_id,"sagittarius-moon-pluto-perspective");
    assert.deepEqual(p.required_conditions,[{source_id:sagMoon.id,facet_or_anchor_id:"residence:moon:sagittarius#emotional-excess"}]);
  }
  assert.equal(plan([sagMoon,plutoSextile],category).rule_id,null);
  assert.equal(plan([plutoSextile,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([{...plutoSextile,continuityStrength:0.39},sagMoon],category).rule_id,null);
  assert.equal(plan([plutoSextile,{...sagMoon,linkedTo:plutoSextile.id}],category).rule_id,null);
  assert.equal(plan([plutoSextile,{...sagMoon,evidence:{...sagMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([plutoSextile,sagMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([plutoSextile,sagMoon,cand("ingress:moon:sagittarius")],category).rule_id,null);
}
const sagNoMoney={...sagMoon,categoryRelevance:{money:0}};
assert.equal(plan([{...plutoSextile,categoryRelevance:{money:1}},sagNoMoney],"money").rule_id,"sagittarius-moon-pluto-perspective");
assert.equal(plan([{...plutoSextile,categoryRelevance:{money:0}},sagNoMoney],"money").rule_id,null);
// Sagittarius Moon + Uranus opposition: freedom, security, and feasible changes.
const uranusOpp=cand("moon_uranus:opposition");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([uranusOpp,sagMoon],category,quiet);
    assert.equal(p.rule_id,"sagittarius-moon-uranus-freedom");
    assert.deepEqual(new Set(p.required_conditions.map(c=>c.facet_or_anchor_id)),new Set(["moon_uranus:opposition#application","residence:moon:sagittarius#emotional-excess"]));
  }
  assert.equal(plan([sagMoon,uranusOpp],category).rule_id,null);
  assert.equal(plan([uranusOpp,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([{...uranusOpp,continuityStrength:0.39},sagMoon],category).rule_id,null);
  assert.equal(plan([uranusOpp,{...sagMoon,linkedTo:uranusOpp.id}],category).rule_id,null);
  assert.equal(plan([uranusOpp,{...sagMoon,evidence:{...sagMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([uranusOpp,sagMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([uranusOpp,sagMoon,cand("ingress:moon:sagittarius")],category).rule_id,null);
}
assert.equal(plan([{...uranusOpp,categoryRelevance:{money:1}},sagNoMoney],"money").rule_id,"sagittarius-moon-uranus-freedom");
assert.equal(plan([{...uranusOpp,categoryRelevance:{money:0}},sagNoMoney],"money").rule_id,null);
// Scorpio Moon + Jupiter square: deep interest and expanding expectations.
const jupiterSquare=cand("moon_jupiter:square");
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([jupiterSquare,scorpioMoon],category,quiet);
    assert.equal(p.rule_id,"scorpio-moon-jupiter-expansion");
    assert.deepEqual(new Set(p.required_conditions.map(c=>c.facet_or_anchor_id)),new Set(["moon_jupiter:square#application","residence:moon:scorpio#emotional-excess"]));
  }
  assert.equal(plan([scorpioMoon,jupiterSquare],category).rule_id,null);
  assert.equal(plan([jupiterSquare,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([{...jupiterSquare,continuityStrength:0.39},scorpioMoon],category).rule_id,null);
  assert.equal(plan([jupiterSquare,{...scorpioMoon,linkedTo:jupiterSquare.id}],category).rule_id,null);
  assert.equal(plan([jupiterSquare,{...scorpioMoon,evidence:{...scorpioMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([jupiterSquare,scorpioMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([jupiterSquare,scorpioMoon,cand("ingress:moon:scorpio")],category).rule_id,null);
}
assert.equal(plan([{...jupiterSquare,categoryRelevance:{money:1}},noMoneyMoon],"money").rule_id,"scorpio-moon-jupiter-expansion");
assert.equal(plan([{...jupiterSquare,categoryRelevance:{money:0}},noMoneyMoon],"money").rule_id,null);
// Leo Moon + Mercury opposition: self-expression and feelings versus thought.
const mercuryOpp=cand("moon_mercury:opposition"),leoMoon=cand("residence:moon:leo");
const leoNoMoney={...leoMoon,categoryRelevance:{money:0}};
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([mercuryOpp,leoMoon],category,quiet);
    assert.equal(p.rule_id,"leo-moon-mercury-expression");
    assert.deepEqual(new Set(p.required_conditions.map(c=>c.facet_or_anchor_id)),new Set(["moon_mercury:opposition#application","residence:moon:leo#emotional-excess"]));
  }
  assert.equal(plan([leoMoon,mercuryOpp],category).rule_id,null);
  assert.equal(plan([mercuryOpp,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([{...mercuryOpp,continuityStrength:0.39},leoMoon],category).rule_id,null);
  assert.equal(plan([mercuryOpp,{...leoMoon,linkedTo:mercuryOpp.id}],category).rule_id,null);
  assert.equal(plan([mercuryOpp,{...leoMoon,evidence:{...leoMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([mercuryOpp,leoMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([mercuryOpp,leoMoon,cand("ingress:moon:leo")],category).rule_id,null);
}
assert.equal(plan([{...mercuryOpp,categoryRelevance:{money:1}},leoNoMoney],"money").rule_id,"leo-moon-mercury-expression");
assert.equal(plan([{...mercuryOpp,categoryRelevance:{money:0}},leoNoMoney],"money").rule_id,null);
// Cancer Moon + Saturn square: need for closeness and responsibility pressure.
const saturnSquare=cand("moon_saturn:square"),cancerMoon=cand("residence:moon:cancer");
const cancerNoMoney={...cancerMoon,categoryRelevance:{money:0}};
for(const category of ["overall","love","money","work"]){
  for(const quiet of [false,true]){
    const p=plan([saturnSquare,cancerMoon],category,quiet);
    assert.equal(p.rule_id,"cancer-moon-saturn-care");
    assert.deepEqual(new Set(p.required_conditions.map(c=>c.facet_or_anchor_id)),new Set(["moon_saturn:square#application","moon_saturn:square#rest","residence:moon:cancer#application","residence:moon:cancer#emotional-excess"]));
  }
  assert.equal(plan([cancerMoon,saturnSquare],category).rule_id,null);
  assert.equal(plan([saturnSquare,cand("residence:moon:libra")],category).rule_id,null);
  assert.equal(plan([{...saturnSquare,continuityStrength:0.39},cancerMoon],category).rule_id,null);
  assert.equal(plan([saturnSquare,{...cancerMoon,linkedTo:saturnSquare.id}],category).rule_id,null);
  assert.equal(plan([saturnSquare,{...cancerMoon,evidence:{...cancerMoon.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],category).rule_id,null);
  assert.equal(plan([saturnSquare,cancerMoon,cand("voc")],category).rule_id,null);
  assert.equal(plan([saturnSquare,cancerMoon,cand("ingress:moon:cancer")],category).rule_id,null);
}
assert.equal(plan([{...saturnSquare,categoryRelevance:{money:1}},cancerNoMoney],"money").rule_id,"cancer-moon-saturn-care");
assert.equal(plan([{...saturnSquare,categoryRelevance:{money:0}},cancerNoMoney],"money").rule_id,null);
const friendly=cand("mercury_venus:sextile"),care=cand("venus_saturn:trine");
assert.equal(plan([voc,friendly],"money").rule_id,"voc-friendly-exchange");
assert.equal(plan([voc,friendly,care],"money").rule_id,"voc-care-and-trust");
const vjt=cand("venus_jupiter:trine"),vjs=cand("venus_jupiter:square");
for(const [companion,rule] of [[vjt,"voc-venus-jupiter-enjoyment"],[vjs,"voc-venus-jupiter-budget"]]){
  const p=plan([voc,companion],"money");
  assert.equal(p.rule_id,rule);
  assert.equal(plan([voc,companion],"love").rule_id,companion===vjt?rule:null);
  assert.equal(plan([voc,{...companion,categoryRelevance:{money:0}}],"money").rule_id,null);
  assert.equal(plan([voc,{...companion,continuityStrength:0.39}],"money").rule_id,null);
  assert.equal(plan([voc,{...companion,linkedTo:voc.id}],"money").rule_id,null);
  assert.equal(plan([voc,{...companion,evidence:{...companion.evidence,interval:{startTime:"2026-12-20T04:00:00Z",endTime:"2026-12-20T06:00:00Z"}}}],"money").rule_id,null);
  assert.equal(plan([voc,companion,care],"money").rule_id,"voc-care-and-trust");
  assert.equal(plan([voc,companion,{...friendly,continuityStrength:0.5}],"money").rule_id,"voc-friendly-exchange");
  assert.equal(plan([voc,companion,cand("ingress:moon:aries")],"money").rule_id,null);
  assert.equal(plan([companion,voc],"money").rule_id,null);
  assert.deepEqual(new Set(p.required_conditions.map(c=>c.source_id)),new Set(companion===vjs?[voc.id,vjs.id]:[voc.id]));
}
const tension=cand("mercury_mars:opposition");
assert.equal(plan([voc,tension],"money").rule_id,"voc-speak-and-listen");
assert.deepEqual(new Set(plan([voc,tension],"money").required_conditions.map(c=>c.source_id)),new Set([voc.id,tension.id]));
assert.equal(plan([voc,tension,cand("mercury_jupiter:trine")],"money").rule_id,"voc-connect-and-learn");
assert.equal(plan([voc,cand("mars_uranus:square")],"money").rule_id,null);
assert.equal(plan([voc,cand("uranus_neptune:sextile")],"money").rule_id,null);
// Newly approved fallbacks must keep the earlier rule eligible even
// when the new companion has greater strength or category relevance.
const mercuryJupiter=cand("mercury_jupiter:trine");
assert.equal(plan([voc,mercuryJupiter],"money").rule_id,"voc-connect-and-learn");
assert.equal(plan([voc,{...vjt,continuityStrength:0.4},mercuryJupiter],"money").rule_id,"voc-venus-jupiter-enjoyment");
assert.equal(plan([voc,{...express,categoryRelevance:{money:1}}],"money").rule_id,"voc-express-money-thoughts");
const ingress=cand("ingress:moon:aries");
const vocEnd=cand("voc_end",{linkedTo:ingress.id});
const transition=plan([ingress,vocEnd,cand("residence:moon:aries",{linkedTo:ingress.id})]);
assert.equal(transition.sources[1].role,"context");
assert.equal(transition.omitted[0].reason,"linked_state");
const workCandidates=plan([cand("sun_mercury:conjunction")],"work").action_candidates;
assert.ok(workCandidates.some(a=>a.status==="pending_application_review"));
assert.ok(plan([cand("sun_mercury:conjunction")],"work",true).action_candidates.every(a=>a.quiet_policy!=="day_only"));
const invalidRelation=mutate=>{
  const copy=structuredClone(configs);mutate(copy.semanticIntegration);
  assert.throws(()=>createInterpretationIndex(copy),/意味統合設定/);
};
invalidRelation(d=>d.rules[0].members[0].id="unknown");
invalidRelation(d=>d.rules[0].members[0].basis.guidance+="変更");
invalidRelation(d=>d.rules[0].members[0].anchors=[]);
invalidRelation(d=>d.rules[0].categories=["unknown"]);
invalidRelation(d=>d.rules[0].shared_concepts=["unknown"]);
invalidRelation(d=>d.rules[2].mode="complement");
invalidRelation(d=>d.rules.push({...d.rules[0],id:"duplicate"}));
invalidRelation(d=>d.policy.transitive_merge=true);
invalidRelation(d=>delete d.rules.find(r=>r.id==="voc-venus-jupiter-budget").voc_companion_attention_reviewed);
invalidRelation(d=>delete d.rules.find(r=>r.id==="voc-speak-and-listen").voc_companion_attention_reviewed);
invalidRelation(d=>delete d.rules.find(r=>r.id==="voc-venus-jupiter-budget").fallback_categories);
invalidRelation(d=>delete d.rules.find(r=>r.id==="voc-venus-jupiter-budget").voc_single_only);
invalidRelation(d=>d.rules.find(r=>r.id==="voc-connect-and-learn").voc_review_wave=0);
invalidRelation(d=>d.rules.find(r=>r.id==="voc-connect-and-learn").voc_review_wave=-1);
invalidRelation(d=>d.rules.find(r=>r.id==="voc-connect-and-learn").voc_review_wave=0.5);
invalidRelation(d=>delete d.rules.find(r=>r.id==="voc-connect-and-learn").voc_single_only);
invalidRelation(d=>d.rules.find(r=>r.id==="voc-venus-jupiter-enjoyment").voc_companion_attention_reviewed=true);
invalidRelation(d=>d.rules.find(r=>r.id==="growth-curiosity").voc_companion_attention_reviewed=true);

invalidRelation(d=>d.rules.find(r=>r.id==="express-and-act-on-intentions").fallback_categories=["invalid"]);
invalidRelation(d=>d.rules.find(r=>r.id==="express-and-act-on-intentions").fallback_categories=["overall","overall"]);
invalidRelation(d=>d.rules.find(r=>r.mode==="separate").fallback_categories=["overall"]);
invalidRelation(d=>d.rules.find(r=>r.id==="thoughts-into-practical-steps").members.reverse());
// Exercise every registered rule in isolation, in every reviewed category.
for(const rule of relationIndex.rules.values()){
  for(const category of rule.categories){
    const p=plan(rule.member_ids.map(id=>cand(id)),category);
    assert.equal(p.rule_id,rule.mode==="separate"?null:rule.id,rule.id+" "+category);
    assert.equal(p.mode,rule.mode==="separate"?"single":rule.mode);
  }
}
console.log("PASS: 107 reviewed relationships, source preservation, attention, category/time gates and no inferred/transitive merge");

}
const distinct=["conjunction","sextile","square","trine","opposition"].map(a=>semantic("sun_jupiter:"+a));
assert.equal(new Set(distinct.map(p=>p.relation.id)).size,5);
assert.equal(new Set(distinct.map(p=>p.facets.tendency.text)).size,5);
assert.ok(semantic("sun_jupiter:square").attention.required);
assert.ok(semantic("sun_jupiter:opposition").attention.required);
assert.equal(semantic("station:mercury:direct").relation.id,"station_direct");
assert.equal(semantic("station:mercury:retrograde").relation.id,"station_retrograde");
assert.notEqual(semantic("retrograde:mercury").relation.id,semantic("station:mercury:retrograde").relation.id);
assert.notEqual(semantic("residence:mercury:sagittarius").relation.id,semantic("ingress:mercury:sagittarius").relation.id);
assert.ok(semantic("voc").attention.required);
assert.ok(semantic("voc").anchors.some(a=>a.priority==="condition"));
const newApplications=[...index.semanticProfiles.values()].flatMap(p=>p.application_candidates);
for(const id of ["interview","interview_preparation","resume_writing","job_listing_search","social_media_posting","first_meeting"]){
  assert.ok(newApplications.some(a=>a.id===id));
}
assert.ok(newApplications.filter(a=>["interview","first_meeting"].includes(a.id)).every(a=>a.quiet_policy==="day_only"));
assert.ok(newApplications.filter(a=>a.id==="interview_preparation").every(a=>a.quiet_policy==="quiet_internal_possible"));
const semanticCorrupt=edit=>{
  const copy=structuredClone(configs);edit(copy);
  assert.throws(()=>validateConfigs(copy),/意味データ設定/);
};
semanticCorrupt(c=>c.semanticAnnotations.entries[0].anchors[0].quote="存在しない文章");
semanticCorrupt(c=>c.semanticAnnotations.entries[0].anchors[0].concept="unknown");
semanticCorrupt(c=>c.semanticAnnotations.entries[0].anchors[0].id="tendency");
semanticCorrupt(c=>c.semanticAnnotations.entries[0].id="unknown");
semanticCorrupt(c=>c.semanticAnnotations.entries.push(c.semanticAnnotations.entries[0]));
semanticCorrupt(c=>c.semanticAnnotations.application_candidates[0].basis=["unknown"]);
semanticCorrupt(c=>c.semanticAnnotations.application_candidates[0].category="money");
semanticCorrupt(c=>c.semanticAnnotations.application_candidates[0].action_id="contract");
console.log("PASS: 480 lossless semantic profiles, 40 annotated examples, 84 exact-text anchors, 14 conditional application candidates");

const candidateAction=(id,score)=>({...index.actions.get(id),evidenceIds:["source"],score,conditions:[]});
const activityPool=[candidateAction("study",2),candidateAction("review",1.9),candidateAction("housework",1.8),candidateAction("hobby",1.7)];
assert.deepEqual(diverseActions(activityPool,3).map(a=>a.id),["study","housework","hobby"]);
assert.deepEqual(diverseActions(activityPool.slice(0,2)).map(a=>a.id),["study","review"],"do not manufacture unrelated activities to meet a quota");
assert.equal(diverseActions([candidateAction("study",2)]).length,1);
const aligned=alignOverallHint({hint:"好きな本を読んでみましょう。",actions:[candidateAction("reading",2),candidateAction("study",1)]});
assert.deepEqual(aligned.actions.map(a=>a.id),["reading"]);
const categoryFiltered=alignOverallHint({hint:"資料を作ったり、好きな本を読んだりしてみましょう。",actions:[candidateAction("materials",3),candidateAction("reading",2)]});
assert.deepEqual(categoryFiltered.actions.map(a=>a.id),["reading"]);
const abstract=alignOverallHint({hint:"自分のペースを大切にしましょう。",actions:[candidateAction("break",2)]});
assert.ok(overallHintSupportsAction(abstract.hint,"break"));
assert.deepEqual(abstract.actions.map(a=>a.id),["break"]);

const corrupt=(edit)=>{const copy=structuredClone(configs);edit(copy);assert.throws(()=>validateConfigs(copy),/解釈設定/);};
corrupt(c=>c.stateInterpretations.entries.pop());
corrupt(c=>c.aspectInterpretations.entries.push(c.aspectInterpretations.entries[0]));
corrupt(c=>c.aspectInterpretations.entries[0].action_ids=["not_an_action"]);
corrupt(c=>c.aspectInterpretations.entries[0].quiet_action_ids=["date"]);
corrupt(c=>c.aspectInterpretations.entries[0].quiet_guidance="別の文章");
corrupt(c=>c.stateInterpretations.entries[0].match.body="sun");
corrupt(c=>c.influenceIntegration.rules[0].action_candidates.push("sweepstakes"));
corrupt(c=>c.aspects.aspects.find(x=>x.id==="sextile").default_orb_degrees=20);
const B=[...index.planets.keys()],S=[...index.signs.keys()];
const iso=t=>new Date(t).toISOString();
const day=Date.parse("2026-12-18T00:00:00+09:00"),hour=3600000;
function fixture({quiet=false}={}){
  const a=day+(quiet?1:9)*hour,b=a+hour;
  return {startTime:iso(a),endTime:iso(b),midpoint:iso((a+b)/2),durationMinutes:60,
    positions:{planets:Object.fromEntries(B.map((body,i)=>[body,{longitude:15+i*30,sign_index:i}]))},
    events:[],activeInfluences:[],aspects:[],retrograde:Object.fromEntries(B.slice(2).map(body=>[body,false])),vocActive:false,activeVoc:null};
}
function setPosition(block,body,sign,degree=15){block.positions.planets[body]={longitude:sign*30+degree,sign_index:sign};}
function addAspect(block,entry,{exact=false,orb=0}={}){
  const [a,b]=entry.bodies,rule=index.aspectRules.get(entry.aspect);
  const lon=(block.positions.planets[a].longitude+rule.angle+orb)%360;
  block.positions.planets[b]={longitude:lon,sign_index:Math.floor(lon/30)};
  block.activeInfluences.push({bodies:entry.bodies,aspectType:entry.aspect,startTime:block.startTime,endTime:block.endTime,priority:entry.bodies.includes("moon")?1:2,precision:"interpolated"});
  block.aspects.push({planetA:a,planetB:b,aspectType:entry.aspect,orb,applying:true});
  if(exact)block.events.push({type:"aspect",bodies:entry.bodies,angle:rule.angle,exactTime:block.startTime,utc:block.startTime,priority:2});
}
function assertResult(block,results){
  assert.equal(results.length,12);
  for(const p of results){
    assert.equal(p.startTime,block.startTime);assert.equal(p.endTime,block.endTime);
    assert.ok(p.groups.length&&p.groups.length<=3&&p.actions.length);
    assert.equal(new Set(p.allInfluences.map(i=>i.id)).size,p.allInfluences.length);
    const all=new Map(p.allInfluences.map(i=>[i.id,i]));
    const advice=p.periodAdvice;
    assert.ok(advice.meaning&&advice.guidance&&advice.hint&&advice.hint_label);
    assert.ok(![advice.meaning,advice.guidance,advice.hint].some(t=>t.includes("起きている時間なら")));
    assert.ok(advice.stars.length&&advice.actions.length&&advice.actions.length<=5);
    assert.ok(advice.influenceIds.includes(advice.anchorId));
    assert.ok(p.allInfluences.every(i=>Number.isFinite(i.continuityStrength)&&i.continuityStrength>=0&&i.continuityStrength<=1));
    assert.deepEqual(advice.stars,advice.influenceIds.map(id=>all.get(id).title));
    assert.equal(new Set(advice.actions.map(a=>a.id)).size,advice.actions.length);
    assert.equal(new Set(advice.influenceIds).size,advice.influenceIds.length);
    for(const influence of p.influences){
      if(requiredContext(influence))
        assert.ok(advice.influenceIds.includes(influence.id),"important visible influence retained");
    }
    for(const action of advice.actions){
     assert.ok(overallHintSupportsAction(advice.hint,action.id),action.id+" does not fit hint: "+advice.hint);
      assert.ok(index.actions.has(action.id)&&!blockedActionIds.has(action.id));
      assert.ok(action.evidenceIds.length);
      for(const id of action.evidenceIds){
        assert.ok(advice.influenceIds.includes(id));
        const source=all.get(id),entry=index.aspects.get(source.interpretationId)??index.states.get(source.interpretationId);
        assert.ok(entry.action_ids.includes(action.id));
        if(p.quiet)assert.ok(quietActionIds.has(action.id)&&entry.quiet_action_ids.includes(action.id)&&action.conditions.includes("quiet_if_awake"));
      }
    }
    for(const group of p.groups){
      assert.ok(group.guidance&&group.hint&&group.hint_label&&group.actions.length&&group.actions.length<=5);
      assert.ok(![group.guidance,group.hint].some(t=>t.includes("起きている時間なら")));
      for(const i of group.influences){assert.ok(i.title&&i.meaning&&all.has(i.id));}
      for(const a of group.actions){
        assert.ok(index.actions.has(a.id)&&!blockedActionIds.has(a.id));
        if(p.quiet)assert.ok(quietActionIds.has(a.id)&&a.conditions.includes("quiet_if_awake"));
        for(const id of a.evidenceIds){
          const source=all.get(id);assert.ok(source&&group.influenceIds.includes(id));
          const entry=index.aspects.get(source.interpretationId)??index.states.get(source.interpretationId);
          assert.ok(entry.action_ids.includes(a.id));if(p.quiet)assert.ok(entry.quiet_action_ids.includes(a.id));
        }
      }
    }
    if(block.vocActive)assert.ok(p.influences.some(i=>i.type==="voc"));
    for(const i of p.allInfluences){
      assert.ok(i.interpretationId&&i.evidence.houses.every(h=>h.house>=1&&h.house<=12));
      assert.ok(Number.isFinite(i.strength)&&i.strength>=0&&i.strength<=1);
      assert.ok(!("favorability" in i));
      if(i.linkedTo){assert.ok(all.has(i.linkedTo));assert.ok(!p.groups.some(g=>g.influenceIds.includes(i.id)));}
    }
  }
}
// Every interpretation has a constructible candidate, in a synthetic fixture;
// these are schema/selection tests, not real astronomical occurrence claims.
const covered=new Set();
for(const entry of index.aspects.values()){
  for(const quiet of [false,true]){
    const block=fixture({quiet});addAspect(block,entry);
    const p=buildTimetableBlock(block,configs,index);assertResult(block,p);
    assert.ok(p.every(r=>r.allInfluences.some(i=>i.interpretationId===entry.id)));
    const slow=entry.bodies.every(body=>["jupiter","saturn","uranus","neptune","pluto"].includes(body));
    if(slow){
      assert.ok(p.every(r=>r.allInfluences.find(i=>i.interpretationId===entry.id).background));
      assert.ok(p.every(r=>r.groups[0].influences.every(i=>i.interpretationId!==entry.id)));
      const exactBlock=fixture({quiet});addAspect(exactBlock,entry,{orb:0,exact:true});
      const exactResults=buildTimetableBlock(exactBlock,configs,index);assertResult(exactBlock,exactResults);
      assert.equal(exactBlock.events.length,1);
      assert.ok(exactResults.every(r=>r.influences.some(i=>i.interpretationId===entry.id&&i.evidence.exactEvents?.length===1&&!i.background)));
    }else assert.ok(p.every(r=>r.groups[0].influences.some(i=>i.interpretationId===entry.id)));
    covered.add(entry.id);
  }
}
for(const entry of index.states.values()){
  const m=entry.match;
  for(const quiet of [false,true]){
    const block=fixture({quiet});
    if(m.kind==="station"){block.retrograde[m.body]=m.retrograde;block.events.push({type:"station",body:m.body,retrograde:m.retrograde,utc:block.startTime,exactTime:block.startTime,priority:3});}
    else if(m.kind==="retrograde")block.retrograde[m.body]=true;
    else if(m.kind==="residence"||m.kind==="ingress"){
      const s=S.indexOf(m.sign);setPosition(block,m.body,s);
      if(m.kind==="ingress")block.events.push({type:"ingress",body:m.body,to_sign:s,from_sign:(s+11)%12,direction:1,utc:block.startTime,exactTime:block.startTime,priority:2});
    }else if(m.kind==="voc"){
      block.vocActive=true;block.activeVoc={start_utc:block.startTime,end_utc:block.endTime};
    }else if(m.kind==="voc_end")block.events.push({type:"voc_end",utc:block.startTime,exactTime:block.startTime,priority:2});
    const p=buildTimetableBlock(block,configs,index);assertResult(block,p);
    assert.ok(p.every(r=>r.allInfluences.some(i=>i.interpretationId===entry.id)));
    if(["station","ingress","voc","voc_end"].includes(m.kind))assert.ok(p.every(r=>r.influences.some(i=>i.interpretationId===entry.id)));
    covered.add(entry.id);
  }
}
assert.equal(covered.size,480);
// Concrete related example: Saturn retrograde review + Sun/Mars action.
const blend=fixture();setPosition(blend,"sun",5);setPosition(blend,"saturn",5);addAspect(blend,index.aspects.get("sun_mars:trine"));
blend.retrograde.saturn=true;
const candidates=personalizeCandidates(buildCandidates(blend,configs,index),blend,configs,index,0);
const main=candidates.find(c=>c.interpretationId==="sun_mars:trine");
const retro=candidates.find(c=>c.interpretationId==="retrograde:saturn");
// The different planets still combine through a concrete shared work topic
// and supported review + initiate method, not merely the same category.
assert.ok(findIntegration(main,retro,index,false));
assert.ok(buildTimetableBlock(blend,configs,index)[0].groups.some(g=>g.integration));
const off={...retro,evidence:{...retro.evidence,interval:{startTime:iso(day-hour),endTime:iso(day)}}};
assert.equal(findIntegration(main,off,index,false),null);
assert.equal(findIntegration(main,{...retro,topics:[]},index,false),null);
const example=fixture({quiet:true});addAspect(example,index.aspects.get("venus_mars:sextile"));
const ex=buildTimetableBlock(example,configs,index)[0];
assert.ok(!ex.actions.some(x=>["date","socializing"].includes(x.id)));
assert.ok(!ex.groups[0].hint.includes("起きている時間なら"));
const eventBlock=fixture();eventBlock.retrograde.saturn=true;eventBlock.events.push({type:"station",body:"saturn",retrograde:true,utc:eventBlock.startTime,exactTime:eventBlock.startTime,priority:3});
const p=buildTimetableBlock(eventBlock,configs,index)[0];
assert.equal(p.allInfluences.find(x=>x.interpretationId==="retrograde:saturn").linkedTo,p.influences.find(x=>x.type==="station").id);
const simultaneous=fixture();
simultaneous.events.push({type:"ingress",body:"moon",to_sign:1,from_sign:0,direction:1,utc:simultaneous.startTime,exactTime:simultaneous.startTime,priority:2},{type:"voc_end",utc:simultaneous.startTime,exactTime:simultaneous.startTime,priority:2});
const sim=buildTimetableBlock(simultaneous,configs,index)[0];
assert.ok(sim.influences.some(i=>i.type==="voc_end"));
assert.ok(sim.allInfluences.find(i=>i.type==="voc_end").linkedTo);
const change=fixture();
addAspect(change,index.aspects.get("sun_mars:trine"));
addAspect(change,index.aspects.get("moon_jupiter:square"));
const result=buildTimetableBlock(change,configs,index);
assert.ok(result.every(r=>r.allInfluences.some(i=>i.interpretationId==="sun_mars:trine")&&r.allInfluences.some(i=>i.interpretationId==="moon_jupiter:square")));
assert.ok(result.some(r=>r.influences.some(i=>i.interpretationId==="sun_mars:trine")&&r.influences.some(i=>i.interpretationId==="moon_jupiter:square")));
// An ordinary exact conjunction must not eject a relevant learning context.
const ongoing=fixture();
setPosition(ongoing,"sun",8);setPosition(ongoing,"mercury",8);setPosition(ongoing,"moon",0);
addAspect(ongoing,index.aspects.get("sun_jupiter:trine"));
addAspect(ongoing,index.aspects.get("moon_saturn:conjunction"),{orb:0.5});
ongoing.lunarThemeKey="moon:saturn:conjunction";
const exactOngoing=structuredClone(ongoing);
exactOngoing.events.push({id:"exact-moon-saturn",type:"aspect",bodies:["moon","saturn"],angle:0,exactTime:ongoing.startTime,utc:ongoing.startTime,priority:2});
const withoutExact=buildTimetableBlock(ongoing,configs,index)[0],withExact=buildTimetableBlock(exactOngoing,configs,index)[0];
for(const f of [withoutExact,withExact]){
  assert.equal(f.periodAdvice.ruleId,"learning-in-practice");
  assert.ok(isLunar(f.allInfluences.find(i=>i.id===f.periodAdvice.anchorId)));
  assert.deepEqual(f.periodAdvice.stars,["太陽と木星のトライン","水星の射手座滞在","月と土星のコンジャンクション"]);
}
assert.deepEqual(withoutExact.periodAdvice,withExact.periodAdvice);
assert.ok(withExact.allInfluences.some(i=>i.evidence.exactEvents?.some(e=>e.id==="exact-moon-saturn")));
assert.ok(!withExact.allInfluences.some(requiredBoundary));
const noScores=structuredClone(configs);
noScores.scoringRules.aspect_nature={};noScores.scoringRules.scoring.rating_bands=[];noScores.scoringRules.money_subcategory_weights={};
assert.deepEqual(buildTimetableBlock(change,noScores),result);
assert.deepEqual(buildTimetableBlock(change,configs),result);
assert.equal(quietHours({startTime:iso(day+5*hour),endTime:iso(day+7*hour)}),true);
// Connect the new generator to unchanged event/orb boundaries, including
// an exact transition and VOC crossing midnight, using a controlled fake store.
const start=day,end=day+24*hour,transition=day+8*hour;
const mockEvents=[{type:"station",body:"saturn",retrograde:true,utc:iso(transition)}];
const mockVoc=[{start_utc:iso(day-hour),end_utc:iso(day+6*hour)}];
const store={
 async prepare(){},
 events(a,b){return mockEvents.filter(e=>Date.parse(e.utc)>=a&&Date.parse(e.utc)<b);},
 voc(a,b){return mockVoc.filter(v=>Date.parse(v.start_utc)<b&&Date.parse(v.end_utc)>a);},
 calculatePositions(t){return {planets:Object.fromEntries(B.map((body,i)=>{const longitude=(((body==="mercury"?30:body==="venus"?45:15+i*29)+(body==="moon"?(t-day)/hour*0.5:0))%360+360)%360;return [body,{longitude,sign_index:Math.floor(longitude/30)}];}))};},
 retrograde(body,t){return body==="saturn"&&t>=transition;}
};
const schedule=await buildJsonSchedule(store,start,end,configs,{semanticProse:false});
const expected=buildTimeBlocks([...schedule.events,...schedule.adviceBoundaries,...[6,22].map(h=>({exactTime:iso(day+h*hour)})),...aspectWindows(store,start,end,configs).flatMap(w=>[{exactTime:w.startTime},{exactTime:w.endTime}])],{startTime:start,endTime:end,minimumBlockMinutes:0,mergeSimultaneousEvents:true});
assert.deepEqual(schedule.blocks.map(b=>[b.startTime,b.endTime]),expected.map(b=>[b.startTime,b.endTime]));
assert.ok(!("dailyPoints" in schedule));
assert.deepEqual(schedule.adviceBoundaries,lunarAdviceBoundaries(store,start,end,schedule.windows,configs));
assert.ok(schedule.adviceBoundaries.every(e=>e.editorial&&e.type==="lunar_advice_boundary"&&!schedule.events.some(x=>x.id===e.id)));
for(const [i,b] of schedule.blocks.entries()){
  assert.ok(!("fortuneData" in b));assertResult(b,b.timetable);
  const h=new Date(b.startTime).getHours();assert.ok(b.timetable.every(f=>f.quiet===(h<6||h>=22)));
  for(let s=0;s<12;s++){
    assert.equal(selectCurrentFortune(schedule,s,b.startTime),b.timetable[s]);
    if(i+1<schedule.blocks.length)assert.equal(selectCurrentFortune(schedule,s,b.endTime),schedule.blocks[i+1].timetable[s]);
  }
}
assert.equal(selectCurrentFortune(schedule,0,end),null);
console.log("PASS: 480 dictionary entries × day/night × 12 signs; malformed data, evidence, integration, quiet periods, exact transitions, boundaries and current/timetable identity");
// Shared renderer contract and local-time labels; this is not a visual test.
const {localDay,formatRange,renderFortune}=await import("../engine/fortune-page.js");
const local=localDay(new Date("2026-12-18T07:00:00+09:00"));
assert.equal(local.start.toISOString(),"2026-12-17T15:00:00.000Z");
assert.equal(local.end.toISOString(),"2026-12-18T15:00:00.000Z");
assert.equal(formatRange({startTime:"2026-12-18T14:00:00Z",endTime:local.end},local.end),"23:00〜24:00");
assert.equal(formatRange({startTime:"2026-12-18T01:00:00.000Z",endTime:"2026-12-18T01:00:00.020Z"},local.end),"10:00:00.000〜10:00:00.020");
class Element{
 constructor(tag){this.tag=tag;this.className="";this.children=[];this.dataset={};this.textContent="";}
 append(...children){this.children.push(...children);}
}
globalThis.document={createElement:tag=>new Element(tag)};
const first=schedule.blocks[0].timetable[0];
assert.deepEqual(renderFortune(first,schedule.endTime),renderFortune(selectCurrentFortune(schedule,0,first.startTime),schedule.endTime));
const card=renderFortune(first,schedule.endTime);
assert.equal(card.children.length,2,"one advice section per time block");
const section=card.children[1];
assert.deepEqual(section.children.filter(n=>n.className==="fortune-label").map(n=>n.textContent),
 ["運勢と過ごし方",first.periodAdvice.hint_label,"おすすめの行動"]);
const splitCard=renderFortune({...first,periodAdvice:{...first.periodAdvice,hint_label:"星の力を活かすヒント",hint:"考えをまとめてみましょう。",caution_hint:"条件を確認しましょう。"}},schedule.endTime);
const splitSection=splitCard.children[1];
assert.deepEqual(splitSection.children.filter(n=>n.className==="fortune-label").map(n=>n.textContent),
 ["運勢と過ごし方","星の力を活かすヒント","星と上手に付き合うヒント","おすすめの行動"]);
assert.deepEqual(splitSection.children.filter(n=>n.className==="fortune-hint").map(n=>n.textContent),
 ["考えをまとめてみましょう。","条件を確認しましょう。"]);
assert.equal(section.children.filter(n=>n.className==="fortune-guidance").length,1);
assert.equal(section.children.filter(n=>n.className==="action-list").length,1);
assert.equal(section.children.find(n=>n.className==="star-title").textContent,first.periodAdvice.stars.join("・"));
delete globalThis.document;
console.log("PASS: shared renderer, local day and exact display edge labels");

