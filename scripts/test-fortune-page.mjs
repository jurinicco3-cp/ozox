// Integration-level DOM contract test without browser dependencies.
// Real ephemeris and config files are required; this does not verify pixels.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {startFortunePage,parseDate,dateString,dateInRange,shiftDay} from "../engine/fortune-page.js";
import "../engine/ephemeris-store.js";
process.env.TZ="Asia/Tokyo";
const realDate=Date,realTimeout=setTimeout;
let currentTime=+new realDate("2026-12-19T10:00:00+09:00");
globalThis.Date=class extends realDate{
  constructor(...args){super(...(args.length?args:[currentTime]));}
  static now(){return currentTime;}
};
const slugs=["aries","taurus","gemini","cancer","leo","virgo","libra","scorpio","sagittarius","capricorn","aquarius","pisces"];
const root=new URL("../",import.meta.url);
const siteOrigin="https://ozox.net";
const expectedUrls=[siteOrigin+"/",...slugs.map(slug=>siteOrigin+"/"+slug+".html")];
const sitemap=await readFile(new URL("sitemap.xml",root),"utf8");
assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
assert.ok(sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]),expectedUrls,"Sitemap must include only the 13 canonical indexable pages");
const robots=await readFile(new URL("robots.txt",root),"utf8");
assert.equal(robots,"User-agent: *\nAllow: /\n\nSitemap: https://ozox.net/sitemap.xml\n");

const contactUrl="https://docs.google.com/forms/d/e/1FAIpQLSf4oqso0CBTu6oHB3b-g7Dwg9-cSUGjDglanIxSbTuHGSmj1A/viewform?usp=publish-editor";
const policyLinks=[
  "https://policies.google.com/privacy?hl=ja",
  "https://policies.google.com/technologies/partner-sites?hl=ja",
  "https://support.google.com/analytics/answer/181881?hl=ja",
  "https://myadcenter.google.com/",
  "https://www.aboutads.info/",
  "https://docs.github.com/ja/site-policy/privacy-policies/github-general-privacy-statement"
];
const gtmUrl="https://www.googletagmanager.com/gtm.js?id=GTM-WZ4XG399";
const allowedExternalLinks=new Set([contactUrl,"https://p-birthday.net/",gtmUrl,...policyLinks]);
const home=await readFile(new URL("index.html",root),"utf8");
const ogp=await readFile(new URL("images/ogp.jpg",root));
assert.equal(ogp.readUInt16BE(0),0xffd8,"OGP artwork must be JPEG");
assert.ok(ogp.length<1024*1024,"OGP artwork should remain lightweight");
const stylesheet=new URL("css/common.css",root);
const css=await readFile(stylesheet,"utf8");
for(const match of css.matchAll(/url\("([^"]+)"\)/g)){
  assert.ok((await readFile(new URL(match[1],stylesheet))).length>0,"Missing CSS asset: "+match[1]);
}
async function assertPagePaths(html,path){
  const page=new URL(path,root);
  const head=html.match(/<head>[\s\S]*?<\/head>/)?.[0]??"";
  const canonical=siteOrigin+"/"+(path==="index.html"?"":path);
  const canonicals=[...head.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map(m=>m[1]);
  assert.deepEqual(canonicals,[canonical],"Expected one canonical URL per page: "+path);
  if(path!=="privacy.html"){
    assert.ok(expectedUrls.includes(canonical),"Indexable page missing from sitemap: "+path);
    assert.ok(!/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(head),"Public page must not be noindexed: "+path);
  }

  assert.equal(html.split(gtmUrl).length-1,1,"Exactly one GTM snippet: "+path);
  assert.ok(head.includes('<script async src="'+gtmUrl+'"></script>'),"GTM must load from head: "+path);
  assert.ok(head.includes("window.dataLayer = window.dataLayer || [];"));
  assert.ok(head.includes("function gtag(){dataLayer.push(arguments);}"));
  assert.ok(head.includes("gtag('js', new Date());"));
  for(const match of html.matchAll(/(?:href|src)="([^"]+)"/g)){
    if(match[1].startsWith("#")||allowedExternalLinks.has(match[1])||match[1]===canonical)continue;
    const target=new URL(match[1],page);
    assert.ok((await readFile(target)).length>0,"Missing asset or link: "+target.href);
  }
  assert.ok(html.includes('href="./css/common.css"'));
  assert.ok(head.includes('<link rel="icon" href="./favicon.ico">'),"Missing ICO favicon "+path);
  assert.ok(head.includes('<link rel="icon" type="image/png" sizes="96x96" href="./images/favicon.png">'),"Missing PNG favicon "+path);
  const pageTitle=head.match(/<title>([^<]+)<\/title>/)?.[1];
  const description=head.match(/<meta name="description" content="([^"]+)">/)?.[1];
  assert.ok(pageTitle && description,"Missing metadata "+path);
  for(const [property,value] of Object.entries({"og:type":"website","og:locale":"ja_JP","og:site_name":"今日の星暦","og:title":pageTitle,"og:description":description,"og:url":"https://ozox.net/"+(path==="index.html"?"":path),"og:image":"https://ozox.net/images/ogp.jpg","og:image:type":"image/jpeg","og:image:width":"1200","og:image:height":"630"})){
    assert.ok(head.includes('<meta property="'+property+'" content="'+value+'">'),"Missing OGP metadata "+property+" at "+path);
  }
  assert.ok(head.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(head.includes('<meta name="twitter:image" content="https://ozox.net/images/ogp.jpg">'));
  assert.ok(head.includes('<meta property="og:image:alt" content="今日の星暦。'));

}
function assertFooter(html){
  const footer=html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0]??"";
  for(const [href,label] of [["./index.html","HOME"],["./privacy.html","プライバシーポリシー"],[contactUrl,"お問合せ"],["https://p-birthday.net/","無料12星座占いまとめ Petit Birthday"]]){
    assert.ok(footer.includes(`href="${href}">${label}</a>`),"Missing footer link "+label);
  }
  assert.ok(footer.includes('<a href="'+contactUrl+'">お問合せ</a><span aria-hidden="true">｜</span></nav>\n      <p class="footer-related"><a href="https://p-birthday.net/">無料12星座占いまとめ Petit Birthday</a></p>'),"Related site link must be on a separate line");
  assert.ok(!footer.includes("contact.html"),"Old contact page still linked");
  assert.ok(footer.includes('class="footer-copyright">© 今日の星暦</p>'));
  assert.ok(footer.includes('src="./images/footer-clouds.webp"'));
}
await assertPagePaths(home,"index.html");
assertFooter(home);
for(const slug of slugs){
  assert.ok(home.includes('href="./'+slug+'.html"'));
  const html=await readFile(new URL(slug+".html",root),"utf8");
  assert.ok(html.includes('data-sign="'+slug+'"'));
  const signName=html.match(/<h1>([^<]+)<\/h1>/)?.[1];
  assert.ok(signName,"Missing sign heading "+slug);
  assert.ok(html.includes("<title>"+signName+"の今日の運勢・時間別占い｜今日の星暦</title>"),"Incorrect title "+slug);
  assert.ok(html.includes('name="description" content="'+signName+'の今日の運勢を星の動きから時間別に読み解く無料占い。総合運・恋愛対人運・金運・仕事運から、星の流れを味方につける過ごし方やおすすめの行動をご紹介します。"'),"Incorrect description "+slug);
  assert.ok(html.includes('href="./index.html"'));
  assert.ok(html.includes('src="./engine/fortune-page.js"'));
  assert.ok(html.includes('id="moneyCategory" aria-pressed="false">金運'));
  assert.ok(html.includes('id="workCategory" aria-pressed="false">仕事運'));
  assert.ok(html.includes('href="./'+slug+'.html" aria-current="page"'));
  for(const other of slugs)assert.ok(html.includes('href="./'+other+'.html"'));
  assertFooter(html);
  assert.ok(!html.includes('href="#sign-list"'),"Unneeded top navigation link");
  assert.ok(html.includes('id="sign-list"'),"Missing bottom zodiac list");
  assert.ok(html.indexOf('id="timeSchedule"')<html.indexOf('id="midtermSchedule"')&&html.indexOf('id="midtermSchedule"')<html.indexOf('id="sign-list"'),"Medium-term section must follow daily timeline");
  await assertPagePaths(html,slug+".html");
}
for(const filename of ["privacy.html"]){
  const html=await readFile(new URL(filename,root),"utf8");
  assertFooter(html);
  assert.ok(html.includes('name="robots" content="noindex"'),"Privacy policy must not be indexed");
  for(const term of ["個人情報の取得と利用目的","Cookie（クッキー）について","個人情報の管理","個人情報の第三者への提供","個人情報の開示・訂正・削除など","アクセス解析ツールについて","Googleの広告配信について","ホスティングサービスについて","お問い合わせ","プライバシーポリシーの変更","Googleフォーム","Google Analytics","Googleタグマネージャー","Google AdSense","現在は未導入です。","GitHub Pages"]){
    assert.ok(html.includes(term),"Missing policy content: "+term);
  }
  assert.equal((html.match(/現在は未導入です。/g)||[]).length,1,"Only AdSense is explicitly not installed");
  for(const link of policyLinks)assert.ok(html.includes('href="'+link+'"'));
  assert.ok(!html.includes("Amazon"),"Unneeded Amazon policy");
  assert.ok(!html.includes("公開準備中です。"),"Placeholder policy still present");
  assert.ok(html.includes("当サイト運営者の氏名、住所等については、ご本人からの求めに応じ、法令に従い遅滞なく回答いたします。"));
  assert.ok(html.includes("ウェブビーコン"));
  assert.ok(/最終更新日：\d{4}年\d{1,2}月\d{1,2}日<\/p>/.test(html),"Policy date must not be a draft");
  await assertPagePaths(html,filename);
}
assert.equal(parseDate("2026-02-30"),null);
assert.equal(parseDate("2026-12-19T00:00:00"),null);
assert.equal(dateString(shiftDay(parseDate("2026-12-31"),1)),"2027-01-01");
assert.ok(dateInRange(parseDate("2026-12-26"),parseDate("2026-12-19")));
assert.ok(!dateInRange(parseDate("2026-12-27"),parseDate("2026-12-19")));
class Element{
  constructor(tag){this.tag=tag;this.className="";this.children=[];this.dataset={};this.style={setProperty(){}};this.events={};this.attrs={};this.text="";this.open=false;this.disabled=false;this.hidden=false;}
  setAttribute(k,v){this.attrs[k]=v;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;this.text="";}
  set textContent(t){this.text=t;this.children=[];}
  get textContent(){return this.text+this.children.map(x=>x.textContent).join("");}
  addEventListener(event,handler){this.events[event]=handler;}
  click(){if(!this.disabled)this.events.click?.();}
  querySelectorAll(tag){return this.children.flatMap(x=>[...(x.tag===tag?[x]:[]),...x.querySelectorAll(tag)]);}
}
const ids=["currentTimeFortune","timeSchedule","midtermSchedule","viewDate","prevDay","nextDay","returnToday","openAll","closeAll","currentIntro","currentSection","currentRange","planetArt","overallCategory","loveCategory","workCategory","moneyCategory","moneyNote"];
const els=Object.fromEntries(ids.map(id=>[id,new Element("div")]));
const links=slugs.map(slug=>({href:"https://test.invalid/oz/"+slug+".html"}));
globalThis.document={body:{dataset:{sign:"aries"}},getElementById:id=>els[id],createElement:tag=>new Element(tag),querySelectorAll:()=>links,addEventListener(){}};
globalThis.location={href:"https://test.invalid/oz/aries.html"};
globalThis.history={replaceState(_state,_title,url){location.href=url.href;}};
globalThis.addEventListener=()=>{};
let tick;globalThis.setInterval=fn=>{tick=fn;};
globalThis.fetch=async path=>{
  const url=new URL(path,location.href);
  const relative=url.protocol==="file:"?url:new URL(url.pathname.replace(/^\/oz\//,""),root);
  try{return new Response(await readFile(fileURLToPath(relative)),{status:200});}catch{return new Response(null,{status:404});}
};
// ephemeris-store was imported before fetch stub, but reads fetch at create().
startFortunePage();
const periods=()=>els.timeSchedule.querySelectorAll("details");
async function waitFor(date){
  for(let i=0;i<150;i++){
    if(els.viewDate.dateTime===date&&periods().length&&!els.openAll.disabled)return;
    await new Promise(resolve=>realTimeout(resolve,30));
  }
  throw Error("Date not loaded: "+date+" "+els.timeSchedule.textContent);
}
await waitFor("2026-12-19");
const midterm=()=>els.midtermSchedule.children.find(e=>e.className==="midterm-card");
const period=()=>els.midtermSchedule.children.find(e=>e.className==="midterm-period");
for(let i=0;i<100&&midterm()?.className!=="midterm-card";i++)await new Promise(resolve=>realTimeout(resolve,20));
assert.equal(midterm().dataset.category,"overall");assert.equal(midterm().dataset.day,"2026-12-19");
const midtermInitial=midterm().textContent;
assert.ok(period()?.textContent&&els.midtermSchedule.children[0]===period());
assert.equal(els.currentSection.hidden,false);
const card=els.currentTimeFortune.children[0];
const matching=periods().map(p=>p.children[1]).find(c=>c.dataset.startTime===card.dataset.startTime);
assert.ok(matching);assert.equal(matching.textContent,card.textContent);
assert.ok(els.planetArt.children.length>0);
assert.equal(els.overallCategory.attrs["aria-pressed"],"true");
const overallText=card.textContent;
els.loveCategory.click();
assert.equal(els.loveCategory.attrs["aria-pressed"],"true");
assert.equal(els.overallCategory.attrs["aria-pressed"],"false");
assert.equal(new URL(location.href).searchParams.get("category"),"love");
assert.ok(links.every(l=>new URL(l.href).searchParams.get("category")==="love"));
assert.equal(midterm().dataset.category,"love");assert.notEqual(midterm().textContent,midtermInitial);
const loveCard=els.currentTimeFortune.children[0];
assert.notEqual(loveCard.textContent,overallText);
assert.equal(periods().map(p=>p.children[1]).find(c=>c.dataset.startTime===loveCard.dataset.startTime).textContent,loveCard.textContent);
els.workCategory.click();
assert.equal(els.workCategory.attrs["aria-pressed"],"true");
assert.equal(els.loveCategory.attrs["aria-pressed"],"false");
assert.equal(new URL(location.href).searchParams.get("category"),"work");
assert.ok(links.every(l=>new URL(l.href).searchParams.get("category")==="work"));
assert.equal(midterm().dataset.category,"work");
const workCard=els.currentTimeFortune.children[0];
assert.notEqual(workCard.textContent,loveCard.textContent);
assert.notEqual(workCard.textContent,overallText);
assert.equal(periods().map(p=>p.children[1]).find(c=>c.dataset.startTime===workCard.dataset.startTime).textContent,workCard.textContent);
els.moneyCategory.click();
assert.equal(els.moneyCategory.attrs["aria-pressed"],"true");
assert.equal(els.workCategory.attrs["aria-pressed"],"false");
assert.equal(els.moneyNote.hidden,false);
assert.equal(new URL(location.href).searchParams.get("category"),"money");
assert.ok(links.every(l=>new URL(l.href).searchParams.get("category")==="money"));
assert.equal(midterm().dataset.category,"money");
const moneyCard=els.currentTimeFortune.children[0];
assert.notEqual(moneyCard.textContent,overallText);
assert.notEqual(moneyCard.textContent,workCard.textContent);
assert.notEqual(moneyCard.textContent,loveCard.textContent);
assert.equal(periods().map(p=>p.children[1]).find(c=>c.dataset.startTime===moneyCard.dataset.startTime).textContent,moneyCard.textContent);
els.overallCategory.click();assert.equal(els.moneyNote.hidden,true);assert.equal(els.currentTimeFortune.children[0].textContent,overallText);
els.loveCategory.click();
const midtermLove=midterm(),lovePeriod=period();assert.equal(midtermLove.dataset.category,"love");
assert.ok(lovePeriod?.textContent);
assert.ok(periods().every(p=>!p.open));
els.openAll.click();assert.ok(periods().every(p=>p.open));
els.closeAll.click();assert.ok(periods().every(p=>!p.open));
els.prevDay.click();await waitFor("2026-12-18");assert.equal(els.currentSection.hidden,true);assert.equal(els.currentIntro.hidden,true);
assert.equal(midterm(),midtermLove);assert.equal(period(),lovePeriod);assert.equal(midterm().dataset.day,"2026-12-19");
assert.ok(links.every((l,i)=>new URL(l.href).searchParams.get("category")==="love"&&new URL(l.href).searchParams.get("date")==="2026-12-18"&&new URL(l.href).pathname==="/oz/"+slugs[i]+".html"));
els.overallCategory.click();assert.equal(els.currentSection.hidden,true);
els.workCategory.click();assert.equal(els.currentSection.hidden,true);assert.equal(midterm().dataset.category,"work");assert.equal(midterm().dataset.day,"2026-12-19");
assert.ok(links.every(l=>new URL(l.href).searchParams.get("category")==="work"&&new URL(l.href).searchParams.get("date")==="2026-12-18"));
els.moneyCategory.click();
assert.equal(els.currentSection.hidden,true);
assert.ok(links.every(l=>new URL(l.href).searchParams.get("category")==="money"&&new URL(l.href).searchParams.get("date")==="2026-12-18"));
for(let i=0;i<6;i++)els.prevDay.click();
await waitFor("2026-12-12");assert.equal(els.prevDay.disabled,true);
els.returnToday.click();await waitFor("2026-12-19");assert.equal(els.currentSection.hidden,false);
for(let i=0;i<7;i++)els.nextDay.click();
await waitFor("2026-12-26");assert.equal(els.nextDay.disabled,true);
els.returnToday.click();await waitFor("2026-12-19");
assert.equal(els.moneyCategory.attrs["aria-pressed"],"true");
currentTime=+new realDate("2026-12-19T23:59:00+09:00");await tick();
assert.notEqual(els.currentTimeFortune.children[0].dataset.startTime,card.dataset.startTime);
currentTime=+new realDate("2026-12-20T00:01:00+09:00");await tick();await waitFor("2026-12-20");
assert.equal(els.currentSection.hidden,false);
assert.notEqual(midterm(),midtermLove);assert.equal(midterm().dataset.day,"2026-12-20");assert.equal(midterm().dataset.category,"money");
// The new reviewed surrounding VOC applications make the exact solar
// ingress an independent short period instead of a redundant note.
currentTime=+new realDate("2026-12-22T05:49:00+09:00");await tick();await waitFor("2026-12-22");
els.overallCategory.click();
const preceding=periods().find(p=>p.children[0].textContent.includes("02:26〜05:50"));
assert.ok(preceding);
assert.equal(els.currentTimeFortune.children[0].textContent,preceding.children[1].textContent);
const transitionPeriod=periods().find(p=>p.children[0].textContent.includes("05:50〜06:00"));
assert.ok(transitionPeriod);
assert.equal(transitionPeriod.children[0].textContent,"05:50〜06:00太陽の山羊座入り・月のボイドタイム");
assert.equal(transitionPeriod.children[0].querySelectorAll("time").length,0);
assert.match(transitionPeriod.children[1].textContent,/太陽の山羊座入り.*目標と日々の取り組みを結びつける節目です/);
assert.doesNotMatch(transitionPeriod.children[1].textContent,/05:50:14/);
currentTime=+new realDate("2026-12-22T05:51:00+09:00");await tick();
assert.equal(els.currentTimeFortune.children[0].textContent,transitionPeriod.children[1].textContent);
currentTime=+new realDate("2026-12-31T23:59:00+09:00");await tick();await waitFor("2026-12-31");
currentTime=+new realDate("2027-01-01T00:01:00+09:00");await tick();await waitFor("2027-01-01");
assert.equal(els.currentSection.hidden,false);
console.log("PASS: category switching, category/date persistence, 14 static routes, shared footer links and asset paths, real data, date bounds, date preservation, past/future visibility, current/schedule identity, illustration evidence, open/close, day and year rollover.");
