import {validateMidtermData,visibleMidtermPeriods,positionPercent,shortDate,fullDate,periodLabel,exactPeriodLabel} from "./midterm-flow.js";
import {describeMidterm,pageSignNames,signNames} from "./midterm-text.js";
const node=(tag,cls,text)=>{
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
};
const pct=n=>`${n}%`;
const set=(n,key,value)=>n.style.setProperty(key,pct(value));
const dayKey=d=>`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;

export function renderMidterm(data,signIndex,now=new Date()){
  const result=visibleMidtermPeriods(data,now),{window:w,items,todayPercent,nextPercent}=result;
  if(!result.available)return [node("p","status","現在の中期の星の動きは、収録している天文データの範囲外です。")] ;
  const range=node("p","midterm-range",`${fullDate(w.start)}〜${fullDate(w.end)}`);
  const axis=node("div","midterm-axis");
  axis.setAttribute("aria-label",`表示期間。今日は${fullDate(w.today)}です。`);
  set(axis,"--today",todayPercent);set(axis,"--next",nextPercent);
  const today=node("span","midterm-axis-today","今日");
  axis.append(node("span","midterm-axis-first",shortDate(w.start)),today,node("span","midterm-axis-next",shortDate(w.next)),node("span","midterm-axis-last",shortDate(w.end)),node("span","midterm-axis-rule"));
  const pointer=node("span","midterm-axis-pointer");pointer.setAttribute("aria-hidden","true");axis.append(pointer);
  const list=node("div","midterm-list");
  for(const p of items){
    const text=describeMidterm(p,signIndex),entry=node("details","midterm-entry"),summary=node("summary");
    entry.dataset.kind=p.kind;entry.dataset.body=p.body;entry.dataset.start=p.start_utc??"";entry.dataset.end=p.end_utc??"";
    summary.append(node("span","midterm-name",text.title),node("span","midterm-dates",periodLabel(p)));
    const track=node("span","midterm-track");
    set(track,"--start",p.left);set(track,"--end",p.right);set(track,"--today",todayPercent);set(track,"--next",nextPercent);
    track.setAttribute("role","img");track.setAttribute("aria-label",`影響期間：${exactPeriodLabel(p)}。${p.state===0?"今日の位置に星の影響期間が重なっています。":p.state===1?"これから始まる期間です。":"すでに終了した期間です。"}`);
    const bar=node("span","midterm-bar"+(p.continuesBefore?" midterm-continues-before":"")+(p.continuesAfter?" midterm-continues-after":""));
    const marker=node("span","midterm-marker");marker.setAttribute("aria-hidden","true");
    track.append(bar,node("span","midterm-gridline"),marker);summary.append(track);
    const detail=node("div","midterm-detail");
    detail.append(node("p","midterm-full-dates",exactPeriodLabel(p)),node("h3","midterm-label","星の動きの意味"),node("p","midterm-copy",text.meaning),node("h3","midterm-label",`${pageSignNames[signIndex]}への影響`));
    for(const phase of text.impacts){
      if(text.impacts.length>1)detail.append(node("p","midterm-phase",`${signNames[phase.sign_index]}を逆行する期間（${periodLabel(phase)}）`));
      detail.append(node("p","midterm-copy",phase.text));
    }
    entry.append(summary,detail);list.append(entry);
  }
  const elements=[range];
  if(result.limited){
    const a=new Date(Math.max(+w.start,Date.parse(data.coverage_start_utc))),b=new Date(Math.min(+w.end,Date.parse(data.coverage_end_utc)));
    elements.push(node("p","midterm-note",`天文データのある${fullDate(a)}〜${fullDate(b)}の範囲を表示しています。`));
  }
  if(items.length)elements.push(axis,list,node("p","midterm-note","矢じり：今日の位置　｜　金色の帯：星の影響期間"));
  else elements.push(node("p","status","表示期間に該当する星の動きはありません。"));
  return elements;
}

// This loader does not await or modify the timetable. Its generated JSON
// is small, independent of the currently selected fortune category/date.
export function createMidtermController(container,signIndex,root){
  if(!container)return ()=>{};
  let key=null,promise=null,token=0;
  async function refresh(now=new Date(),force=false){
    const nextKey=dayKey(now);
    if(!force&&key===nextKey)return;
    key=nextKey;const current=++token;
    container.replaceChildren(node("p","status","星の流れを読み込んでいます…"));
    try{
      if(!promise)promise=fetch(new URL("config/midterm-periods.json",root).href).then(res=>{
        if(!res.ok)throw Error("中期データの取得に失敗しました");return res.json();
      }).then(data=>{validateMidtermData(data);return data;}).catch(e=>{promise=null;throw e;});
      const data=await promise;if(current!==token)return;
      container.replaceChildren(...renderMidterm(data,signIndex,now));
    }catch(e){
      if(current!==token)return;
      const message=node("p","status","星の流れを読み込めませんでした。"),retry=node("button","retry-button","再読み込み");
      retry.type="button";retry.addEventListener("click",()=>refresh(new Date(),true));
      container.replaceChildren(message,retry);console.error(e);
    }
  }
  return refresh;
}
