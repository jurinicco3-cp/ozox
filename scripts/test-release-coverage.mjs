import fs from 'node:fs/promises';import assert from 'node:assert/strict';
// Run from the repository root. The default period is the release-review range.
// For the complete JST range: node scripts/test-release-coverage.mjs 2026-01-02 2027-12-31 <report.json>
// The full-range report distinguishes structural failures from optional unregistered
// combinations and legitimate no-action cases. It does not auto-generate advice.
await import('../engine/ephemeris-store.js');const {loadConfigs}=await import('../engine/config-loader.js');const {buildJsonSchedule}=await import('../engine/json-schedule-engine.js');const {presentationFortunes,selectPresentedFortune,minimumAdviceMinutes}=await import('../engine/timetable-fortune.js');const {semanticHintSupportsAction,semanticQuietAllowed}=await import('../engine/semantic-prose.js');const {quietActionIds,blockedActionIds,createInterpretationIndex}=await import('../engine/interpretation-data.js');const {requiredBoundary,requiredContext,lunarThemeMinimum}=await import('../engine/period-advice.js');const {compatibleTime}=await import('../engine/fortune-candidates.js');
process.env.TZ='Asia/Tokyo';globalThis.location={href:'https://test.invalid/oz/index.html'};globalThis.fetch=async p=>new Response(await fs.readFile(p));const c=await loadConfigs('./config/');const store=EphemerisStore.create('./data/ephemeris/',async u=>new Response(await fs.readFile('.'+u.pathname.replace(/^\/oz/,''))));
const start=process.argv[2]??'2026-12-22',end=process.argv[3]??'2027-02-28',file=process.argv[4];const stats={},issues={},vocDisplay={},adjustDisplay={},fallbackDisplay={},labelCounts={},potentialVoc={},ruleDisplay={},eventTypes={},longExamples={};let days=0,blankDates=0,blankSignDays=0,originalEvents=0,exactRequiredDisplayed=0;
const slow=new Set(["jupiter","saturn","uranus","neptune","pluto"]),index=createInterpretationIndex(c),vocRules=index.semanticIntegration.byProfile.get("voc")??[],labelIds=new Set(["chance","caution","change","review"]);
const inc=(o,k,n=1)=>o[k]=(o[k]??0)+n;
const eventKey=e=>e.title+"|"+Date.parse(e.exactTime);
const expectedLabels=(d,quiet,cat)=>{const r=d.semanticTrace.rule_id;
 if(r)return c.semanticProse.integrations[r]?.applications[cat]?.[quiet?"quiet":"day"]?.impact_labels??[];
 if(d.semanticTrace.hint.length===1&&d.semanticTrace.hint[0].application.source==="retrograde:mercury#application")return ["review"];
 return [];
};
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(start)&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&start<=end&&start>='2026-01-02'&&end<='2027-12-31','日付範囲');
const fields={overall:'timetable',love:'loveTimetable',work:'workTimetable',money:'moneyTimetable'};
const backgroundFallbacks=new Set(c.semanticIntegration.rules.filter(r=>r.fallback_categories?.length&&r.members.some(m=>/^(residence|retrograde):/.test(m.id))).map(r=>r.id));
const fallbackCategories=new Map(c.semanticIntegration.rules.filter(r=>r.fallback_categories?.length).map(r=>[r.id,r.fallback_categories]));
function record(kind,cat,date,sign,f,detail=''){const d=f.periodAdvice;const key=[kind,cat,d.ruleId,d.stars.join('・'),f.quiet??'mixed',detail].join(' / ');const row=issues[key]??={kind,cat,count:0,date,sign,start:f.startTime,end:f.endTime,stars:d.stars,guidance:d.guidance,hint:d.hint,actions:d.actions.map(x=>x.label)};row.count++;}
for(let x=Date.parse(start+'T00:00:00+09:00');x<=Date.parse(end+'T00:00:00+09:00');x+=86400000){
 const date=new Date(x+9*3600000).toISOString().slice(0,10),s=await buildJsonSchedule(store,new Date(x),new Date(x+86400000),c);days++;
 let labelsThisDay=0;const labelsBySign=Array(12).fill(0);
 assert.deepEqual(s.blocks.flatMap(b=>b.events),s.events);
 assert.equal(s.blocks[0].startTime,s.startTime);assert.equal(s.blocks.at(-1).endTime,s.endTime);
 for(let i=0;i<s.blocks.length;i++){const b=s.blocks[i];assert.ok(Date.parse(b.endTime)>Date.parse(b.startTime));if(i)assert.equal(s.blocks[i-1].endTime,b.startTime);}
 for(const e of s.events){originalEvents++;inc(eventTypes,e.type);}
 for(const [cat,field] of Object.entries(fields)){
  const st=stats[cat]??={raw:0,shown:0,empty:0,one:0,multiple:0,short:0,shortImportant:0,long:0,milestones:0,checks:0,tagged:0,blank:0,vocSingle:0,emptyShown:0,rawVocSingle:0,eligibleVocSingle:0};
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
    if(bg.evidence.bodies[0]!=="moon")assert.match(d.guidance,/時間です。この時間は/);
    assert.doesNotMatch(d.guidance,/時期/);
   }
   if(primary?.type==='voc')assert.ok(d.caution_hint,date+' '+cat+' primary VOC requires both hints');
   const plan=b.semanticPlans[cat][sign];assert.ok(primary,date+" primary");assert.equal(plan.primary_id,d.anchorId);
   assert.deepEqual(d.impact_labels??[],expectedLabels(d,f.quiet,cat),date+" "+cat+" explicit reviewed labels only");
   if(primary.type==="voc"&&plan.sources.length===1&&plan.rule_id===null){
    st.rawVocSingle++;
    assert.ok(!f.allInfluences.some(a=>a!==primary&&requiredContext(a)),date+" no overlooked required context");
    const candidates=f.allInfluences.filter(a=>a.type==="aspect"&&!a.evidence.bodies.includes("moon")&&!a.linkedTo&&!requiredContext(a)&&a.continuityStrength>=lunarThemeMinimum&&(a.categoryRelevance?.[cat]??0)>0&&compatibleTime(primary,a));
    let ordinary=false;
    for(const a of candidates){
      const already=vocRules.some(r=>r.member_ids.includes(a.interpretationId)&&r.categories.includes(cat));
      assert.ok(!already,date+" already reviewed eligible VOC companion should not be missed "+a.interpretationId+" "+cat);
      const p=index.semanticProfiles.get(a.interpretationId),background=a.evidence.bodies.every(n=>slow.has(n)),attention=p.attention.required||p.anchors.some(h=>h.priority==="condition");
      const kind=background?(attention?"background-caution":"background"):(attention?"caution":"ordinary");if(kind==="ordinary")ordinary=true;
      const key=[kind,a.interpretationId,cat].join("|");
      const row=potentialVoc[key]??={count:0,firstDate:date,guidance:p.facets.tendency.text,hint:p.facets.application.text};row.count++;
    }
    if(ordinary)st.eligibleVocSingle++;
   }
   if(plan.rule_id){
    const r=index.semanticIntegration.rules.get(plan.rule_id);assert.ok(r&&r.categories.includes(cat));
    if(primary.type==="voc"){
     const companion=plan.sources.find(a=>a.role==="integrated"),other=f.allInfluences.find(a=>a.id===companion?.id);
     assert.ok(other&&other.type==="aspect"&&!other.evidence.bodies.includes("moon")&&other.continuityStrength>=lunarThemeMinimum&&other.categoryRelevance[cat]>0&&compatibleTime(primary,other));
     assert.ok(!f.allInfluences.some(a=>a!==primary&&requiredContext(a)));
    }
   }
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
    if(d.semanticTrace.rule_id)inc(ruleDisplay,cat+"|"+d.semanticTrace.rule_id);
    if(!d.actions.length)st.emptyShown++;
    const ids=f.impactLabels??[];assert.ok(ids.length<=2&&new Set(ids).size===ids.length&&ids.every(v=>labelIds.has(v)&&d.impact_labels?.includes(v)));
    if(ids.length){st.tagged++;labelsThisDay++;labelsBySign[sign]++;for(const id of ids)inc(labelCounts,id);}
    else st.blank++;
    assert.equal(!!f.shortPeriod,len<minimumAdviceMinutes);
    if(f.shortPeriod)assert.ok(!ids.includes("chance"));
    if(d.stars.length===1&&d.stars[0]==="月のボイドタイム")st.vocSingle++;
    const expected=new Set();let important=false;
    for(const raw of f.sourceFortunes)for(const a of raw.allInfluences.filter(requiredBoundary)){
      important=true;
      for(const e of [a.evidence.event,...(a.evidence.events??[]),...(a.evidence.exactEvents??[])].filter(Boolean)){
        const exactTime=e.exactTime??e.utc;const t=Date.parse(exactTime);
        if(t>=Date.parse(raw.startTime)&&t<Date.parse(raw.endTime))expected.add(eventKey({title:e.type==="voc_start"?"月のボイドタイム開始":a.title,exactTime}));
      }
    }
    assert.deepEqual(new Set((f.importantEvents??[]).map(eventKey)),expected,date+" "+cat+" exact milestone time/title");
    assert.equal((f.importantEvents??[]).length,expected.size);
    exactRequiredDisplayed+=expected.size;
    if(f.shortPeriod){assert.equal(f.shortPeriod.kind,important?"transition":"note");assert.deepEqual(f.shortPeriod.events,f.importantEvents??[]);}
    if(len>=720&&!longExamples[cat])longExamples[cat]={date,sign,stars:d.stars,minutes:len};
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
 if(!labelsThisDay)blankDates++;blankSignDays+=labelsBySign.filter(n=>n===0).length;
 if(days===1||days%20===0){console.log(date,days,JSON.stringify(Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,{raw:v.raw,empty:v.empty,shown:v.shown}]))));if(file)await fs.writeFile(file,JSON.stringify({start,end,days,stats,issues,vocDisplay,adjustDisplay,fallbackDisplay,ruleDisplay,labelCounts,blankDates,blankSignDays,originalEvents,eventTypes,exactRequiredDisplayed,potentialVoc,longExamples},null,2));}
}
if(file)await fs.writeFile(file,JSON.stringify({start,end,days,stats,issues,vocDisplay,adjustDisplay,fallbackDisplay,ruleDisplay,labelCounts,blankDates,blankSignDays,originalEvents,eventTypes,exactRequiredDisplayed,potentialVoc,longExamples},null,2));const empty=Object.entries(issues).filter(([k])=>k.startsWith('empty_raw')).sort((a,b)=>b[1].count-a[1].count);
// Retain the established release sample's stricter editorial guarantee.
if(start==='2026-12-22'&&end==='2027-02-28'){
 assert.equal(empty.length,0,'Reviewed release range must have supported actions');
 const annualVocRules=new Set(c.semanticIntegration.rules.filter(r=>r.voc_review_wave>=3).map(r=>r.id));
 for(const [id,cats] of fallbackCategories)if(!annualVocRules.has(id))for(const cat of cats)assert.ok(fallbackDisplay[[cat,id].join(' / ')]>0,'New fallback application appears in release range '+id+' '+cat);
 for(const [id,r] of Object.entries(c.semanticProse.integrations).filter(([id])=>id.startsWith('voc-')&&!annualVocRules.has(id)))for(const cat of Object.keys(r.applications)){
  assert.ok(vocDisplay[[cat,'semantic:'+id,'split'].join(' / ')]>0,'Reviewed VOC application appears in release range '+id+' '+cat);
 }
}
console.log('Action gaps:',empty.map(([k,v])=>[k,v.count,v.date,v.hint]));
console.log('PASS: coverage, supported action cues, day/night restrictions, exact important events, labels, intervals and current/timetable identity',days,JSON.stringify(stats));
