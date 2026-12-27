import {validateMidtermData} from "./midterm-flow.js";
import {buildMidtermSummary,categoryLabels,midtermSummaryPeriod} from "./midterm-summary.js";
const node=(tag,cls,text)=>{
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
};
const dayKey=d=>`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;

export function renderMidterm(data,signIndex,category="overall",now=new Date()){
  const view=buildMidtermSummary(data,signIndex,category,now);
  if(!view.available)return [node("p","status","現在の中期の星の動きは、収録している天文データの範囲外です。")];
  const card=node("article","midterm-card");card.dataset.category=category;card.dataset.day=dayKey(now);
  card.append(node("p","midterm-category",categoryLabels[category]));
  if(view.heading)card.append(node("h3","midterm-theme",view.heading));
  card.append(node("p","midterm-summary",view.text));
  if(view.stars.length){
    card.append(node("h3","midterm-label","影響している主な星"));
    const list=node("ul","midterm-stars");
    for(const p of view.stars){
      const item=node("li","midterm-star");item.dataset.body=p.body;
      item.append(node("strong","midterm-name",p.title),node("p","midterm-copy",p.text));
      list.append(item);
    }
    card.append(list);
  }
  const period=view.stars.length?midtermSummaryPeriod(data,signIndex,category,now):null;
  if(!period)return [card];
  const date=node("p","midterm-period",period.label);
  date.setAttribute("aria-label","現在の解釈が続く期間："+period.label);
  return [date,card];
}

// One shared selected category; the actual local day is independent of daily navigation.
export function createMidtermController(container,signIndex,root){
  if(!container)return ()=>{};
  let key=null,promise=null,loaded=null,token=0,latestCategory="overall";
  async function refresh(now=new Date(),category="overall",force=false){
    latestCategory=category;
    const nextKey=dayKey(now)+"|"+category;
    if(!force&&key===nextKey)return;
    key=nextKey;const current=++token;
    if(loaded){
      container.replaceChildren(...renderMidterm(loaded,signIndex,category,now));return;
    }
    container.replaceChildren(node("p","status","星の流れを読み込んでいます…"));
    try{
      if(!promise)promise=fetch(new URL("config/midterm-periods.json",root).href).then(res=>{
        if(!res.ok)throw Error("中期データの取得に失敗しました");return res.json();
      }).then(data=>{validateMidtermData(data);return data;}).catch(e=>{promise=null;throw e;});
      loaded=await promise;if(current!==token)return;
      container.replaceChildren(...renderMidterm(loaded,signIndex,category,now));
    }catch(e){
      if(current!==token)return;
      const message=node("p","status","星の流れを読み込めませんでした。"),retry=node("button","retry-button","再読み込み");
      retry.type="button";retry.addEventListener("click",()=>refresh(new Date(),latestCategory,true));
      container.replaceChildren(message,retry);console.error(e);
    }
  }
  return refresh;
}
