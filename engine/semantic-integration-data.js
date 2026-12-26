// Reviewed relationships are specific interpretations, not matches on old tags.
// A change to any original source invalidates the review until rechecked.
import {topics} from "./fortune-candidates.js";
const fail=message=>{throw Error("意味統合設定: "+message);};
const text=x=>typeof x==="string"&&x.trim().length>0;
const uniqueList=x=>Array.isArray(x)&&new Set(x).size===x.length;
export function compileSemanticIntegration(config,profiles,concepts,categories){
  const policy=config?.policy;
  if(config?.schema_version!==1||config.status!=="reviewed_relations_preview"||
    policy?.unreviewed!=="single_source_or_essential_context"||policy?.source_basis!=="full_exact_text"||
    policy?.transitive_merge!==false||policy?.category_application!=="not_final_copy"||
    !Array.isArray(config.rules)||!config.rules.length)fail("形式と方針");
  const rules=new Map(),byProfile=new Map(),seen=new Set(),categoryIds=new Set(categories.map(c=>c.id));
  for(const r of config.rules){
    if(!text(r.id)||rules.has(r.id)||!["common","complement","adjust","separate"].includes(r.mode)||
      !uniqueList(r.categories)||!r.categories.length||r.categories.some(c=>!categoryIds.has(c))||
      !Object.hasOwn(topics,r.topic)||!text(r.reason)||!uniqueList(r.shared_concepts)||
      !Array.isArray(r.members)||r.members.length<2||r.members.length>3)fail("ルール "+r?.id);
    const fallbackCategories=r.fallback_categories??[];
    if(!uniqueList(fallbackCategories)||fallbackCategories.some(c=>!r.categories.includes(c))||
      (r.mode==="separate"&&fallbackCategories.length))fail("補完対象カテゴリー "+r.id);
    const members=r.members.map(m=>{
      const p=profiles.get(m.id);
      if(!p||!m.basis||m.basis.meaning!==p.facets.explanation.text||
        m.basis.guidance!==p.facets.tendency.text||m.basis.hint!==p.facets.application.text)fail("元文が変更済みまたは不明 "+r.id+":"+m.id);
      if(!uniqueList(m.anchors)||m.anchors.some(a=>!p.anchors.some(x=>x.id===m.id+"#"+a))||
        p.anchors.some(a=>["primary","condition"].includes(a.priority)&&!m.anchors.includes(a.id.slice(m.id.length+1))))fail("意味要素の欠落 "+r.id+":"+m.id);
      return p;
    });
    const ids=members.map(p=>p.id);
    // Background fallbacks are directional: an aspect plus one explicitly
    // reviewed state of a participating planet, not an independent state pair.
    if(fallbackCategories.length&&members.some(p=>["residence","retrograde"].includes(p.placement.kind))){
      const [aspect,state]=members;
      if(members.length!==2||aspect.placement.kind!=="aspect"||
        !["residence","retrograde"].includes(state.placement.kind)||
        !aspect.placement.bodies.includes(state.placement.body))fail("背景配置の補完 "+r.id);
    }
    if(!uniqueList(ids))fail("解釈重複 "+r.id);
    // VOC can be paired only with an explicitly reviewed, non-lunar aspect.
    // Neither a background planet nor an exact milestone is inferred here.
    const vocCompanion=ids.includes("voc")&&members.find(p=>p.id!=="voc");
    const companionAttention=!!vocCompanion&&(vocCompanion.attention.required||vocCompanion.anchors.some(a=>a.priority==="condition"));
    // A companion carrying its own caution needs an explicit per-rule review.
    // It may only fill an unintegrated category; both sources' condition IDs
    // are retained by the plan and the prose compiler requires separate caution.
    if(r.voc_single_only!==undefined&&(r.voc_single_only!==true||!vocCompanion||
      r.categories.some(c=>!fallbackCategories.includes(c))))fail("VOC単独の補完 "+r.id);
    if(r.voc_review_wave!==undefined&&(r.voc_single_only!==true||
      !Number.isSafeInteger(r.voc_review_wave)||r.voc_review_wave<1))fail("VOC補完のレビュー順 "+r.id);
    if(r.voc_companion_attention_reviewed!==undefined&&
      (r.voc_companion_attention_reviewed!==true||!companionAttention||
        r.voc_single_only!==true))fail("VOCの個別注意レビュー "+r.id);
    if(ids.includes("voc")&&(r.mode!=="adjust"||members.length!==2||
      members.filter(p=>p.id!=="voc").some(p=>p.placement.kind!=="aspect"||
        p.placement.bodies.includes("moon"))||
      (companionAttention&&r.voc_companion_attention_reviewed!==true)))fail("VOCの組み合わせ "+r.id);
    const caution=members.some(p=>p.attention.required||p.anchors.some(a=>a.priority==="condition"));
    if((caution&&!["adjust","separate"].includes(r.mode))||(!caution&&r.mode==="adjust"))fail("注意条件 "+r.id);
    if(r.mode!=="common"&&r.shared_concepts.length)fail("共通概念は共通ルールのみ "+r.id);
    if(r.shared_concepts.some(id=>!concepts.has(id)||members.some(p=>!p.anchors.some(a=>a.concept_id===id))))fail("共通概念の根拠 "+r.id);
    for(const category of r.categories){
      const key=[category,...ids.slice().sort()].join("|");
      if(seen.has(key))fail("組み合わせ重複 "+key);
      seen.add(key);
    }
    const rule={id:r.id,mode:r.mode,categories:[...r.categories],fallback_categories:[...fallbackCategories],topic:r.topic,reason:r.reason,shared_concepts:[...r.shared_concepts],member_ids:ids,voc_single_only:r.voc_single_only===true,voc_review_wave:r.voc_review_wave??0};
    rules.set(rule.id,rule);
    for(const id of ids){
      if(!byProfile.has(id))byProfile.set(id,[]);
      byProfile.get(id).push(rule);
    }
  }
  return {rules,byProfile};
}
