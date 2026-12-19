import { chromium, webkit, firefox } from "playwright";
const [base, tag] = process.argv.slice(2); const SP="/private/tmp/claude-501/s/983292716855/scratchpad"; let fails=0;
for (const [en,eng] of Object.entries({chromium,webkit,firefox})) { const b=await eng.launch();
 for (const w of [320,390,768,1280]) { const p=await b.newPage({viewport:{width:w,height:900},deviceScaleFactor:2});
  await p.route("**/api/**",r=>r.fulfill({json:{user:null,tier:"anonymous",used:0,limit:3}}));
  await p.goto(base+"/",{waitUntil:"load"}); await p.evaluate(async()=>{for(let y=0;y<document.body.scrollHeight;y+=500){scrollTo(0,y);await new Promise(r=>setTimeout(r,40));}}); await p.waitForTimeout(800);
  const r=await p.evaluate(()=>{const secs=[...document.querySelectorAll("section")].filter(s=>/Easy to confuse|In season near you|confus/i.test(s.innerText));
   const imgs=secs.flatMap(s=>[...s.querySelectorAll("img")]).filter(i=>i.getBoundingClientRect().width>40);
   const texts=secs.flatMap(s=>[...s.querySelectorAll("span,p")]).filter(e=>e.textContent.trim().length>1);
   const ov=new Set(); for(const t of texts){const a=t.getBoundingClientRect(); for(const i of imgs){const c=i.getBoundingClientRect(); if(Math.min(a.right,c.right)-Math.max(a.left,c.left)>4&&Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top)>4){ov.add(t.textContent.trim().slice(0,25));break;}}}
   return {imgs:imgs.length,ov:[...ov],nr:document.body.innerText.includes("Not rated"),h:document.documentElement.scrollWidth>document.documentElement.clientWidth+1};});
  const bad=r.ov.length||r.nr||r.h||r.imgs<4; if(bad)fails++;
  console.log(`${bad?"FAIL":"PASS"} ${en} ${w} imgs=${r.imgs} overlaps=${r.ov.length} ${r.ov.slice(0,3).join("|")} notRated=${r.nr} hscroll=${r.h}`);
  if(en==="chromium"&&w===390){const s=await p.$("section:has-text('In season near you') ul"); if(s){await s.scrollIntoViewIfNeeded(); await p.screenshot({path:`${SP}/home-${tag}-390.png`});}}
  await p.close(); } await b.close(); }
console.log("fails:",fails);
