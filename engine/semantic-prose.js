import {compatibleTime} from "./fortune-candidates.js";

// Source-backed prose. Never replace a placement's meaning with a direction
// label. The single-source tendency is verbatim; every synthesis is reviewed
// against the exact source texts in semantic-integration.json.
const positive="星の力を活かすヒント",caution="星と上手に付き合うヒント";
const impactLabelIds=new Set(["chance","caution","change","review"]);
const text=x=>typeof x==="string"&&x.trim().length>0;
const fail=m=>{throw Error("意味文章設定: "+m);};
const uniq=xs=>[...new Set(xs)];
const split=s=>s.split(" ");
const quietExtra={
  overall:split("task"),
  love:split("personal_time"),
  work:split("task administration handover interview_preparation job_listing_search resume_writing"),
  money:split("payment_review repayment_review investment_learning")
};
export const semanticQuietAllowed=(id,category,quietIds)=>
  (quietIds.has(id)||quietExtra[category].includes(id))&&
  !(category==="love"&&["hobby","consultation","discussion"].includes(id))&&
  !(category==="money"&&["hobby","dining_out","leisure"].includes(id));
// Literal cues are only used to establish that the original hint actually
// contains the proposed action, never to invent a planetary interpretation.
const actionCues={
  hobby:/趣味|好きなこと|好きな活動|好きなもの|好きな分野|楽しみ|楽しめること|楽しめる時間/,
  creation:/創作|作品|形にして|作品づくり/,
  reading:/本を|本に|本や|本の|本など|本、|読書|読んだ内容|読む|読んで/,
  outing:/出かけ|外出/,travel:/旅行/,walk:/散歩/,study:/勉強|学ぶ|学んだり|学びや準備|知識を深め/,
  review:/復習/,research:/調べ|情報を集|情報収集|情報源を探|情報を探|情報や学習方法/,skill:/練習|技術|スキル|身につけ/,
  housework:/家事/,cleaning:/掃除/,tidying:/片づけ|片付け|整理整頓/,cooking:/料理/,
  redecorating:/模様替え/,decluttering:/必要なものと|必要のなく|持ち物を見直|手放/,
  beauty:/美容|身だしなみ/,fashion:/服|ファッション/,self_improvement:/自分磨き/,
  exercise:/体を動か|運動/,stretch:/ストレッチ|体を伸ば/,break:/休憩|体を休/,
  sleep:/睡眠|眠/,bath:/入浴|お風呂/,relaxation:/心地よ|リラックス|ほっと|気持ちをゆる|くつろげ|落ち着ける時間|気持ちにゆとり/,
  self_care:/セルフケア|自分をいたわ|落ち着ける場所/,self_analysis:/自分が何|自分の希望|得意なこと|自己分析/,
  reflection:/振り返|思い返|気持ちを見つめ|気持ちを整理|感じたか|何に価値を感じ|役立つものと|理由や背景を比べ|変えたいことと残したい|気持ちを書き留め/,
  self_expression:/文章|言葉に|自分の言葉|表現|書き留め|伝えたい気持ちをメモ|表現したい内容/,
  ideation:/アイデア|発想|案を考|工夫を考|浮かんだ案|思い浮かんだ/,planning_concept:/企画/,
  planning:/予定|順番|順序|計画|約束|優先したい|何を優先|優先する課題|取り組むかを決め|手順に分け|試す手順|目的や条件をまとめ|変えたいことと残したい|できることと協力/,preparation:/準備|備えて/,goal_setting:/目標/,
  challenge:/試して|挑戦|新しいことに取り組/,
  gift:/プレゼント|贈り物/,phone:/電話/,line:/LINE/,meal:/食事/,
  socializing:/交流/,consultation:/相談|話を聞いてもら|信頼できる人に話/,
  discussion:/話し合|相手の話|お互いの考え/,
  task:/作業|仕事を進|業務|課題/,documents:/書類/,checking:/確認|確かめ|読み返|見直し|条件をまとめ|比べたいことをまとめ|役立つものと/,
  shopping:/買い物を楽し|買い物に出かけ/,social_media_posting:/SNSで発信|SNSに投稿/,
  dating_search:/恋活/,marriage_search:/婚活/,approach:/誘って|誘い|声をかけ/,
  confession:/告白/,date:/デートを楽し|デートや趣味を楽し|デートや好きな趣味を楽し|デートや食事を楽し/,
  affection:/感謝の気持ちを伝|気持ちを伝|優しい言葉.*伝/,
  physical_affection:/お互い.*スキンシップを楽し/,
  conversation:/会話|耳を傾け|話を聞|感じ方を聞|話題にして/,
  personal_time:/一人で|一人の時間/,
  first_meeting:/初めて会う人と|初めて会う人との会話/,
  training:/練習|研修/,coordination:/打ち合わせ(?:では|や会議では|やプレゼンで)/,meeting:/会議(?:や面接)?では/,
  negotiation:/交渉/,individual_meeting:/面談/,presentation:/プレゼン/,
  proposal:/提案/,sales:/営業/,report:/報告/,materials:/資料/,
  administration:/事務作業/,process_improvement:/業務.*改善|作業.*改善|手順.*工夫|手順を見直|仕事.*工夫|工夫.*試|進めやすく|業務.*整え|作業環境.*工夫|小さな工夫|方法を試|新しい方法.*試|原因を調べ|業務を見直|業務.*見直|作業の仕方.*手順/,
  collaboration:/共同作業/,instruction:/指導/,handover:/引き継ぎ/,networking:/交流|人脈/,
  job_change:/転職活動/,job_search:/就職.*活動/,interview:/面接では/,
  career_planning:/働き方|キャリア/,interview_preparation:/面接.*メモ|面接.*準備/,
  job_listing_search:/求人を検索/,resume_writing:/履歴書.*まとめ/,
  budget:/予算/,household_finance:/家計.*管理|家計.*方法/,household_ledger:/家計簿/,
  price_comparison:/価格|費用を比べ/,cashflow_review:/収支/,fixed_cost_review:/固定費/,
  insurance_review:/保険/,financial_planning:/資金計画/,payment_review:/支払い予定|支払いや家計の予定/,
  repayment_review:/返済予定/,investment_learning:/資産運用.*勉強/,dining_out:/外食|食事を楽し|味わったり/,
  leisure:/レジャー/,sale_review:/売却.*検討/,cancellation_review:/解約.*検討/
};
export const semanticHintSupportsAction=(hint,id)=>!!actionCues[id]?.test(hint);
const forbidden=/起きている時間なら|のもおすすめです。|必ず成功|絶対にうまく/;
const norm=s=>s.replace(/するのもおすすめです。/g,"してみましょう。").replace(/のもおすすめです。/g,"のもよさそうです。");
export function compileSemanticProse(config,profiles,integration,actions,blocked,quietIds,planets){
  if(![1,2].includes(config?.schema_version)||!config.integrations||!Array.isArray(config.single_recipes)||!config.single_overrides)fail("形式");
  const categories=["overall","love","work","money"];
  // The canonical user-facing symbol is defined once in planets.json.
  const symbolText=Object.fromEntries([...planets].map(([id,p])=>[id,p.display_symbol+"を象徴する"+p.name]));

  const checkApplication=(a,category,label,allowReviewedVariants=false,cautionPolicy="none",allowImpactLabels=false,allowCompanion=false,allowEvidence=false)=>{
    for(const key of ["guidance","focus"])if(a?.[key]!==undefined&&(!text(a[key])||forbidden.test(a[key])))fail(label+" "+key);
    // A reviewed lifestyle-specific bundle contains a purpose and guidance
    // alongside the hint and actions in BOTH variants. Unreviewed records
    // retain the original common guidance until individually reviewed.
    const variants=[a?.day,a?.quiet];
    // Two headings are permitted only for a reviewed adjustment. The
    // condition is deliberately the same in daytime and quiet time.
    if(variants.some(v=>v?.caution!==undefined)||cautionPolicy==="required"){
      if(cautionPolicy==="none"||variants.some(v=>!text(v?.caution)||forbidden.test(v.caution)||v.caution===v.hint)||
        a.day.caution!==a.quiet.caution)fail(label+" 独立した注意");
    }
    if(variants.some(v=>v?.companion!==undefined)){
      if(!allowCompanion||cautionPolicy!=="none"||variants.some(v=>!text(v?.companion)||forbidden.test(v.companion)||v.companion===v.hint))fail(label+" 補足ヒント");
    }
    const reviewed=variants.some(p=>p?.purpose!==undefined||p?.guidance!==undefined);
    if(reviewed&&(!allowReviewedVariants||config.schema_version!==2||variants.some(p=>
      !text(p?.purpose)||!text(p?.guidance)||forbidden.test(p.purpose+p.guidance)||p.guidance===p.hint)))fail(label+" 昼夜別の過ごし方・目的");
    for(const key of ["day","quiet"]){
      const p=a?.[key];
      if(!text(p?.hint)||forbidden.test(p.hint)||!Array.isArray(p.actions)||!p.actions.length||uniq(p.actions).length!==p.actions.length||p.actions.length>4)fail(label+" "+key+" 文章・行動");
      // Explicit category/variant review only. No label inferred from
      // aspect type, importance, generic caution or suggested action tags.
      if(p.impact_labels!==undefined&&(!allowImpactLabels||!Array.isArray(p.impact_labels)||
        p.impact_labels.length>2||uniq(p.impact_labels).length!==p.impact_labels.length||
        p.impact_labels.some(id=>!impactLabelIds.has(id))||
        (p.impact_labels.includes("caution")&&!text(p.caution))||
        (p.impact_labels.includes("chance")&&!p.actions.length)))fail(label+" "+key+" 影響ラベル");
      const evidence=p.action_evidence??[];
      if(!Array.isArray(evidence)||(!allowEvidence&&p.action_evidence!==undefined)||uniq(evidence.map(e=>e?.[0])).length!==evidence.length||evidence.some(e=>!Array.isArray(e)||e.length!==3||!p.actions.includes(e[0])||!["hint","caution","companion"].includes(e[1])||!text(e[2])||!p[e[1]]?.includes(e[2])))fail(label+" 行動の根拠");
      for(const id of p.actions)if(!actions.get(id)?.categories.includes(category)||blocked.has(id)||
        (key==="quiet"&&!semanticQuietAllowed(id,category,quietIds))||(!semanticHintSupportsAction(p.hint,id)&&!evidence.some(e=>e[0]===id)))fail(label+" "+key+" 行動 "+id+" / "+p.hint);
    }
  };
  const integrations=new Map();
  for(const rule of integration.rules.values()){
    const p=config.integrations[rule.id];
    if(rule.mode==="separate"){if(p)fail("別扱いの文章 "+rule.id);continue;}
    if(!text(p?.guidance)||forbidden.test(p.guidance)||!p.applications||
      Object.keys(p.applications).sort().join()!==rule.categories.slice().sort().join())fail("統合文章 "+rule.id);
    // Optional editorial explanation for the exact reviewed integration.
    // The original meaning of each member is still checked by the rule's
    // full source basis. No explanation is inferred for other combinations.
    if(p.reviewed_explanation!==undefined){
      const e=p.reviewed_explanation;
      const symbols=rule.member_ids.flatMap(id=>profiles.get(id).symbols);
      if(!e||!Array.isArray(e.interpretation_ids)||
        e.interpretation_ids.length!==rule.member_ids.length||
        e.interpretation_ids.some((id,i)=>id!==rule.member_ids[i])||
        !text(e.text)||forbidden.test(e.text)||symbols.some(symbol=>!e.text.includes(symbol.name))||
        [...new Set(symbols.filter(s=>s.kind==="body").map(s=>s.id))].some(id=>e.text.split(symbolText[id]).length!==2))
        fail("統合説明の根拠 "+rule.id);
    }
    // VOC is always shown with separate practical advice and caution.
    // Every other adjustment must now carry an explicit, reviewed choice:
    // keep the source-backed guidance together, or separate a distinct caution.
    const vocRule=rule.member_ids.includes("voc");
    const nonVocAdjustment=rule.mode==="adjust"&&!vocRule;
    if(nonVocAdjustment?!["split","combined"].includes(p.caution_policy):p.caution_policy!==undefined)
      fail(rule.id+" 注意点の表示方針");
    const cautionPolicy=vocRule||p.caution_policy==="split"?"required":"none";
    for(const category of rule.categories){
      checkApplication(p.applications[category],category,rule.id+":"+category,rule.mode!=="adjust",cautionPolicy,true,true,true);
      if(category!=="overall"&&!text(p.applications[category].guidance))fail(rule.id+" カテゴリー別傾向 "+category);
    }
    integrations.set(rule.id,p);
  }
  if(Object.keys(config.integrations).length!==integrations.size)fail("未登録の統合文章");
  const recipes=[],seen=new Set();
  for(const r of config.single_recipes){
    if(!text(r.id)||seen.has(r.id)||!Array.isArray(r.cues)||!r.cues.length||r.cues.some(x=>!text(x))||
      !Array.isArray(r.source_actions)||!r.source_actions.length||r.source_actions.some(id=>!actions.has(id))||!r.applications)fail("応用ルール "+r.id);
    seen.add(r.id);
    for(const [category,a] of Object.entries(r.applications)){
      if(!categories.includes(category))fail("カテゴリー "+category);
      checkApplication(a,category,r.id+":"+category);
    }
    recipes.push(r);
  }
  const overrides=new Map();
  for(const [id,v] of Object.entries(config.single_overrides)){
    const p=profiles.get(id);
    if(!p||v.basis?.guidance!==p.facets.tendency.text||v.basis?.hint!==p.facets.application.text||
      !v.applications||!Object.keys(v.applications).length)fail("個別応用の元文変更 "+id);
    // A single source with an explicitly reviewed independent caution may
    // also show constructive action separately, not just VOC. Do not
    // synthesize a caution for an unreviewed or positive-only source.
    const needsAttention=p.attention.required||p.anchors.some(x=>x.priority==="condition");
    if(v.caution_policy!==undefined&&(v.caution_policy!=="split"||!needsAttention))fail("個別応用の注意点の表示方針 "+id);
    if(v.caution_policy==="split"&&Object.keys(v.applications).length!==categories.length)fail("個別応用の注意点のカテゴリー "+id);
    for(const [category,a] of Object.entries(v.applications)){
      if(!categories.includes(category))fail("カテゴリー "+category);
      if(a.primary_only!==undefined&&a.primary_only!==true)fail("個別応用の主軸限定 "+id+":"+category);
      checkApplication(a,category,id+":"+category,!needsAttention,id==="voc"||v.caution_policy==="split"?"required":"none",true);
    }
    overrides.set(id,v.applications);
  }
  // A milestone may be presented as a note only after its original
  // meaning and its redundant practical advice have been reviewed together.
  const milestones=[],milestoneIds=new Set();
  if(!Array.isArray(config.milestone_notes))fail("節目補足の形式");
  for(const r of config.milestone_notes){
    const base=profiles.get(r.base_id),event=profiles.get(r.event_id);
    if(!text(r.id)||milestoneIds.has(r.id)||!base||!event||base===event||
      !["ingress","station"].includes(event.placement.kind)||event.placement.body==="moon"||
      event.attention.required||event.anchors.some(a=>a.priority==="condition")||!r.applications)fail("節目補足 "+r.id);
    for(const profile of [base,event]){
      const basis=r.basis?.[profile.id];
      if(basis?.meaning!==profile.facets.explanation.text||basis.guidance!==profile.facets.tendency.text||
        basis.hint!==profile.facets.application.text)fail("節目補足の元文変更 "+r.id);
    }
    for(const [category,a] of Object.entries(r.applications))if(!categories.includes(category)||
      !text(a.base_hint)||!text(a.event_hint)||forbidden.test(a.base_hint+a.event_hint)||
      (base.id==="voc"&&(!text(a.base_caution)||forbidden.test(a.base_caution))))fail("節目補足の応用 "+r.id+":"+category);
    for(const [category,a] of Object.entries(r.applications)){
      if(a.reviewed_display!==undefined){
        const d=a.reviewed_display;
        if(!text(d?.guidance)||!text(d?.note)||forbidden.test(d.guidance+d.note))fail(r.id+" 節目補足の表示");
        checkApplication(d,category,r.id+":"+category+":display",false,"required",false,false,true);
      }
    }
    milestoneIds.add(r.id);milestones.push(r);
  }
  // A required point event can share practical advice with VOC without
  // merging their selection, explanation, tendency or required conditions.
  const contextOverrides=[],contextIds=new Set(),pairs=new Set();
  if(config.context_overrides!==undefined&&!Array.isArray(config.context_overrides))fail("必須文脈の応用形式");
  for(const r of config.context_overrides??[]){
    const base=profiles.get(r.base_id),event=profiles.get(r.event_id),pair=r.base_id+"|"+r.event_id;
    if(!text(r.id)||contextIds.has(r.id)||pairs.has(pair)||base?.id!=="voc"||
      !event||!["station","ingress"].includes(event.placement.kind)||event.placement.body==="moon"||
      !(event.attention.required||event.anchors.some(a=>a.priority==="condition"))||
      !r.applications||!Object.keys(r.applications).length)fail("必須文脈の応用 "+r.id);
    for(const profile of [base,event]){
      const basis=r.basis?.[profile.id];
      if(basis?.meaning!==profile.facets.explanation.text||basis.guidance!==profile.facets.tendency.text||
        basis.hint!==profile.facets.application.text)fail("必須文脈の元文変更 "+r.id);
    }
    for(const [category,a] of Object.entries(r.applications)){
      if(!categories.includes(category)||a.guidance!==undefined||a.focus!==undefined)fail("必須文脈のカテゴリー "+r.id+":"+category);
      checkApplication(a,category,r.id+":"+category,false,"required",true,false,true);
    }
    contextIds.add(r.id);pairs.add(pair);contextOverrides.push(r);
  }
  return {integrations,recipes,overrides,milestones,contextOverrides,quietIds,blocked,symbolText};
}
function sourceActions(profile,hint,category,quiet,index){
  return profile.action_candidates.filter(a=>index.actions.get(a.id)?.categories.includes(category)&&!index.semanticProse.blocked.has(a.id)&&
    (!quiet||a.quiet_allowed&&semanticQuietAllowed(a.id,category,index.semanticProse.quietIds))&&semanticHintSupportsAction(hint,a.id)&&
    !(a.id==="hobby"&&/候補|予定|絞|選ぶ|選んで/.test(hint)&&!/(楽しん|楽しむ時間|楽しみましょう|取り組ん|時間を使)/.test(hint))).map(a=>a.id).slice(0,4);
}
// Only these caution texts contain optional actions that merit a separate
// quiet phrasing. All actual conditions are retained; the record provides
// the original exact source reference.
const quietCaution={
  "sun_moon:opposition":"迷いが生じたら予定通りに進めることにこだわらず、今の自分の気持ちに合わせて予定を見直してみましょう。次に信頼できる人と話せる機会を考えたり、軽く体を伸ばしたりして気分を切り替えましょう。",
  "moon_mars:square":"言葉や行動を急がず、慣れた静かな作業や軽いストレッチに気持ちを向けてみましょう。",
  "residence:moon:taurus":"身近な楽しみを、自分のペースでゆっくり味わってみましょう。"
};
function recipeFor(profile,category,index){
  const hint=profile.facets.application.text,ids=profile.action_candidates.map(a=>a.id);
  for(const recipe of index.semanticProse.recipes){
    if(!recipe.applications[category]||!recipe.source_actions.some(id=>ids.includes(id)))continue;
    const quote=recipe.cues.find(c=>hint.includes(c));
    if(quote)return {recipe,quote};
  }
  return null;
}
// A source-based fallback keeps the original application, and displays
// only tags actually stated. No forced category action. A night fallback
// retains the advice as a way to plan a later time if no quiet action can
// be grounded. The category-specific fallback rate is audited, not hidden.
// An explicitly primary-only application does not rewrite independent
// required context (which may be placed under a caution heading).
function singleOverride(profile,category,index,context=false){
  const a=index.semanticProse.overrides.get(profile.id)?.[category];
  return context&&a?.primary_only?undefined:a;
}
function singleApplication(profile,category,quiet,index,context=false){
  const original=norm(profile.facets.application.text);
  const override=singleOverride(profile,category,index,context);
  const match=recipeFor(profile,category,index);
  const variant=quiet?"quiet":"day";
  const chosen=override?.[variant]??match?.recipe.applications[category]?.[variant];
  const source=quiet&&profile.facets.quiet_application?profile.facets.quiet_application:profile.facets.application;
  const base=quiet&&quietCaution[profile.id]?quietCaution[profile.id]:norm(source.text);
  const trace={source:profile.facets.application.id,kind:override?"reviewed_override":match?"literal_application":"source_only",
    recipe_id:override?null:match?.recipe.id??null,quote:override?null:match?.quote??null};
  if(override)return {...chosen,trace,facet_ids:[profile.facets.application.id]};
  if(profile.attention.required){
    // Keep the original caution even when we add a category example.
    // The overall hint does not need a repeated generic application.
    const extra=category!=="overall"?chosen:null;
    return {hint:base+(extra?extra.hint:""),actions:uniq([...(extra?.actions??[]),...sourceActions(profile,base,category,quiet,index)]).slice(0,4),
      trace,facet_ids:uniq([profile.facets.application.id,source.id])};
  }
  // General daytime advice uses the source text itself; a category
  // application or a quiet-specific variant is an explicit example.
  if(category==="overall"&&!quiet){
    const supported=sourceActions(profile,original,category,false,index);
    if(supported.length||!chosen)return {hint:original,actions:supported,trace:{...trace,kind:"source_only"},facet_ids:uniq([profile.facets.application.id,source.id])};
  }
  if(quiet&&profile.facets.quiet_application&&category==="overall")return {hint:base,actions:sourceActions(profile,base,category,true,index),trace:{...trace,kind:"source_only"},facet_ids:uniq([profile.facets.application.id,source.id])};
  if(chosen)return {...chosen,trace,facet_ids:[profile.facets.application.id]};
  const allowed=sourceActions(profile,base,category,quiet,index);
  // If the source suggests an external daytime action, don't prompt it
  // now. Keep the source as a future planning example instead.
  if(quiet&&profile.action_candidates.some(a=>!a.quiet_allowed)&&!profile.facets.quiet_application){
    return {hint:"次に時間を取れるときに向けて、どんな過ごし方をしたいか考えてみましょう。",actions:[],trace:{...trace,kind:"quiet_planning_fallback"},facet_ids:uniq([profile.facets.application.id,source.id])};
  }
  return {hint:base,actions:allowed,trace,facet_ids:uniq([profile.facets.application.id,source.id])};
}
function makeAction(id,sources,index,category){
  const a=index.actions.get(id);
  const evidence=sources.map(s=>({source_id:s.id,facet_ids:uniq([s.profile.facets.application.id,...s.profile.application_candidates
    .filter(c=>c.id===id&&c.category===category).flatMap(c=>c.source_facet_ids)])}));
  return {id,label:a.label,categories:a.categories,evidenceIds:uniq(sources.map(s=>s.id)),sourceEvidence:evidence,score:1,conditions:[]};
}
const join=values=>uniq(values.filter(Boolean)).join("");
// Compact only the standard explanation format and only when the actual
// placement can be verified against the original. Different relations stay
// explicit in a shared-body sentence. Nonstandard texts are never rebuilt.
const originalSymbols={
  sun:"自分らしさを象徴する太陽",moon:"気持ちを象徴する月",mercury:"考えや会話を象徴する水星",
  venus:"愛情や喜びを象徴する金星",mars:"行動力を象徴する火星",jupiter:"成長や可能性を象徴する木星",
  saturn:"責任や努力を象徴する土星",uranus:"変化や自由を象徴する天王星",
  neptune:"夢や想像力を象徴する海王星",pluto:"大きな変化を象徴する冥王星"
};
// These are literal aliases in the preserved source dictionaries, not
// alternate user-facing definitions.
const additionalOriginalSymbols={moon:["気持ちや安心感を象徴する月"]};
function normalizeExplanation(p,symbolText){
  let result=p.facets.explanation.text;
  for(const {id} of p.symbols.filter(s=>s.kind==="body")){
    for(const literal of [originalSymbols[id],...(additionalOriginalSymbols[id]??[])].filter(Boolean)){
      result=result.replaceAll(literal,symbolText[id]);
    }
  }
  return result;
}
const aspectText={conjunction:"重なる",sextile:"調和する",trine:"調和する",square:"ぶつかり合う",opposition:"向かい合う"};
const aspectConnect={conjunction:"重なり",sextile:"調和し",trine:"調和し",square:"ぶつかり合い",opposition:"向かい合い"};
const tensionAspect=id=>["square","opposition"].includes(id);
const standardAspect=p=>{
  const {kind,bodies,aspect}=p.placement;
  return kind==="aspect"&&bodies.length===2&&aspectText[aspect]&&
    p.facets.explanation.text===originalSymbols[bodies[0]]+"と、"+originalSymbols[bodies[1]]+"が"+aspectText[aspect]+"配置です。";
};
function compactExplanations(visible,symbolText){
  const groups=[],used=new Set();
  for(const s of visible){
    if(used.has(s.id))continue;
    const p=s.profile,placement=p.placement;
    let members=[s],kind="source",shared=null,result=p.facets.explanation.text;
    if(standardAspect(p)){
      kind="aspect";
      const options=placement.bodies.map(body=>({body,members:[s,...visible.filter(t=>t!==s&&!used.has(t.id)&&standardAspect(t.profile)&&
        t.profile.placement.aspect===placement.aspect&&t.profile.placement.bodies.includes(body))]}));
      const best=options.sort((a,b)=>b.members.length-a.members.length)[0];
      members=best.members;
      if(members.length>1){
        kind="shared_aspect";shared=best.body;
        const others=members.map(m=>m.profile.placement.bodies.find(b=>b!==shared));
        result=others.map(b=>symbolText[b]).join("と、")+"が、"+symbolText[shared]+"とそれぞれ"+aspectText[placement.aspect]+"配置です。";
      }else{
        // If two verified standard aspects share a body but describe
        // different relations, keep both relations and avoid restating the
        // shared symbol. Never merge merely because the same word appears.
        const other=visible.find(t=>t!==s&&!used.has(t.id)&&standardAspect(t.profile)&&
          aspectText[t.profile.placement.aspect]!==aspectText[placement.aspect]&&
          placement.bodies.filter(b=>t.profile.placement.bodies.includes(b)).length===1);
        if(other){
          members=[s,other];kind="shared_mixed_aspects";
          shared=placement.bodies.find(b=>other.profile.placement.bodies.includes(b));
          const first=placement.aspect,second=other.profile.placement.aspect;
          const firstBody=placement.bodies.find(b=>b!==shared),secondBody=other.profile.placement.bodies.find(b=>b!==shared);
          const bridge=tensionAspect(first)!==tensionAspect(second)?aspectText[first]+"一方、":aspectConnect[first]+"、";
          result=symbolText[shared]+"が、"+symbolText[firstBody]+"と"+bridge+symbolText[secondBody]+"とは"+aspectText[second]+"配置です。";
        }else result=placement.bodies.map(b=>symbolText[b]).join("と、")+"が"+aspectText[placement.aspect]+"配置です。";
      }
    }else{
      // Keep every original state/relationship clause; standardize only
      // the verified literal body-symbol phrase.
      result=normalizeExplanation(p,symbolText);
    }
    members.forEach(m=>used.add(m.id));
    groups.push({kind,source_ids:members.map(m=>m.id),shared_body:shared,aspect:kind==="source"||kind==="shared_mixed_aspects"?null:placement.aspect,...(kind==="shared_mixed_aspects"?{aspects:members.map(m=>({source_id:m.id,aspect:m.profile.placement.aspect}))}:{}),text:result});
  }
  return groups;
}
function singleGuidance(profile,category,index,application,variant,context=false){
  const original=profile.facets.tendency.text;
  if(application.guidance!==undefined)return {text:application.guidance,kind:"reviewed_variant",variant,purpose:application.purpose};
  const override=singleOverride(profile,category,index,context)?.guidance;
  if(override)return {text:override,kind:"reviewed_category"};
  // An application purpose can contextualize but must never replace the
  // exact original tendency, especially cautions.
  const match=category!=="overall"?recipeFor(profile,category,index):null;
  const focus=match?.recipe.applications[category]?.focus;
  return focus?{text:original+focus,kind:"source_with_category_focus",recipe_id:match.recipe.id,quote:match.quote}:{text:original,kind:"source"};
}

export function renderSemanticAdvice(fortune,plan,index){
  const profiles=plan.sources.map(s=>({...s,profile:index.semanticProfiles.get(s.interpretationId),candidate:fortune.allInfluences.find(c=>c.id===s.id)}));
  const active=profiles.filter(s=>s.role!=="context"),context=profiles.filter(s=>s.role==="context");
  const primary=active[0],integrated=index.semanticProse.integrations.get(plan.rule_id);
  if(!primary||profiles.some(s=>!s.profile||!s.candidate)||plan.rule_id&&!integrated)throw Error("意味文章: 根拠不足");
  // Rule order is stable independent of which member scored as the anchor.
  const ordered=integrated?index.semanticIntegration.rules.get(plan.rule_id).member_ids.map(id=>active.find(s=>s.interpretationId===id)):active;
  const visible=[...ordered,...context];
  // For an explicitly reviewed explanation, compact only those exact
  // active members. Independent required context must remain visible.
  const explanationGroups=integrated?.reviewed_explanation?
    [{kind:"reviewed_integration",source_ids:ordered.map(s=>s.id),shared_body:null,aspect:null,
      rule_id:plan.rule_id,text:integrated.reviewed_explanation.text},...compactExplanations(context,index.semanticProse.symbolText)]:
    compactExplanations(visible,index.semanticProse.symbolText);
  const meaning=join(explanationGroups.map(g=>g.text));
  const variant=fortune.quiet?"quiet":"day";
  const app=integrated?integrated.applications[plan.category][variant]:singleApplication(primary.profile,plan.category,fortune.quiet,index);
  // Independent context gets its own sourced hint. Don't pretend optional
  // context is part of the reviewed combination or add unrelated tags.
  const contexts=context.map(s=>({s,a:singleApplication(s.profile,plan.category,fortune.quiet,index,true)}));
  const primaryGuidance=integrated?(app.guidance!==undefined?
    {text:app.guidance,kind:"reviewed_integration_variant",variant,purpose:app.purpose,rule_id:plan.rule_id}:
    {text:integrated.applications[plan.category].guidance??integrated.guidance,kind:"reviewed_integration",rule_id:plan.rule_id}):
    singleGuidance(primary.profile,plan.category,index,app,variant);
  const contextGuidance=contexts.map(({s,a})=>({s,g:singleGuidance(s.profile,plan.category,index,a,variant,true)}));
  const guidance=join([primaryGuidance.text,...contextGuidance.map(({g})=>"また、"+g.text)]);
  // Match the two reviewed placements in either primary/context order.
  // The point event must actually occur inside the interval, and both
  // placements must still carry their required conditions in the plan.
  const reviewedContext=!integrated&&active.length===1&&context.length===1&&
    visible.every(s=>plan.required_conditions.some(c=>c.source_id===s.id))?
    index.semanticProse.contextOverrides.find(r=>{
      const base=visible.find(s=>s.interpretationId===r.base_id),event=visible.find(s=>s.interpretationId===r.event_id);
      return r.applications[plan.category]&&base?.candidate.evidence.interval&&
        event?.candidate.evidence.event?.exactTime&&compatibleTime(base.candidate,event.candidate);
    }):null;
  const reviewedApp=reviewedContext?.applications[plan.category][variant];
  const separated=!!(reviewedApp?.caution??app.caution);
  const contextIsCaution=({s})=>s.attention||s.condition_ids.length>0;
  const hint=reviewedApp?.hint??join([app.hint,...contexts.filter(c=>!separated||!contextIsCaution(c)||c.a.caution)
    .map(({a})=>"また、"+(separated?a.hint:join([a.hint,a.caution])))]);
  const cautionHint=separated?(reviewedApp?.caution??join([app.caution,...contexts.filter(contextIsCaution).map(({a})=>"また、"+(a.caution??a.hint))])):null;
  const applicationActions=(a,sources)=>a.actions.map(id=>{
    const action=makeAction(id,sources,index,plan.category),e=a.action_evidence?.find(e=>e[0]===id);
    return e?{...action,reviewedEvidence:{field:e[1]==="caution"?"caution_hint":e[1]==="companion"?"companion_hint":"hint",cue:e[2]}}:action;
  });
  const actions=applicationActions(reviewedApp??app,reviewedApp?visible:active);
  const companionHint=app.companion??null;
  // The UI may intentionally have zero tags when no supported action fits.
  const trace={mode:plan.mode,rule_id:plan.rule_id,
    explanation:visible.map(s=>({source_id:s.id,facet_ids:[s.profile.facets.explanation.id]})),
    explanation_groups:explanationGroups,
    rendered_tendency:[{source_ids:active.map(s=>s.id),...primaryGuidance},...contextGuidance.map(({s,g})=>({source_ids:[s.id],...g}))],
    tendency:visible.map(s=>({source_id:s.id,facet_ids:[s.profile.facets.tendency.id],anchor_ids:s.profile.anchors.filter(a=>a.priority==="primary").map(a=>a.id)})),
    ...(reviewedContext?{context_review_id:reviewedContext.id}:{}),
    hint:reviewedContext?visible.map(s=>({source_id:s.id,facet_ids:[s.profile.facets.application.id],application:{kind:"reviewed_context",review_id:reviewedContext.id}})):[...active.map(s=>({source_id:s.id,facet_ids:integrated?[s.profile.facets.application.id]:app.facet_ids,application:integrated?{kind:"reviewed_integration",rule_id:plan.rule_id}:app.trace})),
      ...contexts.map(({s,a})=>({source_id:s.id,facet_ids:a.facet_ids,application:a.trace}))],
    required_conditions:plan.required_conditions,omitted:plan.omitted,
    ...(companionHint?{companion:{rule_id:plan.rule_id,text:companionHint}}:{}),
    ...(separated?{caution:{source_ids:uniq(plan.required_conditions.map(c=>c.source_id)),
      condition_ids:plan.required_conditions,rule_id:plan.rule_id,text:cautionHint}}:{})};
  let milestoneCandidate=null,milestoneDisplay=null;
  if(!reviewedContext&&!integrated&&visible.length===2){
    const individual=new Map([[primary.id,{guidance:primaryGuidance.text,app}],...contexts.map(({s,a})=>[s.id,{
      guidance:contextGuidance.find(x=>x.s.id===s.id).g.text,app:a}])]);
    for(const rule of index.semanticProse.milestones){
      const reviewed=rule.applications[plan.category],base=visible.find(s=>s.interpretationId===rule.base_id),event=visible.find(s=>s.interpretationId===rule.event_id);
      if(!reviewed||!base||!event||event.attention||event.condition_ids.length)continue;
      const actual=event.candidate.evidence.event,basePart=individual.get(base.id),eventPart=individual.get(event.id);
      if(!actual?.exactTime)continue;
      // The revised standalone card is specific to the exact reviewed
      // overlap. It does not grant permission to merge adjacent periods.
      if(reviewed.reviewed_display&&compatibleTime(base.candidate,event.candidate)&&
        Date.parse(fortune.startTime)<=Date.parse(actual.exactTime)&&Date.parse(actual.exactTime)<Date.parse(fortune.endTime)){
        const d=reviewed.reviewed_display;
        milestoneDisplay={rule_id:rule.id,guidance:guidance+d.guidance,
          hint:d[variant].hint+d.note,caution_hint:join([d[variant].caution,basePart.app.caution]),
          actions:applicationActions(d[variant],visible)};
      }
      if(basePart?.app.hint!==reviewed.base_hint||(basePart?.app.caution??null)!==(reviewed.base_caution??null)||eventPart?.app.hint!==reviewed.event_hint)continue;
      const baseMeaning=explanationGroups.find(g=>g.source_ids.length===1&&g.source_ids[0]===base.id)?.text;
      const eventMeaning=explanationGroups.find(g=>g.source_ids.length===1&&g.source_ids[0]===event.id)?.text;
      if(!baseMeaning||!eventMeaning)continue;
      milestoneCandidate={rule_id:rule.id,source_id:event.id,interpretation_id:event.interpretationId,
        exactTime:actual.exactTime,title:event.candidate.title,meaning:eventMeaning,guidance:eventPart.guidance,
        original_hint:eventPart.app.hint,facet_ids:event.facet_ids,
        base:{source_id:base.id,meaning:baseMeaning,guidance:basePart.guidance,hint:basePart.app.hint,
          hint_label:!basePart.app.caution&&(base.attention||base.condition_ids.length)?caution:positive,caution_hint:basePart.app.caution??null,actions:basePart.app.actions}};
      if(milestoneDisplay)milestoneCandidate.guidance=eventPart.guidance+reviewed.reviewed_display.note;
      break;
    }
  }
  // Keep all explicitly reviewed combinations and required context intact.
  // Only a truly single source receives the new text and reviewed tags.
  const reviewedSingle=!integrated&&visible.length===1?
    index.reviewedSingles?.get(primary.interpretationId)?.[plan.category]?.[variant]:null;
  if(milestoneCandidate){
    // Its existing exact-pair review is still valid; compare adjacent
    // periods against the new single-source text, not the retired version.
    const b=milestoneCandidate.base;
    const base=visible.find(s=>s.id===b.source_id);
    const r=index.reviewedSingles?.get(base.interpretationId)?.[plan.category]?.[variant];
    if(r)Object.assign(b,{guidance:r[0],hint:r[1],caution_hint:r[2],hint_label:positive,actions:r[3].map(e=>e[0])});
  }
  if(reviewedSingle){
    const [guidance,hint,cautionHint,evidence]=reviewedSingle;
    const revisedActions=evidence.map(([id,field,cue])=>({
      ...makeAction(id,[primary],index,plan.category),reviewedEvidence:{field:field===1?"hint":"caution_hint",cue}
    }));
    const labels=(app.impact_labels??[]).filter(id=>id!=="chance"||revisedActions.length);
    trace.rendered_tendency=[{source_ids:[primary.id],text:guidance,kind:"reviewed_single",variant}];
    trace.hint=[{source_id:primary.id,facet_ids:[primary.profile.facets.application.id],application:{
      kind:"reviewed_single",source:primary.profile.facets.application.id,variant}}];
    trace.caution={source_ids:[primary.id],condition_ids:plan.required_conditions,rule_id:null,text:cautionHint};
    return {anchorId:plan.primary_id,ruleId:"semantic:single",influenceIds:[primary.id],stars:[primary.candidate.title],
      meaning,guidance,hint,hint_label:positive,caution_hint:cautionHint,actions:revisedActions,semanticTrace:trace,
      ...(labels.length?{impact_labels:labels}:{})};
  }
  // Independent context can change the meaning: only a reviewed full
  // application may label it. Do not inherit labels from omitted sources.
  const impactLabels=(reviewedApp??(!context.length?app:null))?.impact_labels??[];
  if(milestoneDisplay){
    trace.milestone_review_id=milestoneDisplay.rule_id;
    trace.rendered_tendency.push({source_ids:visible.map(s=>s.id),text:milestoneDisplay.guidance.slice(guidance.length),kind:"reviewed_milestone"});
    trace.hint=visible.map(s=>({source_id:s.id,facet_ids:[s.profile.facets.application.id],application:{kind:"reviewed_milestone",review_id:milestoneDisplay.rule_id}}));
    trace.caution={source_ids:uniq(plan.required_conditions.map(c=>c.source_id)),condition_ids:plan.required_conditions,rule_id:null,text:milestoneDisplay.caution_hint};
  }
  return {anchorId:plan.primary_id,ruleId:integrated?"semantic:"+plan.rule_id:"semantic:single",
    influenceIds:visible.map(s=>s.id),stars:visible.map(s=>s.candidate.title),meaning,guidance:milestoneDisplay?.guidance??guidance,hint:milestoneDisplay?.hint??hint,
    hint_label:!milestoneDisplay&&!companionHint&&!separated&&profiles.some(s=>s.attention||s.condition_ids.length)?caution:positive,
    ...(separated||milestoneDisplay?{caution_hint:milestoneDisplay?.caution_hint??cautionHint}:{}),...(companionHint?{companion_hint:companionHint}:{}),actions:milestoneDisplay?.actions??actions,semanticTrace:trace,
    ...(impactLabels.length?{impact_labels:[...impactLabels]}:{}),
    ...(milestoneCandidate?{milestoneCandidate}:{})};
}
