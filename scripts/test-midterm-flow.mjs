import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {deriveMidtermData,validateMidtermData,midtermWindow,visibleMidtermPeriods,residenceBodies,retrogradeBodies,periodLabel,exactPeriodLabel} from "../engine/midterm-flow.js";
import {describeMidterm,solarHouse,pageSignNames} from "../engine/midterm-text.js";
import {renderMidterm} from "../engine/midterm-view.js";
import {buildMidtermSummary,categoryLabels,midtermSummaryPeriod} from "../engine/midterm-summary.js";
import {overallHeadline} from "../engine/midterm-overall.js";
import {loveHeadline} from "../engine/midterm-love.js";
import {moneyHeadline} from "../engine/midterm-money.js";
import {workHeadline} from "../engine/midterm-work.js";
import {hasLeadingSaturnNeptune,supportingClauses,supportingText} from "../engine/midterm-synthesis.js";
import "../engine/ephemeris-store.js";
process.env.TZ="Asia/Tokyo";
const root=new URL("../",import.meta.url),base=new URL("data/ephemeris/",root);
globalThis.location={href:root.href};
const store=EphemerisStore.create(base.href,async url=>new Response(await readFile(url)));
const data=JSON.parse(await readFile(new URL("config/midterm-periods.json",root),"utf8"));
assert.equal(validateMidtermData(data),true);
const start=Date.parse(data.coverage_start_utc),end=Date.parse(data.coverage_end_utc);
const rebuilt=await deriveMidtermData(store,new Date(start),new Date(end));
assert.deepEqual(data.periods,rebuilt.periods,"all generated periods match the real ephemeris");
for(const source of data.source){
  const m=JSON.parse(await readFile(new URL(`${source.year}/manifest.json`,base),"utf8"));
  assert.equal(source.kernel_sha256,m.kernel_sha256);assert.equal(source.events_sha256,m.files["events.json"]);assert.equal(source.positions_sha256,m.files["positions.json"]);
}
const contains=(p,t)=>(p.start_utc===null||Date.parse(p.start_utc)<=t)&&(p.end_utc===null||t<Date.parse(p.end_utc));
const midnight=(d,n=0)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
let days=0,checks=0,shown=0;
for(let day=new Date("2026-01-02T00:00:00+09:00");+day<end;day=midnight(day,1)){
  if(day.getFullYear()>2027)break;
  const result=visibleMidtermPeriods(data,day),t=+day;
  assert.ok(result.available);assert.ok(result.todayPercent>31&&result.todayPercent<35);days++;
  for(const body of residenceBodies){
    const period=result.items.filter(p=>p.body===body&&p.kind==="residence"&&contains(p,t));
    assert.equal(period.length,1);assert.equal(period[0].sign_index,store.position(body,t).sign_index);checks++;
  }
  for(const body of retrogradeBodies){
    const retro=result.items.filter(p=>p.body===body&&p.kind==="retrograde"&&contains(p,t));
    assert.equal(!!retro.length,store.retrograde(body,t));
    if(retro.length){const phase=retro[0].phases.filter(p=>contains(p,t));assert.equal(phase.length,1);assert.equal(phase[0].sign_index,store.position(body,t).sign_index);}
    checks++;
  }
  for(const p of result.items){
    assert.ok(0<=p.left&&p.left<p.right&&p.right<=100);shown++;
    assert.equal(p.state===0,contains(p,t));
    if(p.continuesBefore)assert.equal(p.left,0);
    if(p.continuesAfter)assert.equal(p.right,100);
  }
}
assert.equal(days,729);
// Preserve every relevant astronomical transition, with exact recorded UTC.
for(const e of store.events(start,end,"ingress").filter(e=>residenceBodies.includes(e.body))){
  assert.ok(data.periods.some(p=>p.kind==="residence"&&p.body===e.body&&p.start_utc===e.utc&&p.sign_index===e.to_sign));
  assert.ok(data.periods.some(p=>p.kind==="residence"&&p.body===e.body&&p.end_utc===e.utc&&p.sign_index===e.from_sign));
}
for(const e of store.events(start,end,"station").filter(e=>retrogradeBodies.includes(e.body))){
  assert.ok(data.periods.some(p=>p.kind==="retrograde"&&p.body===e.body&&(e.retrograde?p.start_utc:p.end_utc)===e.utc));
}
let interpretations=0;
for(const p of data.periods){
  const texts=Array.from({length:12},(_,i)=>describeMidterm(p,i));
  for(const [i,t] of texts.entries()){
    assert.ok(t.title&&t.meaning);assert.ok(t.impacts.length&&t.impacts.every(x=>x.text&&x.house===solarHouse(i,x.sign_index)));interpretations++;
  }
  assert.equal(new Set(texts.map(t=>t.impacts.map(x=>x.text).join("|"))).size,12,"all signs receive a distinct solar-house theme");
}
const sample=new Date("2026-12-27T09:00:00+09:00"),view=visibleMidtermPeriods(data,sample);
assert.equal(view.items.length,13);assert.equal(view.items.filter(x=>x.state===0).length,8);
assert.equal(view.items.filter(x=>x.state===1).length,3);assert.equal(view.items.filter(x=>x.state===2).length,2);
assert.equal(view.window.start.getDate(),27);assert.equal(view.window.start.getMonth(),10);
assert.equal(view.window.end.getDate(),27);assert.equal(view.window.end.getMonth(),1);
assert.equal(midtermWindow(new Date(2027,2,31)).start.getDate(),28);
assert.equal(midtermWindow(new Date(2027,0,31)).next.getDate(),28);
assert.ok(visibleMidtermPeriods(data,new Date(2027,11,31)).limited);
assert.ok(!visibleMidtermPeriods(data,new Date(2028,2,1)).available);
const mercury=view.items.find(p=>p.body==="mercury"&&p.kind==="retrograde");
assert.equal(periodLabel(mercury),"2/10〜3/3");assert.equal(mercury.phases.length,2);assert.match(exactPeriodLabel(mercury),/2027年2月10日〜2027年3月3日/);
const jupiter=view.items.find(p=>p.body==="jupiter"&&p.kind==="residence");assert.ok(jupiter.continuesBefore&&jupiter.continuesAfter);
const invalid=structuredClone(data);invalid.periods.find(p=>p.kind==="residence").sign_index=12;assert.throws(()=>validateMidtermData(invalid));

// DOM contract of the actual production renderer, without requiring a browser.
class Element{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};this.text="";this.open=false;}
  append(...children){this.children.push(...children);}
  setAttribute(k,v){this.attrs[k]=v;}
  set textContent(t){this.text=t;this.children=[];}
  get textContent(){return this.text+this.children.map(e=>e.textContent).join("");}
}
globalThis.document={createElement:tag=>new Element(tag)};
const cats=Object.keys(categoryLabels);
let summaries=0,empty=0,max=0;
for(let day=new Date("2026-01-02T00:00:00+09:00");+day<end;day=midnight(day,1)){
  if(day.getFullYear()>2027)break;
  for(let i=0;i<12;i++)for(const c of cats){
    const v=buildMidtermSummary(data,i,c,day);
    assert.ok(v.available&&v.text);
    assert.ok([...v.text.matchAll(/(?:時期|期間)です。/g)].length<=1,"avoid repeated period endings");
    assert.ok([...v.text.matchAll(/みましょう。/g)].length<3,"avoid repeated suggestion endings");
    assert.ok([...v.text.matchAll(/見(?:つめ)?直[すし]/g)].length<3,"avoid repeated review wording");
    assert.equal(v.category,c);assert.ok(v.stars.length<=(c==="overall"?4:3));
    assert.equal(new Set(v.stars.map(p=>p.body)).size,v.stars.length);
    for(const p of v.stars){
      const active=data.periods.filter(q=>q.body===p.body&&contains(q,+day));
      assert.ok(active.length);
      const phase=active.find(q=>q.kind==="retrograde")?.phases.find(q=>contains(q,+day));
      const actualSign=phase?.sign_index??active.find(q=>q.kind==="residence")?.sign_index;
      assert.equal(p.house,solarHouse(i,actualSign));
      assert.equal(p.title.includes("逆行"),!!phase);
      assert.ok(p.text);
    }
    assert.equal(Object.hasOwn(v,"next"),false,"no isolated future-event callout");
    if(!v.stars.length)empty++;
    max=Math.max(max,v.stars.length);summaries++;
  }
}
assert.equal(summaries,729*48);
// Independently group the full rendered summaries day by day, including the
// final supported local midnight; compare every day to the boundary-based interval.
let periodChecks=0,openStart=0,openEnd=0;
for(let i=0;i<12;i++)for(const c of cats){
  const rows=[];
  let first=midnight(new Date(start));
  if(+first<start)first=midnight(first,1);
  for(let day=first;+day<end;day=midnight(day,1)){
    const view=buildMidtermSummary(data,i,c,day);
    const key=JSON.stringify(view);
    if(rows.at(-1)?.key===key)rows.at(-1).end=+day;
    else rows.push({key,start:+day,end:+day,hasStars:view.stars.length>0});
  }
  for(const [index,row] of rows.entries()){
    const a=index===0?null:row.start,b=index===rows.length-1?null:row.end;
    for(let day=new Date(row.start);+day<=row.end;day=midnight(day,1)){
      const actual=midtermSummaryPeriod(data,i,c,day);
      if(!row.hasStars)assert.equal(actual,null);
      else{
        assert.equal(actual.start,a);assert.equal(actual.end,b);assert.ok(actual.label);
        if(a===null)openStart++;if(b===null)openEnd++;
      }
      periodChecks++;
    }
  }
}
assert.ok(openStart>0&&openEnd>0);
const samplePeriods={overall:"2026年12月14日〜2027年1月10日",love:"2026年12月14日〜2027年2月10日",money:"2026年12月14日〜2027年1月10日",work:"2026年12月12日〜2027年1月10日"};
for(const c of cats)assert.equal(midtermSummaryPeriod(data,0,c,sample).label,samplePeriods[c]);
assert.equal(midtermSummaryPeriod(data,0,"overall",new Date("2028-01-03T09:00:00+09:00")),null);
console.log("PASS: "+periodChecks+" independent daily interpretation period checks; open coverage edges "+openStart+"/"+openEnd);
const mixedMotion=buildMidtermSummary(data,8,"work",new Date("2027-05-15T09:00:00+09:00"));
assert.match(mixedMotion.text,/自分から仕事を進めたい気持ち/);
assert.match(mixedMotion.text,/仕事の情報や考え方の変化を振り返る/);
assert.match(mixedMotion.text,/個性や得意なことを仕事で着実に育てる/);
const todayAries=Object.fromEntries(cats.map(c=>[c,buildMidtermSummary(data,0,c,sample)]));
assert.deepEqual(todayAries.overall.stars.map(p=>p.body),["saturn","neptune","jupiter","mars"]);
assert.deepEqual(todayAries.love.stars.map(p=>p.body),["jupiter","pluto"]);
assert.deepEqual(todayAries.money.stars.map(p=>p.body),["mars","jupiter"]);
assert.deepEqual(todayAries.work.stars.map(p=>p.body),["mars","uranus","saturn"]);
// The planet and its direction, not the house alone, determine the heading.
// Actual combinations with an unchanged main planet but a changed supporting motion.
const samples=[
  [5,"overall","2027-02-22","2027-04-02","mars",/心に残る思いへの向き合い方を見直す/,/心に残ることに向き合う/],
  [8,"love","2026-09-12","2026-08-12","uranus",/変化してきた関係を見つめ直す/,/お互いに合う新しい関係を探す/]
];
for(const [sign,c,dateR,dateD,body,rxText,directText] of samples){
  const r=buildMidtermSummary(data,sign,c,new Date(dateR+"T09:00:00+09:00"));
  const d=buildMidtermSummary(data,sign,c,new Date(dateD+"T09:00:00+09:00"));
  assert.equal(r.heading,d.heading);
  assert.ok(r.stars.find(p=>p.body===body).title.includes("逆行"));
  assert.ok(!d.stars.find(p=>p.body===body).title.includes("逆行"));
  assert.match(r.text,rxText);assert.match(d.text,directText);assert.notEqual(r.text,d.text);
}
const planet=(body,house,retro=false)=>({body,house,retro,theme:[3,"仕事や生活"]});
const lead=planet("uranus",10);
for(const sr of [false,true])for(const nr of [false,true]){
  const sat=planet("saturn",8,sr),nep=planet("neptune",8,nr),mars=planet("mars",12,true),current=[lead,sat,nep,mars];
  assert.equal(hasLeadingSaturnNeptune(current),false);
  const clauses=supportingClauses(current,overallHeadline);
  assert.deepEqual(clauses.flatMap(p=>p.sources),[sat,nep,mars]);
  assert.equal(clauses.length,2);
  assert.ok(supportingText(current,overallHeadline).includes(clauses[0].phrase));
}
const jointLead=[planet("saturn",1),planet("neptune",1),planet("mars",6)];
assert.equal(hasLeadingSaturnNeptune(jointLead),true);
assert.deepEqual(supportingClauses(jointLead,overallHeadline,true).flatMap(p=>p.sources),[jointLead[2]]);
const nonJoint=[planet("mars",1),planet("saturn",1),planet("neptune",1)];
assert.equal(hasLeadingSaturnNeptune(nonJoint),false);
assert.equal(supportingClauses(nonJoint,overallHeadline).flatMap(p=>p.sources).length,2);
const currentWork=Array.from({length:12},(_,i)=>buildMidtermSummary(data,i,"work",sample));
assert.equal(new Set(currentWork.map(v=>v.heading)).size,12);
assert.equal(currentWork[0].heading,"目指す働き方に向けて仕事を整える時期");
assert.equal(currentWork[1].heading,"社会での役割や仕事の目標を根本から見直す時期");
assert.equal(currentWork[5].heading,"これまでの働き方を見直し、自分に合う方向を探す時期");
assert.equal(currentWork[8].heading,"仕事の目標に向けて行動する時期");
for(const body of retrogradeBodies)for(const house of [1,2,3,5,6,7,8,9,10,11]){
  const r=workHeadline({body,house,retro:true});assert.ok(r&&!r.includes("undefined"));
  if(residenceBodies.includes(body)){const d=workHeadline({body,house,retro:false});assert.ok(d&&!d.includes("undefined"));assert.notEqual(d,r);}
}
const currentMoney=Array.from({length:12},(_,i)=>buildMidtermSummary(data,i,"money",sample));
assert.deepEqual(currentMoney.flatMap((v,i)=>v.stars.length?[]:[i]),[2,6]);
assert.equal(new Set(currentMoney.filter(v=>v.stars.length).map(v=>v.heading)).size,10);
assert.equal(currentMoney[1].heading,"お金や才能の活かし方を見直す時期");
assert.equal(currentMoney[4].heading,"自分の力を積極的に活かす時期");
assert.equal(currentMoney[10].heading,"お金に関する取り決めを自分から整える時期");
for(const body of retrogradeBodies)for(const house of [2,5,6,8,10]){
  const r=moneyHeadline({body,house,retro:true});assert.ok(r&&!r.includes("undefined"));
  if(residenceBodies.includes(body)){const d=moneyHeadline({body,house,retro:false});assert.ok(d&&!d.includes("undefined"));assert.notEqual(d,r);}
}
const currentLove=Array.from({length:12},(_,i)=>buildMidtermSummary(data,i,"love",sample));
assert.equal(new Set(currentLove.map(v=>v.heading)).size,12);
assert.equal(currentLove[1].heading,"恋愛や人との交流に積極的になる時期");
assert.equal(currentLove[3].heading,"親しい人との関係を深く見つめる時期");
assert.equal(currentLove[4].heading,"これからの関係を根本から見つめ直す時期");
for(const body of retrogradeBodies)for(const house of [1,3,4,5,7,8,11,12]){
  const r=loveHeadline({body,house,retro:true});assert.ok(r&&!r.includes("undefined"));
  if(residenceBodies.includes(body)){const d=loveHeadline({body,house,retro:false});assert.ok(d&&!d.includes("undefined"));assert.notEqual(d,r);}
}
const currentOverall=Array.from({length:12},(_,i)=>buildMidtermSummary(data,i,"overall",sample));
assert.equal(new Set(currentOverall.map(v=>v.heading)).size,12);
assert.equal(currentOverall[0].heading,"自分の理想を現実にしていく時期");
assert.equal(currentOverall[2].heading,"自分に合う生き方を探る時期");
assert.equal(currentOverall[4].heading,"自分の可能性を再発見する時期");
assert.equal(currentOverall[5].heading,"自分の意思で行動する時期");
assert.equal(currentOverall[10].heading,"自分の生き方を根本から見つめ直す時期");
for(const body of retrogradeBodies)for(let house=1;house<=12;house++){
  const retro=overallHeadline({body,house,retro:true});assert.ok(retro&&!retro.includes("undefined"));
  if(residenceBodies.includes(body)){const direct=overallHeadline({body,house,retro:false});assert.ok(direct&&!direct.includes("undefined"));assert.notEqual(direct,retro);}
}
assert.equal(Object.hasOwn(todayAries.overall,"next"),false);
assert.doesNotMatch(todayAries.overall.text,/2027年1月10日/);
for(let i=0;i<12;i++)for(const c of cats){
  const elements=renderMidterm(data,i,c,sample),card=elements.find(e=>e.className==="midterm-card");
  assert.equal(card.className,"midterm-card");assert.equal(card.dataset.category,c);
  assert.equal(card.dataset.day,"2026-12-27");assert.match(card.textContent,new RegExp(categoryLabels[c]));
  const list=card.children.find(e=>e.className==="midterm-stars");
  const expected=buildMidtermSummary(data,i,c,sample);
  const period=midtermSummaryPeriod(data,i,c,sample);
  assert.equal(elements.length,period?2:1);
  if(period){assert.equal(elements[0].className,"midterm-period");assert.equal(elements[0].textContent,period.label);}
  assert.equal(!!period,!!expected.stars.length);
  assert.equal(list?.children.length??0,expected.stars.length);
  assert.ok(card.children.every(e=>e.tag!=="details"&&e.className!=="midterm-axis"&&e.className!=="midterm-upcoming"));
  for(const [idx,entry] of (list?.children??[]).entries())assert.equal(entry.dataset.body,expected.stars[idx].body);
}
assert.equal(buildMidtermSummary(data,0,"overall",new Date("2028-01-03T09:00:00+09:00")).available,false);
console.log(`PASS: ${days} days, ${checks} exact state checks, ${interpretations} sign interpretations, ${summaries} category summaries (empty: ${empty}, max current: ${max}), 48 category renderings, source dates and coverage boundaries.`);
