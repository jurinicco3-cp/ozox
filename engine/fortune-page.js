import {loadConfigs} from "./config-loader.js";
import {buildJsonSchedule} from "./json-schedule-engine.js";
import {presentationFortunes} from "./timetable-fortune.js";

const signs=["aries","taurus","gemini","cancer","leo","virgo","libra","scorpio","sagittarius","capricorn","aquarius","pisces"];
const planetNames=["sun","moon","mercury","venus","mars","jupiter","saturn","uranus","neptune","pluto"];
const pad=n=>String(n).padStart(2,"0");
export function localDay(now=new Date()){
  const start=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
  return {start,end,key:start.toISOString()};
}
export function dateString(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
export function parseDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value??""))return null;
  const [y,m,d]=value.split("-").map(Number),date=new Date(y,m-1,d);
  return dateString(date)===value?date:null;
}
export function shiftDay(d,n){return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);}
export function dateInRange(d,today){return +d>=+shiftDay(today,-7)&&+d<=+shiftDay(today,7);}
function supported(d){
  const {start,end}=localDay(d);
  return +start>=Date.UTC(2026,0,1)&&+end<=Date.UTC(2028,0,1);
}
function clock(iso,seconds=false){
  const d=new Date(iso);
  return pad(d.getHours())+":"+pad(d.getMinutes())+(seconds?":"+pad(d.getSeconds()):"");
}
export function formatRange(fortune,dayEnd){
  const endIsMidnight=+new Date(fortune.endTime)===+new Date(dayEnd)&&new Date(dayEnd).getHours()===0&&new Date(dayEnd).getMinutes()===0;
  let a=clock(fortune.startTime),b=endIsMidnight?"24:00":clock(fortune.endTime);
  if(a===b){a=clock(fortune.startTime,true);b=clock(fortune.endTime,true);}
  if(a===b){a+="."+String(new Date(fortune.startTime).getMilliseconds()).padStart(3,"0");b+="."+String(new Date(fortune.endTime).getMilliseconds()).padStart(3,"0");}
  return a+"〜"+b;
}
const node=(tag,cls,text)=>{
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
};
const importantTag=()=>node("span","important-tag","重要");
export function renderFortune(fortune,dayEnd){
  const brief=fortune.shortPeriod;
  const card=node("article",brief?"fortune-card fortune-card-short":"fortune-card");
  card.dataset.startTime=fortune.startTime;card.dataset.endTime=fortune.endTime;card.dataset.sign=String(fortune.signIndex);
  card.append(node("h3","fortune-time",formatRange(fortune,dayEnd)));
  const advice=fortune.periodAdvice;
  const section=node("div","fortune-group");
  const milestones=advice.milestones??[],events=fortune.importantEvents??[];
  const directImportant=events.some(e=>!milestones.some(m=>m.source_id===e.source_id&&m.exactTime===e.exactTime));
  if(brief){
    const caption=node("p","short-caption","星の動き");
    if(directImportant)caption.append(importantTag());
    section.append(caption);
  }else if(directImportant){
    const caption=node("p","important-caption");caption.append(importantTag());section.append(caption);
  }
  section.append(node("h3","star-title",advice.stars.join("・")));
  if(brief){
    if(brief.events.length)section.append(renderShortEvents(brief.events,"short-events"));
    section.append(node("p","short-context","短い時間帯なので、過ごし方の参考にしましょう。"));
  }
  section.append(node("p","star-meaning",advice.meaning));
  for(const milestone of milestones){
    const note=node("div","milestone-note"),heading=node("h4","milestone-heading");
    const time=node("time","milestone-time",clock(milestone.exactTime));time.dateTime=milestone.exactTime;
    heading.append(time,node("span","milestone-title",milestone.title));
    if(events.some(e=>e.source_id===milestone.source_id&&e.exactTime===milestone.exactTime))heading.append(importantTag());
    note.append(heading,node("p","milestone-meaning",milestone.meaning+milestone.guidance));section.append(note);
  }
  section.append(node("h4","fortune-label","運勢と過ごし方"),node("p","fortune-guidance",advice.guidance),
    node("h4","fortune-label",advice.hint_label),node("p","fortune-hint",advice.hint));
  if(advice.caution_hint)section.append(node("h4","fortune-label","星と上手に付き合うヒント"),node("p","fortune-hint",advice.caution_hint));
  if(advice.actions.length){
    section.append(node("h4","fortune-label",brief?"参考になる行動":"おすすめの行動"));
    const tags=node("ul","action-list");
    for(const action of advice.actions)tags.append(node("li","action-tag",action.label));
    section.append(tags);
  }
  card.append(section);
  return card;
}
function renderShortEvents(events,cls){
  const list=node("span",cls);
  const byInstant=new Map();
  for(const event of events){
    const group=byInstant.get(event.exactTime)??[];
    group.push(event.title);byInstant.set(event.exactTime,group);
  }
  for(const [exactTime,titles] of byInstant){
    const item=node("span","short-event"),time=node("time","short-event-time",clock(exactTime,true));
    time.dateTime=exactTime;
    item.append(time,node("span","short-event-title",[...new Set(titles)].join("・")));list.append(item);
  }
  return list;
}
export function renderPeriod(fortune,dayEnd){
  const brief=fortune.shortPeriod,details=node("details",brief?"period period-short period-"+brief.kind:"period"),summary=node("summary");
  const stars=node("span","summary-stars");
  if(fortune.importantEvents?.length)stars.append(importantTag());
  if(brief?.events.length){
    stars.append(renderShortEvents(brief.events,"summary-events"));
    const pointSources=new Set(brief.events.map(e=>e.source_id));
    const rest=fortune.periodAdvice.stars.filter((_,i)=>!pointSources.has(fortune.periodAdvice.influenceIds[i]));
    if(rest.length)stars.append(node("span","summary-primary",rest.join("・")));
  }else stars.append(node("span","summary-primary",fortune.periodAdvice.stars.join("・")));
  summary.append(node("span","summary-time",formatRange(fortune,dayEnd)),stars);
  details.append(summary,renderFortune(fortune,dayEnd));
  return details;
}
// Only decorative bodies connected to the selected interpretation, never
// their actual positions or aspects. Keep the primary influence first.
export function illustratedBodies(fortune){
  const advice=fortune.periodAdvice;
  return [...new Set([advice.anchorId,...advice.influenceIds].filter(id=>advice.influenceIds.includes(id)).flatMap(id=>
    fortune.allInfluences.find(c=>c.id===id)?.evidence?.bodies??[]))].filter(b=>planetNames.includes(b)).slice(0,3);
}
function renderPlanets(fortune,container){
  const bodies=illustratedBodies(fortune);
  const arts=bodies.flatMap((body,i)=>{
    const idx=12+planetNames.indexOf(body),art=node("span","art");
    art.style.setProperty("--x",idx%4*100/3+"%");art.style.setProperty("--y",Math.floor(idx/4)*20+"%");
    return i?[node("span","star-separator","✧"),art]:[art];
  });
  container.replaceChildren(...arts);
}
export function startFortunePage(){
  const chosen=signs.indexOf(document.body.dataset.sign);
  if(chosen<0)return;
  const root=new URL("../",import.meta.url);
  const ephemeris=globalThis.EphemerisStore.create(new URL("data/ephemeris/",root).href);
  const byId=id=>document.getElementById(id);
  const current=byId("currentTimeFortune"),timetable=byId("timeSchedule"),date=byId("viewDate");
  const previous=byId("prevDay"),next=byId("nextDay"),returnToday=byId("returnToday");
  const openAll=byId("openAll"),closeAll=byId("closeAll");
  const overallCategory=byId("overallCategory"),loveCategory=byId("loveCategory"),workCategory=byId("workCategory"),moneyCategory=byId("moneyCategory"),moneyNote=byId("moneyNote");
  const currentIntro=byId("currentIntro"),currentSection=byId("currentSection"),range=byId("currentRange"),planetArt=byId("planetArt");
  const initialCategory=new URLSearchParams(location.search).get("category");
  let category=["love","work","money"].includes(initialCategory)?initialCategory:"overall";
  let selectedDate=parseDate(new URLSearchParams(location.search).get("date"));
  let schedule=null,fortunes=[],dayKey=null,loadToken=0,configPromise=null,pending=false,error=false,currentKey=null,navKey=null;
  function status(container,message,retry=false){
    container.replaceChildren(node("p","status",message));
    if(retry){
      const button=node("button","retry-button","再読み込み");button.type="button";button.addEventListener("click",()=>refresh(true));container.append(button);
    }
  }
  function syncDate(now){
    const today=localDay(now).start;
    if(selectedDate&&!dateInRange(selectedDate,today))selectedDate=null;
    if(selectedDate&&+selectedDate===+today)selectedDate=null;
    const day=localDay(selectedDate??today),isToday=!selectedDate;
    const key=dateString(today)+"|"+dateString(day.start)+"|"+category;
    if(navKey!==key){
      navKey=key;
      date.dateTime=dateString(day.start);
      date.textContent=new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"long",day:"numeric",weekday:"short"}).format(day.start);
      const prev=shiftDay(day.start,-1),following=shiftDay(day.start,1);
      previous.disabled=!dateInRange(prev,today)||!supported(prev);
      next.disabled=!dateInRange(following,today)||!supported(following);
      previous.textContent=isToday?"‹ 昨日":"‹ 前日";
      next.textContent=isToday?"明日 ›":"翌日 ›";
      returnToday.hidden=isToday;currentIntro.hidden=!isToday;currentSection.hidden=!isToday;
      const url=new URL(location.href);
      if(isToday)url.searchParams.delete("date");else url.searchParams.set("date",dateString(day.start));
      if(category!=="overall")url.searchParams.set("category",category);else url.searchParams.delete("category");
      overallCategory.setAttribute("aria-pressed",String(category==="overall"));
      loveCategory.setAttribute("aria-pressed",String(category==="love"));
      workCategory.setAttribute("aria-pressed",String(category==="work"));
      moneyCategory.setAttribute("aria-pressed",String(category==="money"));
      moneyNote.hidden=category!=="money";
      if(url.href!==location.href)history.replaceState(null,"",url);
      for(const link of document.querySelectorAll("[data-sign-link]")){
        const u=new URL(link.href);
        if(isToday)u.searchParams.delete("date");else u.searchParams.set("date",dateString(day.start));
        if(category!=="overall")u.searchParams.set("category",category);else u.searchParams.delete("category");
        link.href=u.href;
      }
    }
    return {...day,isToday};
  }
  function clearCurrent(){
    currentKey=null;range.textContent="";planetArt.replaceChildren();current.replaceChildren();
  }
  function updateCurrent(now,isToday){
    if(!isToday){if(currentKey!==null)clearCurrent();return;}
    const t=+now,fortune=fortunes.find(f=>+new Date(f.startTime)<=t&&t<+new Date(f.endTime));
    if(!fortune){clearCurrent();status(current,"現在の時間帯の運勢を確認できません。");return;}
    const key=fortune.startTime+"|"+fortune.endTime;
    if(currentKey!==key){
      current.replaceChildren(renderFortune(fortune,schedule.endTime));currentKey=key;
      range.textContent=formatRange(fortune,schedule.endTime);renderPlanets(fortune,planetArt);
    }
  }
  function controls(enabled){openAll.disabled=!enabled;closeAll.disabled=!enabled;}
  function render(now,isToday){
    if(!schedule)return;
    fortunes=presentationFortunes(schedule,chosen,category);
    timetable.replaceChildren(...fortunes.map(f=>renderPeriod(f,schedule.endTime)));
    controls(fortunes.length>0);currentKey=null;updateCurrent(now,isToday);
  }
  async function refresh(force=false){
    const now=new Date(),day=syncDate(now);
    if(!force&&dayKey===day.key&&(schedule||pending||error)){
      if(schedule)updateCurrent(now,day.isToday);
      return;
    }
    const token=++loadToken;
    dayKey=day.key;pending=true;error=false;schedule=null;fortunes=[];
    controls(false);clearCurrent();
    if(day.isToday)status(current,"運勢を読み込んでいます…");
    status(timetable,"時間別の運勢を読み込んでいます…");
    try{
      if(!supported(day.start))throw Error("天文データの対象期間外です");
      if(!configPromise)configPromise=loadConfigs(new URL("config/",root).href).catch(e=>{configPromise=null;throw e;});
      const configs=await configPromise;
      if(token!==loadToken)return;
      const result=await buildJsonSchedule(ephemeris,day.start,day.end,configs);
      if(token!==loadToken)return;
      const latest=new Date(),latestDay=syncDate(latest);
      if(latestDay.key!==dayKey){pending=false;return refresh(true);}
      schedule=result;pending=false;render(latest,latestDay.isToday);
    }catch(e){
      if(token!==loadToken)return;
      pending=false;error=true;schedule=null;fortunes=[];clearCurrent();
      const message=supported(day.start)?"運勢を読み込めませんでした。通信状況をご確認ください。":"この日付の天文データはありません。";
      if(day.isToday)status(current,message,supported(day.start));
      status(timetable,message,!day.isToday&&supported(day.start));
      console.error(e);
    }
  }
  function navigate(amount){
    const today=localDay().start,target=shiftDay(selectedDate??today,amount);
    if(!dateInRange(target,today)||!supported(target))return;
    selectedDate=+target===+today?null:target;refresh();
  }
  function changeCategory(nextCategory){
    if(nextCategory===category)return;
    category=nextCategory;
    const now=new Date(),day=syncDate(now);
    if(schedule&&day.key===dayKey)render(now,day.isToday);
    else refresh();
  }
  overallCategory.addEventListener("click",()=>changeCategory("overall"));
  loveCategory.addEventListener("click",()=>changeCategory("love"));
  workCategory.addEventListener("click",()=>changeCategory("work"));
  moneyCategory.addEventListener("click",()=>changeCategory("money"));
  previous.addEventListener("click",()=>navigate(-1));next.addEventListener("click",()=>navigate(1));
  returnToday.addEventListener("click",()=>{selectedDate=null;refresh();});
  openAll.addEventListener("click",()=>{for(const d of timetable.querySelectorAll("details"))d.open=true;});
  closeAll.addEventListener("click",()=>{for(const d of timetable.querySelectorAll("details"))d.open=false;});
  refresh();
  setInterval(()=>refresh(),1000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  addEventListener("pageshow",()=>refresh());
  addEventListener("focus",()=>refresh());
}
if(typeof document!=="undefined")startFortunePage();
