// Independent medium-term view: dates come only from the verified ephemeris.
// A null boundary means the transition was not recorded in the available years.
export const residenceBodies=["mars","jupiter","saturn","uranus","neptune","pluto"];
export const retrogradeBodies=["mercury","venus",...residenceBodies];
const bodies=retrogradeBodies;
const ts=v=>Date.parse(v);
const startOf=p=>p.start_utc===null?-Infinity:ts(p.start_utc);
const endOf=p=>p.end_utc===null?Infinity:ts(p.end_utc);
const iso=n=>new Date(n).toISOString();

function intervals(initial,events,value,coverageStart){
  let state=initial,start=null;
  const out=[];
  for(const e of events){
    const next=value(e);
    // An event exactly at the first available instant is a known boundary.
    if(ts(e.utc)===coverageStart){state=next;start=e.utc;continue;}
    if(next===state)throw new Error("中期データの状態が連続していません: "+e.utc);
    out.push({value:state,start_utc:start,end_utc:e.utc});
    state=next;start=e.utc;
  }
  out.push({value:state,start_utc:start,end_utc:null});
  return out;
}
const intersect=(a,b)=>{
  const start=startOf(a)>=startOf(b)?a.start_utc:b.start_utc;
  const end=endOf(a)<=endOf(b)?a.end_utc:b.end_utc;
  const p={start_utc:start,end_utc:end};
  return startOf(p)<endOf(p)?p:null;
};

export async function deriveMidtermData(store,start,end){
  const a=+start,b=+end;
  if(!(b>a))throw Error("中期データの対象期間が不正です");
  await store.prepare(a,b);
  const ingresses=store.events(a,b,"ingress"),stations=store.events(a,b,"station"),periods=[];
  for(const body of bodies){
    const signEvents=ingresses.filter(e=>e.body===body);
    const signs=intervals(store.position(body,a).sign_index,signEvents,e=>e.to_sign,a);
    if(residenceBodies.includes(body))for(const p of signs){
      periods.push({kind:"residence",body,sign_index:p.value,start_utc:p.start_utc,end_utc:p.end_utc});
    }
    for(const p of intervals(store.retrograde(body,a),stations.filter(e=>e.body===body),e=>e.retrograde,a)){
      if(!p.value)continue;
      const phases=signs.flatMap(s=>{
        const overlap=intersect(p,s);
        return overlap?[{sign_index:s.value,...overlap}]:[];
      });
      periods.push({kind:"retrograde",body,start_utc:p.start_utc,end_utc:p.end_utc,phases});
    }
  }
  const data={schema_version:1,coverage_start_utc:iso(a),coverage_end_utc:iso(b),periods};
  validateMidtermData(data);
  return data;
}

export function validateMidtermData(data){
  const a=ts(data?.coverage_start_utc),b=ts(data?.coverage_end_utc);
  const check=p=>p&&(p.start_utc===null||typeof p.start_utc==="string"&&Number.isFinite(ts(p.start_utc))&&ts(p.start_utc)>=a&&ts(p.start_utc)<b)&&
    (p.end_utc===null||typeof p.end_utc==="string"&&Number.isFinite(ts(p.end_utc))&&ts(p.end_utc)>a&&ts(p.end_utc)<=b)&&startOf(p)<endOf(p);
  const checkSign=n=>Number.isInteger(n)&&n>=0&&n<12;
  if(data?.schema_version!==1||!(a<b)||!Array.isArray(data.periods)||!data.periods.length)throw Error("中期データ形式が不正です");
  for(const p of data.periods){
    if(!check(p)||!bodies.includes(p.body))throw Error("中期データの期間が不正です");
    if(p.kind==="residence"){
      if(!residenceBodies.includes(p.body)||!checkSign(p.sign_index))throw Error("中期データの滞在が不正です");
    }else if(p.kind==="retrograde"){
      if(!Array.isArray(p.phases)||!p.phases.length||p.phases.some(s=>!check(s)||!checkSign(s.sign_index))||
        p.phases[0].start_utc!==p.start_utc||p.phases.at(-1).end_utc!==p.end_utc||
        p.phases.some((s,i)=>i>0&&p.phases[i-1].end_utc!==s.start_utc))throw Error("逆行の星座区間が不正です");
    }else throw Error("中期データの種別が不正です");
  }
  for(const body of residenceBodies){
    const ps=data.periods.filter(p=>p.body===body&&p.kind==="residence").sort((p,q)=>startOf(p)-startOf(q));
    if(!ps.length||ps[0].start_utc!==null&&ts(ps[0].start_utc)!==a||ps.at(-1).end_utc!==null&&ts(ps.at(-1).end_utc)!==b||
      ps.some((p,i)=>i>0&&ps[i-1].end_utc!==p.start_utc))throw Error("滞在区間に空白があります: "+body);
  }
  for(const body of bodies){
    const ps=data.periods.filter(p=>p.body===body&&p.kind==="retrograde").sort((p,q)=>startOf(p)-startOf(q));
    if(ps.some((p,i)=>i>0&&endOf(ps[i-1])>startOf(p)))throw Error("逆行区間が重複しています: "+body);
  }
  return true;
}

function monthShift(day,n){
  const first=new Date(day.getFullYear(),day.getMonth()+n,1);
  const last=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
  return new Date(first.getFullYear(),first.getMonth(),Math.min(day.getDate(),last));
}
export function midtermWindow(now=new Date()){
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const start=monthShift(today,-1),next=monthShift(today,1),end=monthShift(today,2);
  return {start,today,next,end};
}
export function positionPercent(value,start,end){return Math.max(0,Math.min(100,(+value-+start)/(+end-+start)*100));}
export function visibleMidtermPeriods(data,now=new Date()){
  const window=midtermWindow(now),a=+window.start,b=+window.end,t=+window.today;
  const ca=ts(data.coverage_start_utc),cb=ts(data.coverage_end_utc);
  const start=Math.max(a,ca),end=Math.min(b,cb);
  const available=start<end&&t>=ca&&t<cb;
  const pct=n=>positionPercent(n,a,b);
  const items=available?data.periods.flatMap(p=>{
    const left=Math.max(start,startOf(p)),right=Math.min(end,endOf(p));
    if(!(left<right))return [];
    const state=startOf(p)<=t&&t<endOf(p)?0:startOf(p)>t?1:2;
    return [{...p,left:pct(left),right:pct(right),
      continuesBefore:left===a&&startOf(p)<a&&ca<a,
      continuesAfter:right===b&&endOf(p)>b&&cb>b,
      state}];
  }).sort((p,q)=>p.state-q.state||
    (p.state===1?startOf(p)-startOf(q):p.state===2?endOf(q)-endOf(p):0)||
    bodies.indexOf(p.body)-bodies.indexOf(q.body)||(p.kind===q.kind?0:p.kind==="residence"?-1:1)):[];
  return {window,items,available,limited:a<ca||b>cb,todayPercent:pct(t),nextPercent:pct(+window.next)};
}

export const shortDate=d=>`${d.getMonth()+1}/${d.getDate()}`;
export const fullDate=d=>`${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日`;
export function periodLabel(p){
  if(p.start_utc===null&&p.end_utc===null)return "期間外まで継続";
  return (p.start_utc===null?"以前から":shortDate(new Date(p.start_utc)))+"〜"+(p.end_utc===null?"継続":shortDate(new Date(p.end_utc)));
}
export function exactPeriodLabel(p){
  return (p.start_utc===null?"開始日は収録範囲外":fullDate(new Date(p.start_utc)))+"〜"+(p.end_utc===null?"終了日は収録範囲外":fullDate(new Date(p.end_utc)));
}
