// Editorially reviewed single-configuration prose. Explicit evidence is
// checked against either hint; a deliberate empty list is not a fallback.
import {semanticQuietAllowed} from "./semantic-prose.js";
const categories=["overall","love","money","work"];
const keys=["reviewedOverall","reviewedLove","reviewedMoney","reviewedWork"];
const validText=x=>typeof x==="string"&&x.trim().length>0&&!/必ず成功|絶対にうまく/.test(x);
const fail=m=>{throw Error("個別レビュー設定: "+m);};
export function compileReviewedSingles(configs,profiles,actions,blocked,quietIds){
  const present=keys.filter(k=>configs[k]!==undefined);
  // A historical/test dictionary can intentionally omit the entire overlay.
  if(!present.length)return null;
  if(present.length!==4)fail("カテゴリー不足");
  const result=new Map();
  for(const [n,category] of categories.entries()){
    const d=configs[keys[n]];
    if(d?.schema_version!==1||d.category!==category||!d.entries||Object.keys(d.entries).length!==profiles.size)fail(category+" 形式");
    for(const [id,entry] of Object.entries(d.entries)){
      if(!profiles.has(id)||!entry||Object.keys(entry).sort().join()!=="day,quiet")fail(id);
      if(!result.has(id))result.set(id,{});
      for(const variant of ["day","quiet"]){
        const raw=entry[variant];
        const row=variant==="quiet"&&Array.isArray(raw)?raw.map((v,i)=>v===null?entry.day[i]:v):raw;
        if(!Array.isArray(row)||row.length!==4||!row.slice(0,3).every(validText)||row[1]===row[2]||
          !Array.isArray(row[3])||row[3].length>3)fail(id+":"+category+":"+variant);
        const seen=new Set();
        for(const evidence of row[3]){
          if(!Array.isArray(evidence)||evidence.length!==3)fail(id+" 行動根拠形式");
          const [tag,field,cue]=evidence;
          if(seen.has(tag)||!actions.get(tag)?.categories.includes(category)||blocked.has(tag)||
            (variant==="quiet"&&!semanticQuietAllowed(tag,category,quietIds))||
            ![1,2].includes(field)||!validText(cue)||!row[field].includes(cue))fail(id+" "+category+" "+variant+" "+tag);
          seen.add(tag);
        }
      }
      result.get(id)[category]={day:entry.day,quiet:entry.quiet.map((v,i)=>v===null?entry.day[i]:v)};
    }
  }
  return result;
}
