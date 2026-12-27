import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {deriveMidtermData,validateMidtermData,midtermWindow,visibleMidtermPeriods,residenceBodies,retrogradeBodies,periodLabel,exactPeriodLabel} from "../engine/midterm-flow.js";
import {describeMidterm,solarHouse,pageSignNames} from "../engine/midterm-text.js";
import {renderMidterm} from "../engine/midterm-view.js";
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
for(let i=0;i<12;i++){
  const elements=renderMidterm(data,i,sample),list=elements.find(e=>e.className==="midterm-list");
  assert.equal(list.children.length,13);
  for(const [index,entry] of list.children.entries()){
    assert.equal(entry.tag,"details");assert.equal(entry.open,false);
    assert.match(entry.children[1].textContent,new RegExp(pageSignNames[i]+"への影響"));
    assert.equal(entry.children[0].children[2].styles["--today"],`${view.todayPercent}%`);
    assert.equal(entry.dataset.body,view.items[index].body);
  }
}
console.log(`PASS: ${days} days, ${checks} exact state checks, ${shown} displayed bars, ${interpretations} sign interpretations, 12 sign renderings, source dates and coverage boundaries.`);
