// Review draft: transparent, solar whole-sign theme relevance; not a lucky/unlucky score.
// Current influences are evaluated at the start of the reader's local day.
// Only active influences are selected; no standalone future-event callouts.
import {visibleMidtermPeriods,fullDate} from "./midterm-flow.js";
import {planets,signNames,solarHouse} from "./midterm-text.js";
import {overallDirection} from "./midterm-overall.js";
import {loveDirection} from "./midterm-love.js";
import {moneyDirection,moneyStarExplanation} from "./midterm-money.js";
import {workDirection,workStarExplanation} from "./midterm-work.js";
export const categoryLabels={overall:"総合運",love:"恋愛対人運",money:"金運",work:"仕事運"};
// house: [relevance, subject, heading, direction, specific action]
const themes={
  overall:{
    1:[4,"自分の生き方","自分の理想を現実にしていく時期","ありたい自分を具体的な形にする","自分が目指す方向を言葉にする"],
    2:[3,"自分の才能や価値観","自分の力を育てる時期","自分にとって価値のあるものを育てる","今持っている力をどこで活かせるか考える"],
    3:[2,"学びや情報の扱い方","視野を広げる時期","考え方や伝え方の幅を広げる","興味のあることを学び、日常に取り入れる"],
    4:[3,"暮らしや身近な人との関係","生活の土台を整える時期","安心して過ごせる生活の土台を築く","日常の中で大切にしたいことを選ぶ"],
    5:[3,"自分の才能や好きなこと","好きなことを自分の力にする時期","個性や才能を自分らしく活かす","これまで楽しんできたことから得意なことを見つける"],
    6:[3,"仕事の進め方や生活習慣","日々の取り組みを整える時期","無理なく続けられる習慣を作る","仕事や暮らしの手順を改善する"],
    7:[3,"人との関わり","人との関係を育てる時期","お互いを尊重できる関係を育てる","自分と相手が望む関わり方を確かめる"],
    8:[3,"人と共有するものや役割","協力のあり方を見直す時期","納得できる協力関係を築く","役割や約束を整理する"],
    9:[3,"学びや新しい経験","新しい可能性を探る時期","経験や知識を通じて視野を広げる","関心のある分野を深く学ぶ"],
    10:[4,"社会での役割や目標","これからの目標を形にする時期","今後目指す方向を具体的にする","長く続けたい目標を選ぶ"],
    11:[2,"仲間との活動や将来の計画","未来の選択肢を広げる時期","自分が本当に関わりたい活動を選ぶ","共通の目標を持てる人や活動に目を向ける"],
    12:[3,"心の整理や休息","自分の内面を整える時期","心に残っている思いを整理する","一人で考えをまとめる時間を取る"]
  },
  love:{
    1:[2,"自分が望む関係","自分の望みを大切にする時期","自分らしく人と関わる","自分が望む関係を言葉にする"],
    3:[2,"身近な人との会話","伝え方を育てる時期","気持ちを伝え合える関係を育てる","相手の話を聞き、自分の気持ちも伝える"],
    4:[3,"家族や親しい人との関係","身近な関係を育てる時期","安心して過ごせる関係を育てる","親しい人と過ごす時間を作る"],
    5:[4,"恋愛や人と過ごす喜び","自分が望む恋愛を見つめる時期","どんな人と過ごすことに喜びを感じるのかを見つめる","好きなことを一緒に楽しめる機会を作る"],
    7:[4,"パートナーや対等な関係","お互いを尊重できる関係を築く時期","お互いの意思を尊重できる関係を築く","互いの希望や考えを話し合う"],
    8:[3,"親密な関係や信頼","信頼を深める時期","安心して気持ちを分かち合える関係を育てる","お互いが無理なく話せることから気持ちを伝える"],
    11:[3,"友人や仲間とのつながり","自分に合うつながりを育てる時期","自分に合う人とのつながりを育てる","心から楽しめる交流や活動に参加する"],
    12:[2,"これまでの人間関係で感じてきたこと","自分の気持ちを整理する時期","自分が人との関係で本当に大切にしたいことを知る","これまでの経験から心地よい関わり方を考える"]
  },
  money:{
    2:[4,"収入やお金の使い方","お金と自分の力の使い方を整える時期","持っているものや能力を上手に活かす","収入と支出を整理し、自分に合う方法を選ぶ"],
    5:[2,"趣味や創作に活かしてきた才能","自分の得意なことを活かす時期","好きなことや得意なことを価値につなげる","得意なことを活かせる具体的な機会を探す"],
    6:[3,"日々の仕事や暮らしにかかる負担","収入や暮らしの土台を整える時期","日々の仕事や生活の効率を高める","仕事の手順や繰り返し発生する出費を見直す"],
    8:[4,"共有するお金や費用の分担","お金に関する取り決めを整える時期","お金の分担や約束を納得できる形にする","費用の分担や条件を確認する"],
    10:[3,"仕事を通じた収入の基盤","収入につながる力を育てる時期","これまでの技能や経験を収入につなげる方法を考える","自分の技能を活かせる役割や機会を探す"]
  },
  work:{
    1:[2,"自分の目標や働き方","目指す働き方を形にする時期","自分が目指す働き方を具体的にする","今後育てたい能力や続けたい仕事を選ぶ"],
    2:[3,"自分の技能や経験","持っている技能を活かす時期","自分の技能や経験を活かす方法を広げる","得意な仕事や身につけたい技能を整理する"],
    3:[3,"仕事に必要な学びや情報","新しい仕事の方法を探る時期","必要な知識や情報の扱い方を磨く","使いやすい道具や手順を試す"],
    5:[2,"創作や仕事に活かせる個性","個性を仕事に活かす時期","自分の発想や得意なことを仕事に活かす","これまでの経験から得意な仕事を選ぶ"],
    6:[4,"日々の仕事の進め方","仕事の進め方を改善する時期","仕事の手順や仕組みを整える","繰り返し困っている作業を一つずつ改善する"],
    7:[2,"取引先や仕事で関わる人","仕事での関係を整える時期","互いに納得できる協力関係を築く","役割や期待することを話し合う"],
    8:[2,"共同作業の役割や責任","仕事の分担を整える時期","共同作業の役割や負担を整理する","担当や引き受ける範囲を確認する"],
    9:[3,"専門知識や新しい経験","仕事に必要な力を広げる時期","専門的な知識や経験を増やす","関心のある分野の学びを仕事に結びつける"],
    10:[4,"仕事や社会での目標","仕事の目標を形にする時期","これから目指す仕事や役割を具体的にする","長く取り組める目標を選んで計画を立てる"],
    11:[3,"仲間との仕事や将来の計画","協力して目標を進める時期","共通の目標を持つ人との仕事を育てる","続けたい活動や自分の役割を整理する"]
  }
};
const affinities={
  overall:{mercury:1,venus:1,mars:2,jupiter:2,saturn:2,uranus:1,neptune:2,pluto:1},
  love:{mercury:2,venus:3,mars:1,jupiter:2,saturn:1,uranus:1,neptune:1,pluto:2},
  money:{mercury:1,venus:2,mars:2,jupiter:2,saturn:3,uranus:1,neptune:0,pluto:1},
  work:{mercury:2,venus:0,mars:3,jupiter:1,saturn:3,uranus:2,neptune:0,pluto:1}
};
const direct={
  mars:["積極的に取り組みたい気持ちが高まる","実際に手を動かす力が高まります"],
  jupiter:["新しい可能性が広がる","経験を広げる機会が増えやすくなります"],
  saturn:["時間をかけて現実的な形を作る","責任や課題に目を向け、着実に取り組むことがテーマです"],
  uranus:["これまでと違う方法を試す","新しい発想や従来と違う方法を取り入れたくなるでしょう"],
  neptune:["理想や望みを思い描く","自分の理想や思い描いていることに意識が向きます"],
  pluto:["これからも大切にするものを見極める","根本から見つめ直したくなるでしょう"]
};
const retro={
  mercury:["情報の扱い方や伝え方を見直す","過去のやり取りや情報の扱い方を振り返ることがテーマです"],
  venus:["自分が大切にしたいものを見つめ直す","何に喜びを感じ、何を大切にしたいのかを見つめ直す時期です"],
  mars:["これまでの力の使い方を見直す","力を注いできた方向や取り組み方を振り返る時期です"],
  jupiter:["これまで得た経験や才能を活かす","これまで広げてきた経験や可能性を振り返り、活かし方を考える時期です"],
  saturn:["引き受けてきた責任や取り組み方を見直す","引き受けてきた責任や続けてきた方法を見直す時期です"],
  uranus:["取り入れてきた変化を見直す","これまで取り入れてきた変化が自分に合っているかを確かめる時期です"],
  neptune:["理想や望みを見つめ直す","思い描いてきた理想と自分の現状を見つめ直す時期です"],
  pluto:["これまでの変化を見つめ直す","これまでの変化を振り返り、本当に大切なものを見極める時期です"]
};
const categoryOrder=["overall","love","money","work"];
const contains=(p,t)=>(p.start_utc===null||Date.parse(p.start_utc)<=t)&&(p.end_utc===null||t<Date.parse(p.end_utc));
function relevance(category,house,body){
  const theme=themes[category][house];
  if(!theme)return 0;
  // Creative talent is at most a supporting money theme; never infer an investment opportunity.
  if(category==="money"&&house===5&&!["jupiter","venus"].includes(body))return 0;
  if(category==="money"&&body==="neptune"&&theme[0]<4)return 0;
  if(category==="work"&&body==="neptune"&&theme[0]<4)return 0;
  // First-house love is a supporting self-awareness theme, not a romance prediction.
  if(category==="love"&&house===1&&!["venus","jupiter"].includes(body))return 0;
  return 2*theme[0]+affinities[category][body];
}
function evidenceAt(data,sign,category,t){
  const grouped=new Map();
  for(const p of data.periods.filter(p=>contains(p,t))){
    const group=grouped.get(p.body)??{};
    group[p.kind]=p;grouped.set(p.body,group);
  }
  return [...grouped.entries()].flatMap(([body,g])=>{
    const phase=g.retrograde?.phases.find(p=>contains(p,t)),planetSign=phase?.sign_index??g.residence?.sign_index;
    if(planetSign===undefined)return [];
    const house=solarHouse(sign,planetSign),score=relevance(category,house,body);
    if(!score)return [];
    return [{body,sign:planetSign,house,score,theme:themes[category][house],retro:!!phase}];
  }).sort((a,b)=>b.score-a.score||a.house-b.house||Object.keys(planets).indexOf(a.body)-Object.keys(planets).indexOf(b.body));
}
function select(items,category){
  // Variable count; weak links never fill a quota. A supporting theme is only
  // retained within three points of the strongest. Maximum four for brevity.
  if(!items.length||items[0].score<6)return [];
  return items.filter(p=>p.score>=Math.max(6,items[0].score-4)).slice(0,category==="overall"?4:3);
}
// The daily interpretation changes only on the first local midnight at or
// after a residence, station or retrograde-sign boundary. Compare the ordered
// selected evidence, not the unfiltered astronomical periods.
const periodCache=new WeakMap();
const midnight=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const dayShift=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
function effectiveDay(iso){
  const instant=new Date(iso),day=midnight(instant);
  return +day<+instant?+dayShift(day,1):+day;
}
function summaryRuns(data,sign,category){
  let cached=periodCache.get(data);
  if(!cached){
    const from=effectiveDay(data.coverage_start_utc),until=effectiveDay(data.coverage_end_utc);
    const boundaries=new Set([from,until]);
    for(const p of data.periods){
      for(const part of [p,...(p.phases??[])]){
        for(const iso of [part.start_utc,part.end_utc]){
          if(iso===null)continue;
          const day=effectiveDay(iso);
          if(from<day&&day<until)boundaries.add(day);
        }
      }
    }
    cached={days:[...boundaries].sort((a,b)=>a-b),series:new Map()};
    periodCache.set(data,cached);
  }
  const key=sign+"|"+category;
  if(cached.series.has(key))return cached.series.get(key);
  const runs=[];
  for(let i=0;i<cached.days.length-1;i++){
    const from=cached.days[i],until=cached.days[i+1];
    const selection=select(evidenceAt(data,sign,category,from),category);
    const signature=selection.map(p=>p.body+":"+p.sign+":"+p.retro).join("|");
    if(runs.at(-1)?.signature===signature)runs.at(-1).until=until;
    else runs.push({from,until,signature});
  }
  const first=cached.days[0],last=cached.days.at(-1);
  const result=runs.map(r=>({...r,start:r.from===first?null:r.from,end:r.until===last?null:+dayShift(new Date(r.until),-1)}));
  cached.series.set(key,result);
  return result;
}
export function midtermSummaryPeriod(data,sign,category="overall",now=new Date()){
  if(!Number.isInteger(sign)||sign<0||sign>11||!categoryOrder.includes(category))throw Error("中期運勢の指定が不正です");
  const t=+midnight(now);
  const r=summaryRuns(data,sign,category).find(r=>r.from<=t&&t<r.until);
  if(!r?.signature)return null;
  const a=r.start===null?null:new Date(r.start),b=r.end===null?null:new Date(r.end);
  let label;
  if(!a&&!b)label="期間の開始日・終了日は未収録";
  else if(!a)label="開始日未収録〜"+fullDate(b);
  else if(!b)label=fullDate(a)+"〜終了日未収録";
  else if(+a===+b)label=fullDate(a);
  else label=fullDate(a)+"〜"+(a.getFullYear()===b.getFullYear()?b.getMonth()+1+"月"+b.getDate()+"日":fullDate(b));
  return {start:r.start,end:r.end,label};
}
function title(p){return planets[p.body][0]+"の"+signNames[p.sign]+(p.retro?"での逆行":"滞在");}
// Short explanations preserve the selected house as well as the planet's direction.
function explanation(p,category){
  const [,topic]=p.theme;
  if(category==="overall"&&p.house===1&&p.body==="saturn"&&!p.retro)return "自分の目標や生き方を現実的な形にしていく。";
  if(category==="overall"&&p.house===1&&p.body==="neptune"&&!p.retro)return "ありたい自分や将来の理想を思い描く。";
  if(category==="overall"&&p.house===5&&p.body==="jupiter"&&p.retro)return "自分の才能や好きなことを振り返り、活かし方を考える。";
  if(category==="love"){
    if(p.house===5&&p.body==="jupiter"&&p.retro)return "これまでの出会いや楽しかった経験から、自分が望む関係を見つめ直す。";
    if(p.house===11&&p.body==="pluto"&&!p.retro)return "友人や仲間の中で、本当に大切にしたい関係を見極める。";
    const loveTopic=p.theme[1];
    const effects=p.retro?{mercury:"これまでのやり取りや伝え方を振り返る",venus:"何に喜びを感じるかを見つめ直す",mars:"力を注いできた関わり方を見直す",jupiter:"これまでの交流から得た気づきを活かす",saturn:"引き受けてきた責任や約束を見直す",uranus:"取り入れてきた変化が互いに合うかを確かめる",neptune:"思い描いてきた理想と実際の関係を見つめる",pluto:"これまでの変化を振り返り、本当に大切なものを見極める"}:{mars:"自分から行動したい気持ちが高まる",jupiter:"交流から新しい可能性を見つける",saturn:"時間をかけて信頼を育てる",uranus:"互いに合う新しい関わり方を探す",neptune:"理想とする関係を思い描く",pluto:"本当に大切にしたいことを深く見つめ直す"};
    return loveTopic+"について、"+effects[p.body]+"。";
  }
  if(category==="money")return moneyStarExplanation(p);
  if(category==="work")return workStarExplanation(p);
  if(p.body==="mars"&&p.house===6&&!p.retro)return "仕事の進め方や生活習慣を改善する。";
  if(p.body==="mars"&&p.house===12)return p.retro?"心に残る思いへの向き合い方や、これまでの力の使い方を振り返る。":"心に残っている思いに向き合いたい気持ちが高まる。";
  // The specific life area remains visible, even for less frequent combinations.
  return topic+"について、"+(p.retro?retro[p.body]:direct[p.body])[1]+"。";
}
export function buildMidtermSummary(data,sign,category="overall",now=new Date()){
  if(!Number.isInteger(sign)||sign<0||sign>11||!categoryOrder.includes(category))throw Error("中期運勢の指定が不正です");
  const range=visibleMidtermPeriods(data,now),t=+range.window.today;
  if(!range.available)return {available:false};
  const current=select(evidenceAt(data,sign,category,t),category);
  const stars=current.map(p=>({body:p.body,house:p.house,title:title(p),text:explanation(p,category)}));
  if(!current.length)return {available:true,category,heading:"",text:category==="money"?"今はお金に特に強く関わる中期の星の動きは目立っていません。日々のお金の使い方は、時間割運勢を参考にしてみましょう。":"現在の主な中期の星の動きからは、この運勢に特に強く結びつくテーマは見つかっていません。日々の運勢を参考にしてみましょう。",stars};
  if(category==="overall"){const {heading,text}=overallDirection(current,sign);return {available:true,category,heading,text,stars};}
  if(category==="love"){const {heading,text}=loveDirection(current);return {available:true,category,heading,text,stars};}
  if(category==="money"){const {heading,text}=moneyDirection(current);return {available:true,category,heading,text,stars};}
  const {heading,text}=workDirection(current);return {available:true,category,heading,text,stars};
}
