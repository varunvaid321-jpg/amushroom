// Traffic chart in a real browser: a number on every dot, last dot is today in Toronto, no overlap at 320/390/1280, any browser time zone. FAKE data.
// Usage: node scripts/test-traffic-chart.mjs <screenshot dir>, with the built frontend on localhost:3107
import { chromium, webkit } from "playwright";
const out=process.argv[2];
const day=(i)=>{const t=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto"}).format(new Date());const d=new Date(t+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-i);return d.toISOString().slice(0,10)};
const sets={live:[[3,39],[2,25],[1,12]].map(([i,count])=>({day:day(i),count})),full:Array.from({length:60},(_,i)=>({day:day(i),count:100+(i*37)%160})),none:[]};
const zones=["America/Toronto","Asia/Tokyo"];
let fail=0;
for(const [en,eng] of [["webkit",webkit],["chromium",chromium]]){const b=await eng.launch();
for(const [k,data] of Object.entries(sets))for(const w of [320,390,1280])for(const tz of zones){
 const ctx=await b.newContext({viewport:{width:w,height:900},timezoneId:tz,deviceScaleFactor:2});
    await ctx.route(/googletagmanager|google-analytics|googlesyndication|doubleclick/, (r) => r.abort());
 await ctx.route("**/api/**",r=>{const u=r.request().url();if(/auth\/me/.test(u))return r.fulfill({json:{user:{id:3,email:"admin@example.com",name:"Admin",tier:"pro_lifetime"},isAdmin:true}});if(/page-views-by-day/.test(u))return r.fulfill({json:{data}});if(/admin\/visitors/.test(u))return r.fulfill({json:{summary:{totalHits:0,botHits:0,browserHits:0,unknownHits:0,uniqueIPs:0},visitors:[]}});if(/admin\/events/.test(u))return r.fulfill({json:{events:[]}});return r.fulfill({status:404,json:{}})});
 const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message.slice(0,100)));
 await p.goto("http://localhost:3107/admin");await p.waitForSelector("text=/Traffic Trend/i",{timeout:15000}).catch(()=>errs.push("no section"));await p.waitForTimeout(500);
 const r=await p.evaluate(()=>{const svg=document.querySelector('[data-chart=traffic]');const c=[...document.querySelectorAll('[data-chart=traffic] [data-count]')];const rs=c.map(e=>e.getBoundingClientRect());let ov=0;for(let i=1;i<rs.length;i++)if(rs[i].left<rs[i-1].right&&Math.abs(rs[i].top-rs[i-1].top)<9)ov++;const d=[...document.querySelectorAll('[data-chart=traffic] [data-day]')];let dov=0;const dr=d.map(e=>e.getBoundingClientRect());for(let i=1;i<dr.length;i++)if(dr[i].left<dr[i-1].right+2)dov++;return{n:c.length,counts:c.slice(-4).map(e=>e.textContent),lastDay:d.at(-1)?.dataset.day,label:d.at(-1)?.textContent,ov,dov,page:document.documentElement.scrollWidth-innerWidth,atEnd:svg?svg.parentElement.scrollLeft+svg.parentElement.clientWidth>=svg.parentElement.scrollWidth-2:null,quality:/No traffic data yet/.test(document.body.innerText)}});
 const want=k==="live"?4:k==="full"?30:0;const bad=r.n!==want||r.ov||r.dov||r.page>0||errs.length||(want&&(r.lastDay!==day(0)||r.label!=="Today"||!r.atEnd))||!r.quality;
 if(bad)fail++;console.log(bad?"FAIL":"PASS",en,k,w,tz,JSON.stringify(r),errs.join("|"));
 if(en==="webkit"&&tz===zones[0]&&k!=="none"){const s=p.locator('[data-chart=traffic]').locator("xpath=ancestor::*[contains(@class,'rounded')][1]");await s.screenshot({path:`${out}/traffic-${k}-${w}.png`})}
 await ctx.close();}
await b.close();}
process.exit(fail?1:0)
