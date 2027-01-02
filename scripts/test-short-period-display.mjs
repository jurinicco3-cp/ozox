import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import "../engine/ephemeris-store.js";
import {loadConfigs} from "../engine/config-loader.js";
import {buildJsonSchedule} from "../engine/json-schedule-engine.js";
import {presentationFortunes,selectPresentedFortune,minimumAdviceMinutes} from "../engine/timetable-fortune.js";
import {renderFortune,renderPeriod,formatRange} from "../engine/fortune-page.js";
import {requiredBoundary} from "../engine/period-advice.js";

process.env.TZ="Asia/Tokyo";
globalThis.location={href:"https://test.invalid/oz/index.html"};
globalThis.fetch=async p=>new Response(await fs.readFile(p));
// Optional path to the previous implementation for exact presentation
// equality. The normal regression test also verifies the raw partition,
// boundaries, content, event timestamps, and shared renderer independently.
const baseline=process.argv[2]?await import(pathToFileURL(resolve(process.argv[2],"engine/timetable-fortune.js"))):null;
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.className="";this.dataset={};this.text="";}
  set textContent(value){this.text=value;this.children=[];}
  get textContent(){return this.text+this.children.map(x=>x.textContent).join("");}
  append(...children){this.children.push(...children);}
  find(tag){return this.children.flatMap(x=>[...(x.tag===tag?[x]:[]),...x.find(tag)]);}
}
globalThis.document={createElement:tag=>new Element(tag)};
const cfg=await loadConfigs("./config/"),store=EphemerisStore.create("./data/ephemeris/",async u=>new Response(await fs.readFile("."+u.pathname.replace(/^\/oz/,""))));
const cats={overall:"timetable",love:"loveTimetable",work:"workTimetable",money:"moneyTimetable"};
const stats={raw:0,shown:0,regular:0,note:0,transition:0,eventRecords:0,merged:0,sharedRender:0,important:0,importantLong:0};
let exampleNote=false,exampleTransition=false;
for(let t=Date.parse("2026-12-22T00:00:00+09:00");t<=Date.parse("2027-02-28T00:00:00+09:00");t+=86400000){
  const a=new Date(t),b=new Date(t+86400000),s=await buildJsonSchedule(store,a,b,cfg);
  for(const [category,key] of Object.entries(cats))for(let sign=0;sign<12;sign++){
    const periods=presentationFortunes(s,sign,category),prior=baseline?.presentationFortunes(s,sign,category);
    if(prior)assert.equal(periods.length,prior.length);
    const raw=s.blocks.map(block=>block[key][sign]);
    assert.deepEqual(periods.flatMap(p=>p.sourceFortunes),raw);
    stats.raw+=raw.length;
    assert.equal(periods[0].startTime,s.startTime);assert.equal(periods.at(-1).endTime,s.endTime);
    for(let i=0;i<periods.length;i++){
      const p=periods[i],d=p.periodAdvice;
      stats.shown++;stats.merged+=p.editorialBridges.length;
      if(i)assert.equal(periods[i-1].endTime,p.startTime);
      if(prior){
        const strip=({shortPeriod,importantEvents,impactLabels,...original})=>original;
        assert.deepEqual(strip(p),strip(prior[i]),"presentation-only change");
      }
      const short=Date.parse(p.endTime)-Date.parse(p.startTime)<minimumAdviceMinutes*60000;
      assert.equal(!!p.shortPeriod,short);
      const ui=renderPeriod(p,s.endTime),summary=ui.children[0],card=ui.children[1];
      const expected=[];
      for(const raw of p.sourceFortunes)for(const c of raw.allInfluences.filter(requiredBoundary)){
        for(const e of [c.evidence.event,...(c.evidence.events??[]),...(c.evidence.exactEvents??[])].filter(Boolean)){
          const exactTime=e.exactTime??e.utc,pt=Date.parse(exactTime);
          if(pt>=Date.parse(raw.startTime)&&pt<Date.parse(raw.endTime))expected.push([e.type==="voc_start"?"月のボイドタイム開始":c.title,exactTime]);
        }
      }
      const eventKey=xs=>[...new Set(xs.map(x=>JSON.stringify(x)))].sort();
      assert.deepEqual(eventKey((p.importantEvents??[]).map(e=>[e.title,e.exactTime])),eventKey(expected));
      const names={chance:"チャンス",caution:"注意",change:"変化",review:"見直し"};
      const badges=n=>n.find("span").filter(el=>el.className.startsWith("impact-tag "));
      const labels=p.impactLabels??[];
      assert.deepEqual(badges(summary).map(n=>n.textContent),labels.map(id=>names[id]));
      assert.equal(badges(card).length,0,"impact labels belong only in the timeline summary");
      assert.ok(!summary.find("span").some(el=>el.className==="important-tag"));
      assert.ok(!card.find("p").some(el=>["short-caption","important-caption"].includes(el.className)));
      if(expected.length){stats.important++;if(!short)stats.importantLong++;}
      assert.ok(!summary.textContent.includes("短い補足")&&!card.textContent.includes("短い補足"));
      assert.equal(summary.textContent,formatRange(p,s.endTime)+labels.map(id=>names[id]).join("")+d.stars.join("・"));
      assert.equal(summary.find("time").length,0,"point instants are only in the expanded details");
      if(!short){
        stats.regular++;
        assert.equal(ui.className,"period");
        continue;
      }
      const important=p.sourceFortunes.some(f=>f.allInfluences.some(requiredBoundary));
      assert.equal(p.shortPeriod.kind,important?"transition":"note");
      stats[p.shortPeriod.kind]++;
      assert.deepEqual(eventKey(p.shortPeriod.events.map(e=>[e.title,e.exactTime])),eventKey(expected));
      assert.equal(p.shortPeriod.events.length,eventKey(expected).length);
      if(important)assert.ok(p.shortPeriod.events.length);
      stats.eventRecords+=p.shortPeriod.events.length;
      assert.match(ui.className,important?/period-transition/:/period-note/);
      assert.ok(!labels.includes("chance"),"no chance prompt for short periods");
      for(const e of p.shortPeriod.events){
        assert.ok(d.influenceIds.includes(e.source_id)||d.milestones?.some(m=>m.source_id===e.source_id),"point source remains in the selected interpretation");
        assert.ok(!card.find("time").some(el=>el.dateTime===e.exactTime),"no duplicate point-time row in the short card");
      }
      assert.ok(card.textContent.includes(d.meaning)&&card.textContent.includes(d.guidance)&&card.textContent.includes(d.hint));
      if(d.caution_hint)assert.ok(card.textContent.includes(d.caution_hint));
      if(d.companion_hint)assert.ok(card.textContent.includes(d.companion_hint));
      if(d.actions.length)assert.ok(card.textContent.includes("参考になる行動"));
      assert.ok(!card.textContent.includes("おすすめの行動"));
      assert.ok(card.textContent.includes("短い時間帯なので、過ごし方の参考にしましょう。"));
      for(const action of d.actions)assert.ok(card.textContent.includes(action.label));
      for(const instant of [Date.parse(p.startTime),Date.parse(p.endTime)-1]){
        const current=selectPresentedFortune(s,sign,instant,category);
        assert.deepEqual(current.shortPeriod,p.shortPeriod);
        assert.equal(renderFortune(current,s.endTime).textContent,card.textContent);stats.sharedRender++;
      }
      if(category==="overall"&&sign===0&&formatRange(p,s.endTime)==="02:00〜02:01"&&a.getDate()===24&&a.getMonth()===11){
        assert.equal(p.shortPeriod.kind,"note");assert.match(summary.textContent,/月と木星のセクスタイル/);exampleNote=true;
      }
      if(category==="overall"&&sign===0&&formatRange(p,s.endTime)==="07:12〜07:15"&&a.getDate()===28&&a.getMonth()===11){
        assert.equal(p.shortPeriod.kind,"transition");
        assert.equal(summary.textContent,"07:12〜07:15月の乙女座入り・月のボイドタイム終了");
        assert.doesNotMatch(card.textContent,/07:12:50/);
        assert.equal(card.find("h3").filter(el=>el.className==="star-title"&&el.textContent==="月の乙女座入り・月のボイドタイム終了").length,1);
        assert.ok(p.shortPeriod.events.every(e=>e.exactTime==="2026-12-27T22:12:50.843939Z"));
        exampleTransition=true;
      }
    }
  }
}
assert.ok(exampleNote&&exampleTransition);
// The card count depends on editorial text equality across adjacent blocks.
// The chronology and complete raw partition are asserted above.
assert.equal(stats.raw,55296);assert.equal(stats.shown,22043);assert.equal(stats.shown,stats.regular+stats.note+stats.transition);
assert.equal(stats.note,443);assert.equal(stats.transition,310);
assert.ok(stats.regular>0&&stats.importantLong>0);
console.log("PASS: unchanged chronology and source interpretations; brief references and exact transition times",stats);
