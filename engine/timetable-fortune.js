// This module selects and composes existing interpretations only.
// Astronomical evidence, editorial importance, and advice are kept separate.
import {createInterpretationIndex, quietActionIds, blockedActionIds} from "./interpretation-data.js";
import {buildCandidates, personalizeCandidates, compatibleTime, topics} from "./fortune-candidates.js";

import {actionFamily,diverseActions} from "./action-selection.js";
import {buildPeriodAdvice,findPeriodCombination,isLunar,requiredContext,requiredBoundary,lunarThemeMinimum} from "./period-advice.js";

const unique=xs=>[...new Set(xs)];
const ms=x=>+new Date(x);
// Keep the prior pilot's conservative local 22:00–06:00 overlap policy.
export function quietHours(block){
  const a=ms(block.startTime),b=ms(block.endTime);
  if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b)throw Error("時間帯の範囲が不正です");
  const d=new Date(a);d.setHours(0,0,0,0);
  while(+d<b){
    const six=new Date(d);six.setHours(6);
    const night=new Date(d);night.setHours(22);
    const next=new Date(d);next.setDate(next.getDate()+1);
    if((a<+six&&b>+d)||(a<+next&&b>+night))return true;
    d.setDate(d.getDate()+1);
  }
  return false;
}
// Templates are deliberately limited to combinations with a concrete common
// life-domain and supported action candidates. No rule based only on a tag
// or on sharing a planet can combine prose.
const templates={
  "initiate|review": {mode:"complement",topics:["career","daily_life","learning","change","creativity","identity"], hint:"これまでの方法を見直し、試せる改善から少しずつ取り組んでみましょう。"},
  "focus|plan": {mode:"reinforce",topics:["career","daily_life","learning","responsibility","creativity","identity"],hint:"先に取り組む順番を決めて、一つのことにじっくり時間を使ってみましょう。"},
  "connect|express": {mode:"complement",topics:["relationships","communication","creativity"],hint:"自分の気持ちや考えを大切にしながら、相手にも伝わりやすい形を考えてみましょう。"},
  "initiate|verify": {mode:"adjust",topics:["career","daily_life","learning","change","identity"],hint:"取りかかる前に必要な情報や手順を確かめ、準備できたところから進めてみましょう。"},
  "adjust|initiate": {mode:"adjust",topics:["career","daily_life","learning","change","identity"],hint:"すべてを一度に進めようとせず、今使える時間や力に合わせて取り組むことを選んでみましょう。"},
  "focus|rest": {mode:"adjust",topics:["career","daily_life","learning","wellbeing","emotion","creativity"],hint:"一つのことに集中する時間と、気持ちや体を休める時間を分けてみましょう。"},
  "focus|review": {mode:"complement",topics:["career","daily_life","learning","responsibility","change","resources","identity","creativity"],hint:"気になっていたことを確かめたり、続けていることをじっくり深めたりしてみましょう。"}
};
const actionAllowed=(candidate,id,quiet,index)=>index.actions.get(id)?.categories.includes("overall")&&candidate.entry.action_ids.includes(id)&&!blockedActionIds.has(id)&&(!quiet||(candidate.entry.quiet_action_ids.includes(id)&&quietActionIds.has(id)));

export function findIntegration(primary,secondary,index,quiet){
  if(secondary.linkedTo||!compatibleTime(primary,secondary))return null;
  if(secondary.background&&(primary.background||(!requiredContext(primary)&&primary.continuityStrength<0.45)))return null;
  // Long-running background needs a concrete method/domain match; a shared
  // body alone is not enough, and different bodies can complement each other.
  const sharedBody=primary.bodies.some(b=>secondary.bodies.includes(b));
  const sharedHouseTopics=primary.topics.filter(k=>secondary.topics.includes(k));
  // When the Moon supplies the short-term method and another candidate the
  // context, a shared dictionary domain may be relevant via either one's
  // solar house. Still require concrete supported actions and a rule.
  const complementaryTopics=isLunar(primary)!==isLunar(secondary)?
    primary.theme_ids.filter(k=>secondary.theme_ids.includes(k)&&
      (primary.topics.includes(k)||secondary.topics.includes(k))):[];
  const commonTopics=unique([...sharedHouseTopics,...complementaryTopics]);
  for(const topicId of commonTopics){
    const topic=topics[topicId];
    const supported=c=>c.entry.action_ids.filter(a=>topic.actions.includes(a)&&actionAllowed(c,a,quiet,index));
    const a=supported(primary),b=supported(secondary);
    if(!a.length||!b.length)continue;
    for(const rule of index.integration){
      const key=[...rule.directions].sort().join("|"),template=templates[key];
      if(!template||template.mode!==rule.mode||!template.topics.includes(topicId))continue;
      const [d1,d2]=rule.directions;
      const p=primary.direction_ids,s=secondary.direction_ids;
      if(!((p.includes(d1)&&s.includes(d2))||(p.includes(d2)&&s.includes(d1))))continue;
      // Anchor the specific rule in concrete action IDs from its source
      // interpretations. Each source must independently fit the same topic.
      const anchors=rule.action_candidates.filter(id=>topic.actions.includes(id)&&(a.includes(id)||b.includes(id)));
      if(!anchors.length)continue;
      if(secondary.background&&!sharedBody&&(rule.mode==="reinforce"||!["career","learning","daily_life","change","creativity"].includes(topicId)))continue;
      // Do not hide a conflicting method behind an unrelated reinforcing rule.
      const tension=(p.includes("initiate")&&(s.includes("adjust")||s.includes("verify")||s.includes("rest")))||
        (s.includes("initiate")&&(p.includes("adjust")||p.includes("verify")||p.includes("rest")))||
        (p.includes("focus")&&s.includes("rest"))||(s.includes("focus")&&p.includes("rest"));
      if(tension&&rule.mode!=="adjust")continue;
      return {mode:rule.mode,topicId,ruleDirections:[...rule.directions],resultDirections:[...rule.result_directions],anchors,
        hint:(topicId==="learning"?"興味のあることや普段の取り組みの中で、":topic.scene+"では、")+template.hint,candidateIds:[primary.id,secondary.id]};
    }
    // Same concrete action and direction in the same domain: reinforce only
    // if neither entry asks for a conflicting method.
    const shared=a.filter(id=>b.includes(id));
    const same=primary.direction_ids.filter(d=>secondary.direction_ids.includes(d)&&["focus","review","improve","routine","enjoy","explore","express","verify"].includes(d));
    const caution=[...primary.direction_ids,...secondary.direction_ids].some(d=>["adjust","rest"].includes(d));
    if((!secondary.background||sharedBody)&&shared.length&&same.length&&!caution&&!primary.direction_ids.includes("initiate")&&!secondary.direction_ids.includes("initiate")){
      return {mode:"reinforce",topicId,ruleDirections:[same[0]],resultDirections:[same[0]],anchors:shared,
        hint:null,candidateIds:[primary.id,secondary.id]};
    }
  }
  return null;
}
// Initial, reviewable editorial thresholds: the Moon can lead a practical
// short-term interpretation if it is sufficiently close and not greatly
// outweighed by another active influence. A significant non-lunar state
// change is still eligible to lead. These are not astronomical cutoffs.
const lunarRankMargin=5;
const stableOrder=(a,b)=>b.continuityRank-a.continuityRank||
  a.interpretationId.localeCompare(b.interpretationId);
function selectGroups(candidates,index,quiet,lunarThemeKey){
  const available=candidates.filter(c=>!c.linkedTo).sort(stableOrder);
  const front=available.filter(c=>!c.background);
  const essential=front.filter(requiredContext).sort((a,b)=>b.rank-a.rank||stableOrder(a,b));
  const ordinary=front.filter(c=>!requiredContext(c));
  const leading=ordinary[0];
  const lunarEligible=ordinary.filter(c=>isLunar(c)&&
    (!leading||c.continuityRank>=leading.continuityRank-lunarRankMargin));
  const closestLunar=lunarEligible.filter(c=>c.continuityStrength>=lunarThemeMinimum)
    .sort((a,b)=>b.continuityStrength-a.continuityStrength||stableOrder(a,b))[0];
  // Use the most recent editorial sample throughout its short decision
  // interval, provided the aspect really remains active and relevant.
  // A coincidental raw boundary must not move this decision to a different
  // time merely by shifting the midpoint. If its window ended, re-evaluate.
  const indicated=lunarThemeKey?ordinary.find(c=>isLunar(c)&&
    c.bodies.join(":")+":"+c.evidence.aspectType===lunarThemeKey&&c.continuityStrength>0&&
    (!leading||c.continuityRank>=leading.continuityRank-lunarRankMargin-1)):null;
  const lunar=lunarThemeKey===null?null:indicated??closestLunar;
  const primary=essential[0]??lunar??leading??available.find(c=>c.type==="residence"&&c.bodies[0]==="moon");
  if(!primary)throw Error("時間帯に対応する解釈を選べません");
  const groups=[{primary,secondary:null,integration:null}];
  let used=new Set([primary.id]),count=1;
  const add=(candidate,integration)=>{
    if(count>=3||used.has(candidate.id))return;
    if(integration&&!groups[0].secondary){groups[0].secondary=candidate;groups[0].integration=integration;}
    else groups.push({primary:candidate,secondary:null,integration:null});
    used.add(candidate.id);count++;
  };
  const mandatory=essential.filter(c=>c.id!==primary.id);
  mandatory.sort((a,b)=>(b.type==="voc")-(a.type==="voc")||b.rank-a.rank||stableOrder(a,b));
  // Reserve room for true transitions. Ordinary exact aspects have the same
  // role as the active orb window, so they cannot force a standalone group.
  const combination=findPeriodCombination(primary,available,index,quiet,Math.max(1,3-mandatory.length));
  if(combination){
    for(const c of combination.sources)if(c!==primary)add(c,null);
    for(const c of mandatory)add(c,null);
    return {groups,combination};
  }
  // Use the same quiet-compatible domain in both lifestyles; night actions
  // are a subset of daytime actions, so this protects both applications.
  for(const c of mandatory){
    const relation=groups[0].secondary?null:findIntegration(primary,c,index,true);
    add(c,relation);
  }
  if(count<3&&!groups[0].secondary){
    for(const c of available){
      if(used.has(c.id))continue;
      if(c.type==="aspect"&&!requiredContext(c)&&c.continuityStrength<0.35)continue;
      const relation=findIntegration(primary,c,index,true);
      if(relation){add(c,relation);break;}
    }
  }
  // Keep comparably strong, relevant candidates for evidence/review. Stable
  // closeness rather than the exact-event importance spike determines this.
  if(count<3){
    const other=front.find(c=>!used.has(c.id)&&c.type==="aspect"&&primary.type==="aspect"&&
      c.continuityStrength>=0.55&&Math.abs(c.continuityRank-primary.continuityRank)<=5);
    if(other)add(other,null);
  }
  return {groups,combination:null};
}
const quietPhrases={
  reading:"本を読む",hobby:"好きなことを楽しむ",creation:"静かな創作を楽しむ",study:"勉強する",
  review:"以前覚えたことを振り返る",research:"気になることを調べる",skill:"無理のない練習をする",
  tidying:"身の回りを軽く整える",stretch:"軽く体を伸ばす",break:"休憩を取る",relaxation:"気持ちをほぐす",
  self_care:"自分のケアをする",self_analysis:"自分について振り返る",reflection:"気になったことを振り返る",
  self_expression:"思いを文章にする",ideation:"浮かんだ案を書き留める",planning_concept:"企画の案を考える",
  planning:"予定を整理する",preparation:"できる準備を整える",goal_setting:"目標を考える",
  materials:"資料をまとめる",documents:"書類を整える",checking:"確認する",process_improvement:"作業の改善点を考える",
  career_planning:"これからの働き方を考える",household_finance:"家計を確認する",household_ledger:"家計簿を整理する",
  budget:"予算を確認する",cashflow_review:"収支を見直す",fixed_cost_review:"固定費を確認する",
  price_comparison:"価格や条件を比較する",financial_planning:"予算や費用の予定を整理する"
};
function actionsForGroup(group,index,quiet){
  const sources=[group.primary,...(group.secondary?[group.secondary]:[])],map=new Map(),t=group.integration?.topicId;
  for(const candidate of sources){
    const entry=candidate.entry;
    for(const id of entry.action_ids){
      if(!actionAllowed(candidate,id,quiet,index))continue;
      // An integrated learning theme also includes interests, ideas and
      // practical challenges, when the specific source supports them.
      // Do not widen unrelated life topics or add unsupported activities.
      const broadLearning=t==="learning"&&["hobby","ideation","challenge"].includes(id)&&
        candidate.direction_ids.some(d=>["focus","explore","review","improve","initiate"].includes(d));
      if(t&&!topics[t].actions.includes(id)&&!broadLearning)continue;
      const a=index.actions.get(id);
      if(!a)throw Error("未登録の行動名: "+id);
      const existing=map.get(id);
      // Category is an internal relevance signal; never a separate fortune.
      const score=Math.max(...a.categories.map(cat=>candidate.categoryRelevance[cat]??0))+
        (candidate.topics.some(k=>topics[k].actions.includes(id))?0.75:0)+(candidate===group.primary?0.3:0)+
        (group.integration?.anchors.includes(id)?0.5:0);
      if(existing){existing.evidenceIds.push(candidate.id);existing.score=Math.max(existing.score,score);}
      else map.set(id,{id,label:a.label,categories:a.categories,evidenceIds:[candidate.id],score});
    }
  }
  if(!map.size)throw Error("適合する行動候補がありません: "+group.primary.interpretationId);
  return diverseActions([...map.values()]).map(a=>({...a,conditions:quiet?["quiet_if_awake"]:[]})); 
}
function quietHint(group,actions,hint){
  const ids=actions.map(a=>a.id);
  const sources=[group.primary,...(group.secondary?[group.secondary]:[])];
  const alreadyQuiet=sources.every(c=>c.entry.action_ids.every(id=>quietActionIds.has(id)))&&
    !/(連絡|相手|会話|外出|運動|話し合|一緒に|人と関わ|出かけ|電話|デート|LINE|伝えたり)/.test(hint);
  if(alreadyQuiet)return hint;
  // Examples at night should not fall into an exclusively productive or
  // study-oriented framing when the selected evidence offers quiet alternatives.
  const personal=new Set(["hobby","relaxation","self_care","reading","creation","stretch","break","tidying","reflection","self_expression"]);
  const first=ids.find(id=>personal.has(id))??ids[0];
  const next=ids.find(id=>id!==first&&actionFamily(id)!==actionFamily(first))??ids.find(id=>id!==first);
  const list=[first,next].filter(Boolean).map(id=>quietPhrases[id]).filter(Boolean);
  if(!list.length)throw Error("深夜の文章候補がありません");
  const intro=group.primary.type==="voc"?"判断が必要なことは、条件をよく確認しましょう。":
    sources.some(c=>c.entry.hint_label==="星と上手に付き合うヒント")?"無理に進めようとせず、自分のペースを大切にしましょう。":"";
  return intro+list[0]+"のもよさそうです。"+(list.length===2?list[1]+"など、無理なくできることを選んでみましょう。":"自分のペースで過ごしてみましょう。");
}
function publicInfluence(c){
  return {id:c.id,interpretationId:c.interpretationId,type:c.type,title:c.title,meaning:c.entry.meaning,
    evidence:c.evidence,importance:c.priority,strength:c.strength,continuityStrength:c.continuityStrength,background:c.background,linkedTo:c.linkedTo,
    theme_ids:c.theme_ids,direction_ids:c.direction_ids,topics:c.topics,categoryRelevance:c.categoryRelevance};
}
function renderGroup(group,all,index,quiet){
  const sources=[group.primary,...(group.secondary?[group.secondary]:[])];
  const actions=actionsForGroup(group,index,quiet);
  const entry=group.primary.entry;
  const label=group.integration?.mode==="adjust"||sources.some(c=>c.entry.hint_label==="星と上手に付き合うヒント")
    ?"星と上手に付き合うヒント":entry.hint_label;
  const hint=group.integration?.hint??entry.hint;
  const linked=all.filter(c=>c.type==="voc_end"&&sources.some(s=>c.linkedTo===s.id));
  return {primaryId:group.primary.id,influenceIds:sources.map(c=>c.id),influences:[...sources,...linked].map(publicInfluence),
    integration:group.integration,guidance:entry.guidance,hint_label:label,hint:quiet?(!group.integration&&entry.quiet_hint?entry.quiet_hint:quietHint(group,actions,hint)):hint,actions};
}

// The optional lifestyle flag allows the same astronomical block to be
// rendered in both modes for regression tests; normal callers use local time.
export function buildTimetableBlock(block,configs,index=createInterpretationIndex(configs),quiet=quietHours(block)){
  const items=buildCandidates(block,configs,index);
  return Array.from({length:12},(_,signIndex)=>{
    const all=personalizeCandidates(items,block,configs,index,signIndex);
    const selection=selectGroups(all,index,quiet,block.lunarThemeKey);
    const groups=selection.groups.map(group=>renderGroup(group,all,index,quiet));
    const periodAdvice=buildPeriodAdvice(groups,all,index,quiet,selection.combination);
    const influences=groups.flatMap(group=>group.influences);
    const actionMap=new Map();
    for(const g of groups)for(const a of g.actions){
      const current=actionMap.get(a.id);
      if(current)current.evidenceIds=unique([...current.evidenceIds,...a.evidenceIds]);
      else actionMap.set(a.id,{...a,evidenceIds:[...a.evidenceIds]});
    }
    return {signIndex,startTime:block.startTime,endTime:block.endTime,quiet,groups,periodAdvice,influences,allInfluences:all.map(publicInfluence),
      actions:[...actionMap.values()]};
  });
}
export function selectCurrentFortune(schedule,signIndex,now=new Date()){
  if(!Number.isInteger(signIndex)||signIndex<0||signIndex>11)throw Error("星座が不正です");
  const t=ms(now);
  if(!Number.isFinite(t))throw Error("時刻が不正です");
  return schedule?.blocks?.find(b=>ms(b.startTime)<=t&&t<ms(b.endTime))?.timetable[signIndex]??null;
}

// The ten-minute minimum is an editorial planning guideline, not an
// astronomical threshold. Never extend a planet's actual window or move a
// selected important event. Raw fortunes and timestamps remain available.
export const minimumAdviceMinutes=10;
const signature=f=>JSON.stringify([f.periodAdvice.stars,f.periodAdvice.meaning,f.periodAdvice.guidance,
  f.periodAdvice.hint_label,f.periodAdvice.hint,f.periodAdvice.caution_hint??null,f.periodAdvice.companion_hint??null,f.periodAdvice.actions.map(a=>[a.id,a.label])]);
const periodDuration=f=>(ms(f.endTime)-ms(f.startTime))/60000;
const visibleBoundary=(f,category)=>f.allInfluences.some(c=>requiredBoundary(c)&&(category==="overall"||f.periodAdvice.influenceIds.includes(c.id)));
function supportsNeighbour(short,neighbour,edge){
  // Do not suppress a succession of brief changes for ten minutes or more.
  const bridged=neighbour.editorialBridges.reduce((sum,b)=>sum+periodDuration(b),0);
  if(bridged+periodDuration(short)>=minimumAdviceMinutes)return false;
  const advice=neighbour.periodAdvice;
  return short.sourceFortunes.every(f=>{
    // Only use the same lifestyle's already-validated application. Any
    // actual important change, even an unselected one, is left untouched.
    if(f.quiet!==edge.quiet||f.allInfluences.some(requiredBoundary))return false;
    // Do not replace a reviewed semantic interpretation with another merely
    // to hide a brief period: keep changed meanings and conditions intact.
    if(f.periodAdvice.semanticTrace||advice.semanticTrace){
      if(signature(f)!==signature(neighbour))return false;
    }
    if(f.allInfluences.some(c=>requiredContext(c)&&f.periodAdvice.influenceIds.includes(c.id)&&!advice.influenceIds.includes(c.id)))return false;
    const active=new Map(f.allInfluences.map(c=>[c.id,c]));
    // All selected stars (and their action evidence) remain genuinely
    // present, with sufficiently strong active aspect windows.
    return advice.influenceIds.every(id=>{
      const c=active.get(id);
      return c&&(c.type!=="aspect"||c.continuityStrength>=lunarThemeMinimum);
    })&&advice.actions.every(a=>a.evidenceIds.every(id=>active.has(id)));
  });
}
// A reviewed point event may be displayed inside an otherwise uninterrupted
// period. No other boundary or altered tendency is swallowed: both adjacent
// cards, the base interpretation inside the middle card, and its actual
// source IDs and action list must match. Raw astronomical blocks stay intact.
function milestoneBridge(previous,middle,following){
  if(!previous||!following||periodDuration(middle)>=minimumAdviceMinutes||
    periodDuration(previous)<minimumAdviceMinutes||periodDuration(following)<minimumAdviceMinutes||
    previous.endTime!==middle.startTime||middle.endTime!==following.startTime||
    signature(previous)!==signature(following)||middle.sourceFortunes.length!==1)return null;
  const raw=middle.sourceFortunes[0],note=raw.periodAdvice.milestoneCandidate;
  if(!note)return null;
  const base=note.base,a=previous.periodAdvice,b=following.periodAdvice;
  if(a.influenceIds.length!==1||b.influenceIds.length!==1||a.influenceIds[0]!==base.source_id||b.influenceIds[0]!==base.source_id||
     ![a,b].every(p=>p.meaning===base.meaning&&p.guidance===base.guidance&&p.hint===base.hint&&p.hint_label===base.hint_label&&(p.caution_hint??null)===(base.caution_hint??null)&&
       JSON.stringify(p.actions.map(x=>x.id))===JSON.stringify(base.actions)))return null;
  if(raw.periodAdvice.influenceIds.length!==2||!raw.periodAdvice.influenceIds.includes(base.source_id)||
     !raw.periodAdvice.influenceIds.includes(note.source_id)||raw.periodAdvice.semanticTrace.required_conditions.some(c=>c.source_id!==base.source_id))return null;
  if(raw.allInfluences.some(c=>requiredBoundary(c)&&c.id!==note.source_id)||!raw.allInfluences.some(c=>c.id===base.source_id)||
    !raw.allInfluences.some(c=>c.id===note.source_id&&requiredBoundary(c)&&c.evidence.event?.exactTime===note.exactTime)||
    ms(note.exactTime)<ms(raw.startTime)||ms(note.exactTime)>=ms(raw.endTime))return null;
  if(![a,b].every(p=>JSON.stringify(p.semanticTrace?.required_conditions)===JSON.stringify(raw.periodAdvice.semanticTrace.required_conditions)))return null;
  const {base:_,...display}=note;
  return {...display,startTime:middle.startTime,endTime:middle.endTime};
}
function carryMilestones(target,...notes){
  const all=[...(target.periodAdvice.milestones??[]),...notes].sort((a,b)=>ms(a.exactTime)-ms(b.exactTime));
  if(all.length)target.periodAdvice={...target.periodAdvice,milestones:all};
}
// Collect actual required boundary events, not ongoing states or aspect
// windows. Importance is an astronomical milestone, not a good/bad rating.
function describeImportantEvents(period){
  const seen=new Set(),events=[];
  let important=false;
  for(const f of period.sourceFortunes){
    for(const c of f.allInfluences.filter(requiredBoundary)){
      important=true;
      const evidence=c.evidence;
      for(const e of [evidence.event,...(evidence.exactEvents??[]),...(evidence.events??[])].filter(Boolean)){
        const exactTime=e.exactTime??e.utc;
        const t=ms(exactTime);
        if(!Number.isFinite(t)||t<ms(f.startTime)||t>=ms(f.endTime))continue;
        const title=e.type==="voc_start"?"月のボイドタイム開始":c.title;
        const key=title+"|"+t;
        if(seen.has(key))continue;
        seen.add(key);events.push({source_id:c.id,title,exactTime,type:e.type??c.type});
      }
    }
  }
  events.sort((a,b)=>ms(a.exactTime)-ms(b.exactTime));
  return {important,events};
}
export function presentationFortunes(schedule,signIndex,category="overall"){
  const result=[];
  for(const block of schedule?.blocks??[]){
    const f=(category==="love"?block.loveTimetable:category==="work"?block.workTimetable:category==="money"?block.moneyTimetable:block.timetable)[signIndex],previous=result.at(-1);
    if(previous&&previous.endTime===f.startTime&&!visibleBoundary(f,category)&&signature(previous)===signature(f)){
      previous.endTime=f.endTime;previous.sourceFortunes.push(f);
    }else result.push({...f,sourceFortunes:[f],editorialBridges:[]});
  }
  for(let i=1;i<result.length-1;i++){
    const previous=result[i-1],middle=result[i],following=result[i+1],note=milestoneBridge(previous,middle,following);
    if(!note)continue;
    carryMilestones(previous,note,...(following.periodAdvice.milestones??[]));
    previous.endTime=following.endTime;
    previous.sourceFortunes.push(...middle.sourceFortunes,...following.sourceFortunes);
    previous.editorialBridges.push(...middle.editorialBridges,...following.editorialBridges);
    result.splice(i,2);i--;
  }
  for(let i=0;i<result.length;i++){
    const short=result[i];
    if(periodDuration(short)>=minimumAdviceMinutes)continue;
    const prev=result[i-1],next=result[i+1];
    const preceding=prev&&prev.endTime===short.startTime&&periodDuration(prev)>=minimumAdviceMinutes&&
      supportsNeighbour(short,prev,prev.sourceFortunes.at(-1));
    const following=!preceding&&next&&short.endTime===next.startTime&&periodDuration(next)>=minimumAdviceMinutes&&
      !next.sourceFortunes[0].allInfluences.some(requiredBoundary)&&supportsNeighbour(short,next,next.sourceFortunes[0]);
    if(!preceding&&!following)continue;
    const neighbour=preceding?prev:next;
    const bridge={startTime:short.startTime,endTime:short.endTime,originalInfluenceIds:short.periodAdvice.influenceIds};
    neighbour.editorialBridges.push(bridge,...short.editorialBridges);
    if(preceding){neighbour.endTime=short.endTime;neighbour.sourceFortunes.push(...short.sourceFortunes);}
    else{neighbour.startTime=short.startTime;neighbour.sourceFortunes.unshift(...short.sourceFortunes);neighbour.quiet=neighbour.sourceFortunes[0].quiet;}
    result.splice(i,1);i--;
  }
  // Removing a brief middle interval can make two otherwise identical
  // cards adjacent. They too should be joined, except at important changes.
  for(let i=1;i<result.length;i++){
    const previous=result[i-1],current=result[i];
    if(previous.endTime===current.startTime&&!visibleBoundary(current.sourceFortunes[0],category)&&signature(previous)===signature(current)){
      previous.endTime=current.endTime;previous.sourceFortunes.push(...current.sourceFortunes);
      previous.editorialBridges.push(...current.editorialBridges);carryMilestones(previous,...(current.periodAdvice.milestones??[]));result.splice(i,1);i--;
    }
  }
  // Keep the chronological partition used by the current card and the
  // timeline identical. Only residual periods are presented as supplements.
  for(const period of result){
    const {important,events}=describeImportantEvents(period);
    if(events.length)period.importantEvents=events;
    if(periodDuration(period)<minimumAdviceMinutes)period.shortPeriod={kind:important?"transition":"note",events};
    // Label the final displayed advice, not an astronomical event or a
    // hidden source. Equal-text merges may not enlarge a label's coverage.
    // A reviewed bridge already verifies the displayed source is active.
    const sameAdvice=period.sourceFortunes.filter(f=>signature(f)===signature(period));
    const labels=(period.periodAdvice.impact_labels??[]).filter(id=>
      (id!=="chance"||!period.shortPeriod)&&sameAdvice.every(f=>f.periodAdvice.impact_labels?.includes(id)));
    if(labels.length)period.impactLabels=labels;
  }
  return result;
}
 export function selectPresentedFortune(schedule,signIndex,now=new Date(),category="overall"){
   const t=ms(now);
   return presentationFortunes(schedule,signIndex,category).find(f=>ms(f.startTime)<=t&&t<ms(f.endTime))??null;
 }

