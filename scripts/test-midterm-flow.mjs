import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {deriveMidtermData,validateMidtermData,midtermWindow,visibleMidtermPeriods,residenceBodies,retrogradeBodies,periodLabel,exactPeriodLabel} from "../engine/midterm-flow.js";
import {describeMidterm,solarHouse,pageSignNames} from "../engine/midterm-text.js";
import {renderMidterm} from "../engine/midterm-view.js";
import {buildMidtermSummary,categoryLabels} from "../engine/midterm-summary.js";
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
let summaries=0,empty=0,future=0,max=0;
for(let day=new Date("2026-01-02T00:00:00+09:00");+day<end;day=midnight(day,1)){
  if(day.getFullYear()>2027)break;
  for(let i=0;i<12;i++)for(const c of cats){
    const v=buildMidtermSummary(data,i,c,day);
    assert.ok(v.available&&v.text);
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
    if(v.next){
      future++;const label=v.next.date;
      const dates=data.periods.filter(q=>q.body===v.next.body).flatMap(q=>[q.start_utc,q.end_utc,...(q.phases??[]).map(x=>x.start_utc)]).filter(Boolean);
      assert.ok(dates.some(x=>Date.parse(x)>+day&&Date.parse(x)<+midtermWindow(day).end&&new Date(x).toLocaleDateString("ja-JP",{year:"numeric",month:"long",day:"numeric"})===label));
    }
    if(!v.stars.length)empty++;
    max=Math.max(max,v.stars.length);summaries++;
  }
}
assert.equal(summaries,729*48);
const todayAries=Object.fromEntries(cats.map(c=>[c,buildMidtermSummary(data,0,c,sample)]));
assert.deepEqual(todayAries.overall.stars.map(p=>p.body),["saturn","neptune","jupiter","mars"]);
assert.deepEqual(todayAries.love.stars.map(p=>p.body),["jupiter","pluto"]);
assert.deepEqual(todayAries.money.stars.map(p=>p.body),["mars","jupiter"]);
assert.deepEqual(todayAries.work.stars.map(p=>p.body),["mars","uranus","saturn"]);
assert.equal(todayAries.overall.next.title,"火星の逆行開始");
for(let i=0;i<12;i++)for(const c of cats){
  const elements=renderMidterm(data,i,c,sample),card=elements[0];
  assert.equal(card.className,"midterm-card");assert.equal(card.dataset.category,c);
  assert.equal(card.dataset.day,"2026-12-27");assert.match(card.textContent,new RegExp(categoryLabels[c]));
  const list=card.children.find(e=>e.className==="midterm-stars");
  const expected=buildMidtermSummary(data,i,c,sample);
  assert.equal(list?.children.length??0,expected.stars.length);
  assert.ok(card.children.every(e=>e.tag!=="details"&&e.className!=="midterm-axis"));
  for(const [idx,entry] of (list?.children??[]).entries())assert.equal(entry.dataset.body,expected.stars[idx].body);
}
assert.equal(buildMidtermSummary(data,0,"overall",new Date("2028-01-03T09:00:00+09:00")).available,false);
console.log(`PASS: ${days} days, ${checks} exact state checks, ${interpretations} sign interpretations, ${summaries} category summaries (empty: ${empty}, future: ${future}, max current: ${max}), 48 category renderings, source dates and coverage boundaries.`);
