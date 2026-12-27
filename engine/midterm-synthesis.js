// For generated (not explicitly reviewed) combinations, retain the actual
// house, planet and motion of each selected supporting influence. Combine
// Saturn/Neptune in a shared area when both are selected, without claiming
// an astronomical aspect or inventing extra influences.
const pairBodies=["saturn","neptune"];
export function hasLeadingSaturnNeptune(current){
  const lead=current[0];
  return pairBodies.includes(lead.body)&&pairBodies.every(body=>current.some(p=>p.house===lead.house&&p.body===body&&!p.retro));
}
function pairClause(saturn,neptune){
  const topic=saturn.theme[1]+"について、";
  if(saturn.retro&&neptune.retro)return topic+"これまで描いた理想や引き受けてきた責任を見つめ直す";
  if(saturn.retro)return topic+"思い描く理想に照らして、これまでの責任や方法を見直す";
  if(neptune.retro)return topic+"これまで描いた理想を振り返り、実際に続けられる形を作る";
  return topic+"思い描く理想と実際の条件を確かめ、着実に形にする";
}
export function supportingClauses(current,headline,jointLead=false){
  const lead=current[0];
  const remaining=current.filter((p,index)=>index!==0&&!(jointLead&&p.house===lead.house&&pairBodies.includes(p.body)));
  const used=new Set(),out=[];
  for(const p of remaining){
    if(used.has(p))continue;
    const same=remaining.filter(q=>q.house===p.house&&!used.has(q));
    const saturn=same.find(q=>q.body==="saturn"),neptune=same.find(q=>q.body==="neptune");
    if(pairBodies.includes(p.body)&&saturn&&neptune){
      used.add(saturn);used.add(neptune);
      out.push({phrase:pairClause(saturn,neptune),sources:[saturn,neptune]});
    }else{
      used.add(p);
      const phrase=headline(p).replace(/時期$/,"");
      if(!phrase||phrase.includes("undefined"))throw Error("補助的な星の解釈がありません");
      out.push({phrase,sources:[p]});
    }
  }
  return out;
}
export function supportingText(current,headline,jointLead=false){
  const clauses=supportingClauses(current,headline,jointLead).map(p=>p.phrase);
  if(clauses.length===0)return "";
  if(clauses.length===1)return "また、"+clauses[0]+"ことにも目を向けてみましょう。";
  if(clauses.length===2)return "あわせて、"+clauses[0]+"ことや、"+clauses[1]+"ことも大切にしてみましょう。";
  // Overall fortune may have three supporting themes. Keep each sentence
  // short rather than chaining three nominal clauses with repeated particles.
  return "また、"+clauses[0]+"ことにも目を向けてみましょう。"+clauses[1]+"ことや、"+clauses[2]+"ことも今後の方向を考えるヒントにしてみましょう。";
}
