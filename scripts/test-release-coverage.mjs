import fs from 'node:fs/promises';import assert from 'node:assert/strict';
// Run from the repository root. The default period is the release-review range.
await import('../engine/ephemeris-store.js');const {loadConfigs}=await import('../engine/config-loader.js');const {buildJsonSchedule}=await import('../engine/json-schedule-engine.js');const {presentationFortunes,selectPresentedFortune,minimumAdviceMinutes}=await import('../engine/timetable-fortune.js');const {semanticHintSupportsAction,semanticQuietAllowed}=await import('../engine/semantic-prose.js');const {quietActionIds,blockedActionIds}=await import('../engine/interpretation-data.js');const {requiredBoundary}=await import('../engine/period-advice.js');
process.env.TZ='Asia/Tokyo';globalThis.location={href:'https://test.invalid/oz/index.html'};globalThis.fetch=async p=>new Response(await fs.readFile(p));const c=await loadConfigs('./config/');const store=EphemerisStore.create('./data/ephemeris/',async u=>new Response(await fs.readFile('.'+u.pathname.replace(/^\/oz/,''))));
const start=process.argv[2]??'2026-12-22',end=process.argv[3]??'2027-02-28',file=process.argv[4];const stats={},issues={},vocDisplay={},adjustDisplay={},fallbackDisplay={};let days=0;
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(start)&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&start<=end&&start>='2026-01-02'&&end<='2027-12-31','日付範囲');
const fields={overall:'timetable',love:'loveTimetable',work:'workTimetable',money:'moneyTimetable'};
const backgroundFallbacks=new Set(c.semanticIntegration.rules.filter(r=>r.fallback_categories?.length&&r.members.some(m=>/^(residence|retrograde):/.test(m.id))).map(r=>r.id));
const fallbackCategories=new Map(c.semanticIntegration.rules.filter(r=>r.fallback_categories?.length).map(r=>[r.id,r.fallback_categories]));
function record(kind,cat,date,sign,f,detail=''){const d=f.periodAdvice;const key=[kind,cat,d.ruleId,d.stars.join('・'),f.quiet??'mixed',detail].join(' / ');const row=issues[key]??={kind,cat,count:0,date,sign,start:f.startTime,end:f.endTime,stars:d.stars,guidance:d.guidance,hint:d.hint,actions:d.actions.map(x=>x.label)};row.count++;}
for(let x=Date.parse(start+'T00:00:00+09:00');x<=Date.parse(end+'T00:00:00+09:00');x+=86400000){
 const date=new Date(x+9*3600000).toISOString().slice(0,10),s=await buildJsonSchedule(store,new Date(x),new Date(x+86400000),c);days++;
 for(const [cat,field] of Object.entries(fields)){
  const st=stats[cat]??={raw:0,shown:0,empty:0,one:0,multiple:0,short:0,shortImportant:0,long:0,milestones:0,checks:0};
  for(const b of s.blocks)for(const [sign,f] of b[field].entries()){
   const d=f.periodAdvice;st.raw++;
   const primary=f.allInfluences.find(c=>c.id===d.anchorId);
   if(backgroundFallbacks.has(d.semanticTrace?.rule_id)){
    const selected=f.allInfluences.filter(a=>d.influenceIds.includes(a.id));
    assert.equal(primary?.type,'aspect',date+' aspect must anchor background fallback');
    assert.equal(selected.length,2,date+' one background only');
    const bg=selected.find(a=>a!==primary);
    assert.ok(bg?.background&&['residence','retrograde'].includes(bg.type)&&!bg.linkedTo,date+' reviewed background only');
    assert.ok(primary.evidence.bodies.includes(bg.evidence.bodies[0]));
    assert.match(d.guidance,/時間です。この時間は/);
    assert.doesNotMatch(d.guidance,/時期/);
   }
   if(primary?.type==='voc')assert.ok(d.caution_hint,date+' '+cat+' primary VOC requires both hints');
   const policy=c.semanticProse.integrations[d.semanticTrace?.rule_id]?.caution_policy;
   if(policy)assert.equal(!!d.caution_hint,policy==='split',date+' '+cat+' adjustment presentation policy');
   if(d.caution_hint){
    assert.equal(d.hint_label,"星の力を活かすヒント");
    assert.ok(d.caution_hint!==d.hint&&d.semanticTrace.caution.text===d.caution_hint);
    assert.deepEqual(d.semanticTrace.caution.condition_ids,d.semanticTrace.required_conditions);
    assert.ok(d.semanticTrace.required_conditions.length>0);
   }
   assert.ok(d.guidance&&d.meaning&&d.hint&&d.guidance!==d.hint,date+' '+cat);assert.ok(d.actions.length<=4);
   for(const a of d.actions){
    assert.ok(a.categories.includes(cat)&&!blockedActionIds.has(a.id)&&semanticHintSupportsAction(d.hint,a.id),date+' '+cat+' '+a.id);
    if(f.quiet)assert.ok(semanticQuietAllowed(a.id,cat,quietActionIds),date+' quiet '+cat+' '+a.id);
   }
   if(d.actions.length===0){st.empty++;record('empty_raw',cat,date,sign,f);}
   else if(d.actions.length===1)st.one++;else st.multiple++;
  }
  for(let sign=0;sign<12;sign++){
   const pp=presentationFortunes(s,sign,cat);assert.equal(pp[0].startTime,s.startTime);assert.equal(pp.at(-1).endTime,s.endTime);
   assert.deepEqual(pp.flatMap(p=>p.sourceFortunes),s.blocks.map(b=>b[field][sign]));
   for(let i=0;i<pp.length;i++){
    const f=pp[i],d=f.periodAdvice,len=(Date.parse(f.endTime)-Date.parse(f.startTime))/60000;st.shown++;
    assert.ok(len>0);
    if(fallbackCategories.get(d.semanticTrace?.rule_id)?.includes(cat)){
     const k=[cat,d.semanticTrace.rule_id].join(' / ');
     fallbackDisplay[k]=(fallbackDisplay[k]??0)+1;
    }
    if(c.semanticProse.integrations[d.semanticTrace?.rule_id]?.caution_policy){
     const k=[cat,d.ruleId,d.caution_hint?'split':'single-heading'].join(' / ');
     adjustDisplay[k]=(adjustDisplay[k]??0)+1;
    }
    if(d.stars.includes('月のボイドタイム')){
     const k=[cat,d.ruleId,d.caution_hint?'split':'single-heading'].join(' / ');
     vocDisplay[k]=(vocDisplay[k]??0)+1;
    }
    if(i)assert.equal(pp[i-1].endTime,f.startTime);
    if(len<minimumAdviceMinutes){st.short++;if(f.sourceFortunes.some(z=>z.allInfluences.some(requiredBoundary)))st.shortImportant++;else record('short_nonmilestone',cat,date,sign,f);}
    if(len>=720)st.long++;
    if(d.milestones?.length)st.milestones+=d.milestones.length;
    for(const raw of f.sourceFortunes)for(const event of raw.allInfluences.filter(requiredBoundary)){
     assert.ok(d.influenceIds.includes(event.id)||d.milestones?.some(n=>n.source_id===event.id),date+' '+cat+' important boundary');
    }
    for(const t of [Date.parse(f.startTime),Date.parse(f.endTime)-1]){assert.deepEqual(selectPresentedFortune(s,sign,t,cat).periodAdvice,d,date+' '+cat+' '+sign);st.checks++;}
   }
  }
 }
 if(days===1||days%20===0){console.log(date,days,JSON.stringify(Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,{raw:v.raw,empty:v.empty,shown:v.shown}]))));if(file)await fs.writeFile(file,JSON.stringify({days,stats,issues},null,2));}
}
if(file)await fs.writeFile(file,JSON.stringify({days,stats,issues},null,2));const empty=Object.entries(issues).filter(([k])=>k.startsWith('empty_raw')).sort((a,b)=>b[1].count-a[1].count);
console.log('Coverage:',days,JSON.stringify(stats));
console.log('VOC display:',JSON.stringify(vocDisplay));
console.log('Non-VOC adjust display:',JSON.stringify(adjustDisplay));
console.log('New fallback display:',JSON.stringify(fallbackDisplay));
console.log('Action gaps:',empty.map(([k,v])=>[k,v.count,v.date,v.hint]));
if(start==='2026-12-22'&&end==='2027-02-28'){
 assert.equal(empty.length,0,'Reviewed release range must have supported actions');
 for(const [id,cats] of fallbackCategories)for(const cat of cats)assert.ok(fallbackDisplay[[cat,id].join(' / ')]>0,'New fallback application appears in release range '+id+' '+cat);
 for(const [id,r] of Object.entries(c.semanticProse.integrations).filter(([id])=>id.startsWith('voc-')))for(const cat of Object.keys(r.applications)){
  assert.ok(vocDisplay[[cat,'semantic:'+id,'split'].join(' / ')]>0,'Reviewed VOC application appears in release range '+id+' '+cat);
 }
}
console.log('PASS: coverage, supported action cues, day/night restrictions, intervals and current/timetable identity');
