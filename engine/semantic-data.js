// Lossless, source-backed semantic profiles. This is the data layer only;
// the v1 renderer does not yet consume these profiles for its advice.
const fail=message=>{throw Error("意味データ設定: "+message);};
const text=x=>typeof x==="string"&&x.trim().length>0;
const keysMatch=(x,allowed)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).every(k=>allowed.includes(k));
const facetId=(id,key)=>id+"#"+key;
const allowedFields={meaning:"explanation",guidance:"tendency",hint:"application",quiet_hint:"quiet-application"};
const ref=(entry,field)=>({interpretation_id:entry.id,field,facet_id:facetId(entry.id,allowedFields[field])});

function symbol(map,id,kind){
  const item=map.get(id);
  if(!item||!text(item.principle))fail("象徴の参照 "+kind+":"+id);
  return {kind,id,name:item.name,principle:item.principle,source:{config:kind==="body"?"planets.json":"signs.json",id,field:"principle"}};
}

export function compileSemanticProfiles(config,index,blockedActionIds){
  const d=config.semanticAnnotations;
  if(d?.schema_version!==1||!Array.isArray(d.concepts)||!Array.isArray(d.entries)||!Array.isArray(d.application_candidates))fail("形式");
  const concepts=new Map(),annotations=new Map(),candidates=new Map(),profiles=new Map();
  const sourceEntries=new Map([...index.aspects,...index.states]);
  for(const c of d.concepts){
    if(!keysMatch(c,["id","label","definition"])||!text(c.id)||!text(c.label)||!text(c.definition)||concepts.has(c.id))fail("概念ID "+c?.id);
    concepts.set(c.id,c);
  }
  for(const a of d.entries){
    if(!keysMatch(a,["id","anchors"])||!sourceEntries.has(a.id)||annotations.has(a.id)||!Array.isArray(a.anchors)||!a.anchors.length)fail("注釈ID "+a?.id);
    annotations.set(a.id,a.anchors);
  }
  for(const e of sourceEntries.values()){
    const sourceFile=e.aspect?"aspect-interpretations.json":"state-interpretations.json";
    const placement=e.aspect?{kind:"aspect",bodies:[...e.bodies],aspect:e.aspect}:{...e.match};
    const bodies=e.aspect?e.bodies:e.match.body?[e.match.body]:["moon"];
    const symbols=bodies.map(b=>symbol(index.planets,b,"body"));
    if(e.match?.sign)symbols.push(symbol(index.signs,e.match.sign,"sign"));
    const explanation={id:facetId(e.id,"explanation"),role:"explanation",text:e.meaning,source:ref(e,"meaning")};
    const tendency={id:facetId(e.id,"tendency"),role:"tendency",text:e.guidance,source:ref(e,"guidance"),priority:"primary"};
    // The exact authored hint is retained, including any positive suggestion
    // accompanying caution. A caution label alone is not an invented risk.
    const attention=e.hint_label==="星と上手に付き合うヒント";
    const application={id:facetId(e.id,"application"),role:attention?"application_with_caution":"application",text:e.hint,source:ref(e,"hint")};
    const quietApplication=e.quiet_hint===undefined?null:{id:facetId(e.id,"quiet-application"),role:"quiet_application",text:e.quiet_hint,source:ref(e,"quiet_hint")};
    const a=e.aspect?index.aspectRules.get(e.aspect):null;
    const relation=a?{id:a.id,kind:"aspect",principle:a.principle,source:{config:"aspects.json",id:a.id,field:"principle"},explanation_id:explanation.id}:
      {id:placement.kind==="station"?placement.retrograde?"station_retrograde":"station_direct":placement.kind,kind:"state",explanation_id:explanation.id};
    if(a&&!text(a.principle))fail("配置の性質 "+e.id);
    const anchors=[],anchorKeys=new Set(Object.values(allowedFields));
    for(const x of annotations.get(e.id)??[]){
      if(!keysMatch(x,["id","concept","field","quote","priority"])||!text(x.id)||anchorKeys.has(x.id)||!concepts.has(x.concept)||
        !Object.hasOwn(allowedFields,x.field)||!text(x.quote)||!text(e[x.field])||!["primary","support","condition"].includes(x.priority))fail("意味要素 "+e.id+":"+x?.id);
      const offset=e[x.field].indexOf(x.quote);
      if(offset<0||offset!==e[x.field].lastIndexOf(x.quote))fail("意味要素の根拠が不明確または変更済み "+e.id+":"+x.id);
      if(x.priority==="primary"&&x.field!=="guidance")fail("主要傾向は元の過ごし方に基づく "+e.id+":"+x.id);
      if(x.priority==="condition"&&x.field!=="guidance"&&x.field!=="hint")fail("注意条件の根拠 "+e.id+":"+x.id);
      anchorKeys.add(x.id);
      anchors.push({id:facetId(e.id,x.id),concept_id:x.concept,concept_label:concepts.get(x.concept).label,priority:x.priority,text:x.quote,
        source:{...ref(e,x.field),start:offset,end:offset+x.quote.length}});
    }
    if(anchors.length&&!anchors.some(x=>x.priority==="primary"))fail("主要傾向の注釈不足 "+e.id);
    profiles.set(e.id,{
      id:e.id,source_file:sourceFile,placement,symbols,relation,
      facets:{explanation,tendency,application,quiet_application:quietApplication},
      attention:{required:attention,label:e.hint_label,facet_id:attention?application.id:null},
      anchors,annotation_status:anchors.length?"anchored_examples":"source_preserved",
      // Old directions are search/selection aids, not equivalent to meaning.
      legacy_tags:{themes:[...e.theme_ids],directions:[...e.direction_ids]},
      action_candidates:e.action_ids.map(id=>({id,quiet_allowed:e.quiet_action_ids.includes(id),source_facet_ids:[tendency.id,application.id],
        // Being in the old catalog is not proof that this action is an exact
        // semantic fit. Future integration must check the actual hint.
        status:"legacy_candidate"})),
      application_candidates:[]
    });
  }
  for(const x of d.application_candidates){
    const profile=profiles.get(x?.interpretation_id),action=index.actions.get(x?.action_id);
    if(!keysMatch(x,["interpretation_id","action_id","category","basis","application","quiet_policy"])||!profile||!action||
       blockedActionIds.has(action.id)||!action.categories.includes(x.category)||!text(x.application)||
       !["day_only","quiet_internal_possible"].includes(x.quiet_policy)||!Array.isArray(x.basis)||!x.basis.length||new Set(x.basis).size!==x.basis.length)fail("行動の応用候補 "+x?.interpretation_id+":"+x?.action_id);
    const ids=new Set(profile.anchors.map(a=>a.id));
    const basis=x.basis.map(key=>facetId(profile.id,key));
    if(basis.some(id=>!ids.has(id)))fail("行動の応用根拠 "+x.interpretation_id+":"+action.id);
    const key=[profile.id,action.id,x.category].join("|");
    if(candidates.has(key))fail("応用候補の重複 "+key);
    candidates.set(key,true);
    // A quiet candidate is not permission to recommend it: the later text
    // layer must confirm the application and time against the real hint.
    profile.application_candidates.push({id:action.id,category:x.category,source_facet_ids:basis,application:x.application,
      quiet_policy:x.quiet_policy,status:"pending_application_review"});
  }
  return {profiles,concepts};
}
