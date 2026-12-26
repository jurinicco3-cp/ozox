// Stage 5: an evidence plan for the later prose layer, not display advice.
// Keep the existing category-specific anchor selection. Review exact
// simultaneous interpretations, never infer a new relationship from tags.
import {compatibleTime} from "./fortune-candidates.js";
import {requiredContext,lunarThemeMinimum} from "./period-advice.js";
const strong=c=>c.type!=="aspect"||c.continuityStrength>=lunarThemeMinimum;
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
function source(c,index,role){
  const p=index.semanticProfiles.get(c.interpretationId);
  if(!p)throw Error("意味統合: 不明な解釈 "+c.interpretationId);
  return {id:c.id,interpretationId:p.id,role,
    facet_ids:[p.facets.explanation.id,p.facets.tendency.id,p.facets.application.id],
    quiet_facet_id:p.facets.quiet_application?.id??null,
    anchor_ids:p.anchors.map(a=>a.id),
    required_anchor_ids:p.anchors.filter(a=>a.priority!=="support").map(a=>a.id),
    attention:p.attention.required,
    condition_ids:[...(p.attention.required?[p.facets.application.id]:[]),...p.anchors.filter(a=>a.priority==="condition").map(a=>a.id)]};
}
export function buildSemanticPlan(fortune,category,index){
  const all=fortune.allInfluences,primary=all.find(c=>c.id===fortune.periodAdvice.anchorId);
  if(!primary)throw Error("意味統合: 主となる星が不明");
  const active=new Map(all.filter(c=>!c.linkedTo).map(c=>[c.interpretationId,c]));
  const rules=index.semanticIntegration.byProfile.get(primary.interpretationId)??[];
  const applicable=rules.filter(r=>r.categories.includes(category));
  const selectedIds=new Set(fortune.periodAdvice.influenceIds);
  const eligible=[];
  const vocPrimary=primary.type==="voc";
  // During a distinct milestone, retain its separately reviewed presentation.
  const vocPairAllowed=vocPrimary&&!all.some(c=>c.id!==primary.id&&requiredContext(c));
  if(!primary.linkedTo&&(!requiredContext(primary)||vocPairAllowed)&&strong(primary)){
    for(const r of applicable){
      if(r.mode==="separate")continue;
      const members=r.member_ids.map(id=>active.get(id));
      if(members.some(c=>!c||!strong(c)||(requiredContext(c)&&!(vocPairAllowed&&c.id===primary.id))))continue;
      if(vocPrimary&&(!r.member_ids.includes("voc")||members.some(c=>c!==primary&&
        (c.type!=="aspect"||c.evidence.bodies.includes("moon")))))continue;
      if(members.some((c,i)=>members.slice(i+1).some(d=>!compatibleTime(c,d))))continue;
      // Newly reviewed fallback applications fill previously unintegrated
      // periods. They never supersede an eligible established rule or a
      // separately required milestone/context.
      const fallback=r.fallback_categories.includes(category);
      // A reviewed long-duration background may contextualize an aspect,
      // but it must not become a new short-term primary or replace a
      // previously reviewed aspect/aspect fallback.
      const backgroundFallback=fallback&&members.some(c=>["residence","retrograde"].includes(c.type));
      if(backgroundFallback&&(primary.type!=="aspect"||members.some(c=>c!==primary&&
        (!["residence","retrograde"].includes(c.type)||!c.background))))continue;
      // A reviewed lunar residence qualifies the SAME Moon in the already
      // selected lunar aspect. It is not an independent money influence:
      // the Moon has no standalone money weight in the current dictionary.
      // Permit that explicitly reviewed context only when the aspect itself
      // has positive category relevance. Do not relax gates for other states.
      const companionRelevant=c=>(c.categoryRelevance?.[category]??1)>0||
        (backgroundFallback&&c.type==="residence"&&c.evidence.bodies.length===1&&
          c.evidence.bodies[0]==="moon"&&primary.evidence.bodies.includes("moon")&&
          (primary.categoryRelevance?.[category]??0)>0);
      if(fallback&&(all.some(c=>c.id!==primary.id&&requiredContext(c))||
        members.some(c=>c.id!==primary.id&&!companionRelevant(c))))continue;
      // A reviewed decision to keep two meanings separate cannot be bypassed
      // via a third member. All integrations must be explicitly reviewed.
      if(members.some(c=>(index.semanticIntegration.byProfile.get(c.interpretationId)??[]).some(s=>
        s.mode==="separate"&&s.categories.includes(category)&&s.member_ids.every(id=>r.member_ids.includes(id)))))continue;
      // For VOC alone, select one relevant, reviewed companion; use the
      // existing sign/category relevance and continuous strength, not a luck score.
      const companion=members.find(c=>c!==primary);
      const relevance=vocPrimary?(companion.categoryRelevance?.[category]??1)*companion.continuityStrength:0;
      if(vocPrimary&&relevance<=0)continue;
      eligible.push({rule:r,members,relevance,fallback,backgroundFallback,legacyOverlap:members.filter(c=>selectedIds.has(c.id)).length});
    }
  }
  // Prioritize an explicit adjustment of conflicting tendencies, then an
  // explicitly reviewed fuller combination, then the existing selection.
  // Never transitively merge separate pair rules.
  // A newly reviewed VOC single-only pair must not supersede even an
  // already eligible fallback rule; fill only periods previously single.
  // Later explicit review waves cannot displace an earlier VOC fallback.
  eligible.sort((a,b)=>Number(a.rule.voc_single_only)-Number(b.rule.voc_single_only)||a.rule.voc_review_wave-b.rule.voc_review_wave||Number(a.fallback)-Number(b.fallback)||Number(a.backgroundFallback)-Number(b.backgroundFallback)||(b.rule.mode==="adjust")-(a.rule.mode==="adjust")||
    b.members.length-a.members.length||b.relevance-a.relevance||b.legacyOverlap-a.legacyOverlap||byId(a.rule,b.rule));
  const chosen=eligible[0];
  const sources=[source(primary,index,"primary"),...(chosen?.members??[]).filter(c=>c.id!==primary.id).map(c=>source(c,index,"integrated"))];
  const included=new Set(sources.map(s=>s.id));
  // Essential transitions and rare exact events remain distinct. A linked
  // VOC ending is a real additional event; linked residence/retrograde are
  // duplicate state context, not an independent reason to change the advice.
  for(const c of all.filter(c=>requiredContext(c)&&!included.has(c.id))){
    sources.push(source(c,index,"context"));included.add(c.id);
  }
  const omitted=all.filter(c=>!included.has(c.id)).map(c=>{
    const related=rules.filter(r=>r.member_ids.includes(c.interpretationId));
    return {id:c.id,interpretationId:c.interpretationId,reason:c.linkedTo?"linked_state":
      !strong(c)?"below_strength":
      related.some(r=>r.mode==="separate"&&r.categories.includes(category))?"reviewed_separate":
      related.some(r=>r.categories.includes(category))?"reviewed_not_selected":
      related.length?"category_not_reviewed":"not_reviewed"};
  });
  // Candidates must still match the actual prose and time in stage 6.
  const action_candidates=sources.filter(s=>s.role!=="context").flatMap(s=>{
    const p=index.semanticProfiles.get(s.interpretationId);
    const legacy=p.action_candidates.filter(a=>index.actions.get(a.id).categories.includes(category)&&(!fortune.quiet||a.quiet_allowed));
    const proposed=p.application_candidates.filter(a=>a.category===category&&(!fortune.quiet||a.quiet_policy==="quiet_internal_possible"));
    return [...legacy,...proposed].map(a=>({...a,source_id:s.id}));
  });
  return {category,mode:chosen?.rule.mode??"single",rule_id:chosen?.rule.id??null,
    topic:chosen?.rule.topic??null,reason:chosen?.rule.reason??null,shared_concepts:chosen?.rule.shared_concepts??[],
    primary_id:primary.id,sources,omitted,action_candidates,
    required_conditions:sources.flatMap(s=>s.condition_ids.map(id=>({source_id:s.id,facet_or_anchor_id:id})))};
}
