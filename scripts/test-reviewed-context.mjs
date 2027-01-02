import assert from "node:assert/strict";
import fs from "node:fs/promises";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {createInterpretationIndex} from "../engine/interpretation-data.js";
import {renderSemanticAdvice} from "../engine/semantic-prose.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes} from "../engine/timetable-fortune.js";

process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
const cfg=await loadConfigs("./config/"),before=structuredClone(cfg);
delete before.semanticProse.context_overrides;
const index=createInterpretationIndex(cfg),oldIndex=createInterpretationIndex(before);
const store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const rule=cfg.semanticProse.context_overrides.find(r=>r.id==="voc-mercury-retrograde-start");
const approved={
  "love": [
    "親しい人と最近話したことを振り返り、伝えそびれていた気持ちを言葉にしてみましょう。例えば、以前誘ってもらったとき都合が合わなかったなら、「誘ってくれてうれしかったよ。また一緒に行けたらいいね」と次に伝えたいことを整理してみて。水星逆行が示すやり取りの見直しは、すれ違いをそのままにせず大切な気持ちを伝えることにも活かせます。",
    "月のボイドタイムも重なる時間は、以前のやり取りから相手の今の気持ちを決めつけないようにしてみましょう。例えば、前回予定が合わなかったことが気になっていても、相手はまた誘いたいと思っているかもしれません。これからの希望は相手自身の言葉も聞いて、一緒に考えてみて。",
    [
      "reflection",
      "self_expression"
    ]
  ],
  "overall": [
    "普段の連絡や予定の管理で、思うようにいかなかったことを振り返ってみましょう。例えば、予定が決まったあと日時を探すことが多いなら、カレンダーの予定に場所や持ち物もまとめて記録する方法を考えてみて。水星逆行は情報の扱い方を見直す節目。次の自分が迷わないように、普段のやり方を少し整えることにも活かせます。",
    "月のボイドタイムも重なると、前の情報と今の情報を取り違えることに気をつけたい時間です。例えば、変更された予定があるなら、最新の日時を確認し、古い予定も残っていないか確かめてみましょう。必要な手続きは普段どおり進めてみて。",
    [
      "reflection",
      "planning"
    ]
  ],
  "work": [
    "最近何度も確認や差し戻しがあった業務を振り返ってみましょう。例えば、提出する書類に記入漏れがあったら、項目の説明や見本が分かりにくくなかったか手順を見直してみて。水星逆行が示す情報の見直しは、今後の行き違いやミスを減らす仕事の仕組みづくりにも活かせます。",
    "月のボイドタイムも重なる時間は、古い情報を最新の指示だと思い込まないようにしてみましょう。例えば、変更された手順を使うなら更新日を確認して、どの版を参照するか分かるようにしておくと安心です。必要な業務や締め切りは普段どおり進めてみて。",
    [
      "reflection",
      "process_improvement"
    ]
  ],
  "money": [
    "これまでの支払いで分かりにくかったことを振り返ってみましょう。例えば、無料期間のあるサービスを利用しているなら、申込時の案内を読み返して初回の請求日や金額を確認してみて。水星逆行は情報の扱いを見直す節目。お金に関する記録も、後から自分が迷わない形に整えておくことに活かせます。",
    "月のボイドタイムも重なる時間は、以前の案内を現在の条件だと思い込まないようにしてみましょう。例えば、料金が変わった場合は、通知の時期と新しい金額を公式の明細で確認してみて。必要な支払いは普段どおり進めながら、不明点を具体的に整理しましょう。",
    [
      "reflection",
      "checking"
    ]
  ]
};
const cats={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
let raw=0,changed=0,shown=0,shownChanged=0,synthetic=0;
const testedCategories=new Set(),orders=new Set(),byCategory={},shownByCategory={};
const count=(counts,c)=>{counts[c]=(counts[c]??0)+1;};
const verifyContent=(a,category)=>{
  const [hint,caution,actions]=approved[category];
  assert.equal(a.hint,hint);
  assert.equal(a.caution_hint,caution);
  assert.equal(a.hint_label,"星の力を活かすヒント");
  assert.deepEqual(a.actions.map(x=>x.id),actions);
};
const equalRest=(a,b)=>{
  const strip=d=>{const {hint,caution_hint,hint_label,actions,semanticTrace,...rest}=d;return rest;};
  const stripTrace=t=>{const {hint,context_review_id,caution,...rest}=t;return rest;};
  assert.deepEqual(strip(a),strip(b));
  assert.deepEqual(stripTrace(a.semanticTrace),stripTrace(b.semanticTrace));
};
const verify=(a,b,plan)=>{
  verifyContent(a,plan.category);
  assert.equal(a.semanticTrace.context_review_id,rule.id);
  assert.equal(a.semanticTrace.rule_id,null);
  assert.deepEqual(a.semanticTrace.hint.map(x=>x.source_id),plan.sources.map(x=>x.id));
  assert.ok(a.semanticTrace.hint.every(x=>x.application.kind==="reviewed_context"&&x.application.review_id===rule.id));
  assert.deepEqual(a.semanticTrace.caution.condition_ids,plan.required_conditions);
  assert.deepEqual(a.semanticTrace.caution.source_ids,[...new Set(plan.required_conditions.map(c=>c.source_id))]);
  assert.equal(a.semanticTrace.caution.text,a.caution_hint);
  for(const action of a.actions)assert.deepEqual(action.evidenceIds,plan.sources.map(x=>x.id));
  equalRest(a,b);
};
for(let t=Date.parse("2026-12-22T00:00:00+09:00");t<=Date.parse("2027-02-28T00:00:00+09:00");t+=86400000){
  const a=new Date(t),b=new Date(t+86400000);
  const s=await buildJsonSchedule(store,a,b,cfg),old=await buildJsonSchedule(store,a,b,before);
  assert.equal(s.blocks.length,old.blocks.length);
  for(let i=0;i<s.blocks.length;i++){
    const block=s.blocks[i],prior=old.blocks[i];
    assert.deepEqual(block.semanticPlans,prior.semanticPlans);
    for(const [category,key] of Object.entries(cats))for(let sign=0;sign<12;sign++){
      const f=block[key][sign],p=prior[key][sign],plan=block.semanticPlans[category][sign];
      const {periodAdvice:advice,...other}=f,{periodAdvice:previous,...previousOther}=p;
      assert.deepEqual(other,previousOther);raw++;
      const target=plan.sources.length===2&&plan.sources[1].role==="context"&&
        plan.sources.some(x=>x.interpretationId==="voc")&&plan.sources.some(x=>x.interpretationId==="station:mercury:retrograde");
      if(!target){assert.deepEqual(advice,previous);continue;}
      verify(advice,previous,plan);changed++;count(byCategory,category);orders.add(plan.sources[0].interpretationId);
      // The approved text works in both lifestyles, and must not match a
      // mere retrograde interval or a point outside the VOC interval.
      if(!testedCategories.has(category)){
        testedCategories.add(category);
        for(const quiet of [false,true]){
          const base={...f,quiet};
          verify(renderSemanticAdvice(base,plan,index),renderSemanticAdvice(base,plan,oldIndex),plan);
          for(const mutation of ["missing event","outside interval"]){
            const changedFortune=structuredClone(base),event=changedFortune.allInfluences.find(c=>c.id===plan.sources.find(x=>x.interpretationId==="station:mercury:retrograde").id);
            if(mutation==="missing event")delete event.evidence.event;
            else event.evidence.event.exactTime="2020-01-01T00:00:00Z";
            assert.deepEqual(renderSemanticAdvice(changedFortune,plan,index),renderSemanticAdvice(changedFortune,plan,oldIndex));
            synthetic++;
          }
        }
      }
    }
  }
  for(const category of Object.keys(cats))for(let sign=0;sign<12;sign++){
    const current=presentationFortunes(s,sign,category),previous=presentationFortunes(old,sign,category);
    assert.equal(current.length,previous.length);
    for(let i=0;i<current.length;i++){
      const p=current[i],q=previous[i];shown++;
      assert.equal(p.startTime,q.startTime);assert.equal(p.endTime,q.endTime);
      if(!p.periodAdvice.semanticTrace.context_review_id)assert.deepEqual(p.periodAdvice,q.periodAdvice);
      else{
        verifyContent(p.periodAdvice,category);
        equalRest(p.periodAdvice,q.periodAdvice);shownChanged++;count(shownByCategory,category);
      }
    }
  }
}
assert.equal(changed,48);assert.equal(shownChanged,48);assert.equal(synthetic,16);
assert.deepEqual(byCategory,{overall:12,love:12,work:12,money:12});
assert.deepEqual(shownByCategory,byCategory);
assert.deepEqual([...orders].sort(),["station:mercury:retrograde","voc"]);
for(const mutate of [
  r=>{r.basis.voc.hint+="変更";},
  r=>{r.event_id="retrograde:mercury";},
  r=>{r.applications.love.quiet.caution+="変更";},
  r=>{r.applications.love.day.actions=["date"];},
  r=>{r.applications.love.guidance="未承認の傾向";},
]){
  const invalid=structuredClone(cfg);mutate(invalid.semanticProse.context_overrides[0]);
  assert.throws(()=>createInterpretationIndex(invalid),/意味文章設定/);
}
console.log({raw,changed,shown,shownChanged,byCategory,shownByCategory,orders:[...orders],synthetic,invalidRejected:5});
