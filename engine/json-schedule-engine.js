import {renderSemanticAdvice} from "./semantic-prose.js";
import {buildSemanticPlan} from "./semantic-integration.js";
import {compileMoneyEntries,buildMoneyFortune} from "./money-fortune.js";
import {compileWorkEntries,buildWorkFortune} from "./work-fortune.js";
import {compileLoveEntries,buildLoveFortune} from "./love-fortune.js";
import {buildTimetableBlock} from "./timetable-fortune.js";
import {annotateEvents,aspectWindows,signRelevance} from "./event-priority.js";
import {createInterpretationIndex} from "./interpretation-data.js";
import {lunarThemeMinimum} from "./period-advice.js";
import {buildTimeBlocks} from "./time-block-builder.js";
const wrap=x=>((x+180)%360+360)%360-180;
const ms=x=>new Date(x).getTime();
export function activeAspects(p,before,after,configs){
 const names=Object.keys(p.planets),out=[];
 for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
  const planetA=names[i],planetB=names[j];
  const separation=q=>Math.abs(wrap(q.planets[planetA].longitude-q.planets[planetB].longitude));
  const d=separation(p),a=separation(before),b=separation(after);
  for(const rule of configs.aspects.aspects){
   const orb=Math.abs(d-rule.angle);
   if(orb>rule.default_orb_degrees)continue;
   out.push({planetA,planetB,aspectType:rule.id,orb,applying:Math.abs(b-rule.angle)<Math.abs(a-rule.angle)});
  }
 }
 return out;
}
// The astronomical event/window boundaries remain exact as before. Sample
// the Moon's relative closeness on a quarter-hour editorial grid so that a
// change of dominant short-term theme cannot be hidden inside a long raw
// astronomical interval. No quarter-hour is claimed as an exact event.
function lunarAdviceTimeline(store,start,end,windows,configs){
 const lunar=windows.filter(w=>w.bodies.includes("moon"));
 const rules=new Map(configs.aspects.aspects.map(r=>[r.id,r]));
 const decay=configs.scoringRules.event_influence?.use_orb_decay!==false;
 const at=t=>{
  const p=store.calculatePositions(t).planets;
  const active=lunar.filter(w=>ms(w.startTime)<=t&&t<ms(w.endTime)).map(w=>{
   const r=rules.get(w.aspectType),[x,y]=w.bodies;
   const orb=Math.abs(Math.abs(wrap(p[x].longitude-p[y].longitude))-r.angle);
   return {key:w.bodies.join(":")+":"+w.aspectType,strength:decay?Math.max(0,Math.min(1,1-orb/r.default_orb_degrees)):1};
  }).filter(c=>c.strength>=lunarThemeMinimum).sort((a,b)=>b.strength-a.strength||a.key.localeCompare(b.key));
  return active[0]?.key??null;
 };
 const step=15*60000;
 const marker=(t,themeKey)=>({id:"lunar-advice-"+new Date(t).toISOString(),exactTime:new Date(t).toISOString(),type:"lunar_advice_boundary",editorial:true,themeKey});
 let previous=lunar.length?at(start):null;
 const out=[marker(start,previous)];
 if(!lunar.length)return out;
 for(let t=start+step;t<end;t+=step){
  const theme=at(t);
  if(theme!==previous){
   out.push(marker(t,theme));
   previous=theme;
  }
 }
 return out;
}
export function lunarAdviceBoundaries(store,start,end,windows,configs){return lunarAdviceTimeline(store,start,end,windows,configs).slice(1);}
export async function buildJsonSchedule(store,start,end,configs,{semanticProse=true}={}){
 const dictionary=createInterpretationIndex(configs);
 const loveEntries=compileLoveEntries(configs,dictionary);
 const work=compileWorkEntries(configs,dictionary);
 const money=compileMoneyEntries(configs,dictionary);
 const a=ms(start),b=ms(end);
 if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)throw Error("Invalid day");
 await store.prepare(a,b);
 const raw=store.events(a,b),voc=store.voc(a,b);
 const events=raw.map((e,i)=>({...e,id:"astro-"+i,exactTime:e.utc}));
 for(const [i,v] of voc.entries())for(const [type,t] of [["voc_start",v.start_utc],["voc_end",v.end_utc]])if(ms(t)>=a&&ms(t)<b)events.push({id:type+"-"+i,type,exactTime:t,utc:t});
 events.sort((x,y)=>x.exactTime.localeCompare(y.exactTime));
 const ranked=annotateEvents(events,store,configs.scoringRules);
 const windows=aspectWindows(store,a,b,configs);
 const boundaries=windows.flatMap((w,i)=>[{id:"orb-start-"+i,exactTime:w.startTime},{id:"orb-end-"+i,exactTime:w.endTime}]);
 // Editorial day/night boundaries, not astronomical events.
 const lifestyle=[];
 const day=new Date(a);day.setHours(0,0,0,0);
 while(+day<b){
  for(const hour of [6,22]){
   const t=new Date(day);t.setHours(hour,0,0,0);
   if(+t>a&&+t<b)lifestyle.push({id:"lifestyle-"+t.toISOString(),exactTime:t.toISOString()});
  }
  day.setDate(day.getDate()+1);
 }
 const lunarTimeline=lunarAdviceTimeline(store,a,b,windows,configs);
 const adviceBoundaries=lunarTimeline.slice(1);
 const blocks=buildTimeBlocks([...events,...boundaries,...lifestyle,...adviceBoundaries],{startTime:a,endTime:b,minimumBlockMinutes:0,mergeSimultaneousEvents:true});
 const schedule={startTime:new Date(a).toISOString(),endTime:new Date(b).toISOString(),events:ranked,voc,windows,adviceBoundaries,blocks:blocks.map(block=>{
  const t=ms(block.midpoint),p=store.calculatePositions(t);
  const before=store.calculatePositions(Math.max(a,t-60000)),after=store.calculatePositions(Math.min(b-1,t+60000));
  const aspects=activeAspects(p,before,after,configs);
  const local=ranked.filter(e=>ms(e.exactTime)>=ms(block.startTime)&&ms(e.exactTime)<ms(block.endTime));
  const activeVoc=voc.find(v=>ms(v.start_utc)<=t&&t<ms(v.end_utc))??null;
  const lunarThemeKey=lunarTimeline.findLast(marker=>ms(marker.exactTime)<=ms(block.startTime))?.themeKey??null;
  return {...block,lunarThemeKey,positions:p,aspects,events:local,activeInfluences:windows.filter(w=>ms(w.startTime)<=t&&t<ms(w.endTime)).map(w=>({...w,signRelevance:signRelevance(w.bodies,p,configs.scoringRules)})),retrograde:Object.fromEntries(Object.keys(p.planets).slice(2).map(n=>[n,store.retrograde(n,t)])),vocActive:activeVoc!==null,activeVoc};
 })};
 return {...schedule,blocks:schedule.blocks.map(block=>{
  const timetable=buildTimetableBlock(block,configs,dictionary);
  const loveTimetable=timetable.map(f=>buildLoveFortune(f,block,dictionary,loveEntries));
  const workTimetable=timetable.map(f=>buildWorkFortune(f,block,dictionary,work));
  const moneyTimetable=timetable.map(f=>buildMoneyFortune(f,block,dictionary,money));
  const semanticPlans=Object.fromEntries(Object.entries({overall:timetable,love:loveTimetable,work:workTimetable,money:moneyTimetable})
    .map(([category,fortunes])=>[category,fortunes.map(f=>buildSemanticPlan(f,category,dictionary))]));
  if(!semanticProse)return {...block,timetable,loveTimetable,workTimetable,moneyTimetable,semanticPlans};
  const render=(fortunes,category)=>fortunes.map((f,sign)=>({...f,periodAdvice:renderSemanticAdvice(f,semanticPlans[category][sign],dictionary)}));
  return {...block,timetable:render(timetable,"overall"),loveTimetable:render(loveTimetable,"love"),
    workTimetable:render(workTimetable,"work"),moneyTimetable:render(moneyTimetable,"money"),semanticPlans};
 })};
}

