// Derive compact, reviewed medium-term intervals from the same ephemeris files
// as the daily fortune. Never guess a transition outside their coverage.
import {readFile,writeFile} from "node:fs/promises";
import {deriveMidtermData} from "../engine/midterm-flow.js";
import "../engine/ephemeris-store.js";
const root=new URL("../",import.meta.url),base=new URL("data/ephemeris/",root);
globalThis.location={href:root.href};
const years=[2026,2027];
const store=EphemerisStore.create(base.href,async url=>new Response(await readFile(url)));
const data=await deriveMidtermData(store,new Date(Date.UTC(years[0],0,1)),new Date(Date.UTC(years.at(-1)+1,0,1)));
data.source=await Promise.all(years.map(async year=>{
  const manifest=JSON.parse(await readFile(new URL(`${year}/manifest.json`,base),"utf8"));
  return {year,kernel_sha256:manifest.kernel_sha256,events_sha256:manifest.files["events.json"],positions_sha256:manifest.files["positions.json"]};
}));
const output=new URL("config/midterm-periods.json",root),content=JSON.stringify(data,null,2)+"\n";
if(process.argv.includes("--check")){
  if(await readFile(output,"utf8")!==content)throw Error("中期データが天文データと一致していません");
}else await writeFile(output,content);
console.log(`PASS: ${data.periods.length} medium-term periods; ${data.source.length} source years`);
