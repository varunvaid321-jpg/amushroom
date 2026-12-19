// End-to-end: real server.js + fake Kindwise that counts paid calls.
import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
const SP = process.argv[2] || (await import("node:os")).tmpdir(); const ROOT = process.argv[3] || new URL("..", import.meta.url).pathname;
let calls = 0;
const stub = http.createServer((req, res) => { let b=""; req.on("data",c=>b+=c); req.on("end",()=>{ calls++;
  setTimeout(()=>{ res.writeHead(200,{"content-type":"application/json"}); res.end(JSON.stringify({result:{classification:{suggestions:[
    {name:"Amanita muscaria",probability:0.55,details:{common_names:["Fly agaric"]}},{name:"Amanita pantherina",probability:0.40,details:{common_names:["Panther cap"]}}]}}})); }, 150); }); });
await new Promise(r=>stub.listen(4599,r));
for (const f of ["c.db","c.db-wal","c.db-shm"]) { try { fs.unlinkSync(`${SP}/${f}`); } catch {} }
const env = { ...process.env, PORT:"4598", MUSHROOM_API_URL:"http://127.0.0.1:4599/id", MUSHROOM_API_KEY:"stub", TURSO_DATABASE_URL:`file:${SP}/c.db`, TURSO_AUTH_TOKEN:"", TRUST_PROXY:"true", ANON_DAILY_CAP:"12", NODE_ENV:"test", STRIPE_SECRET_KEY:"", RESEND_API_KEY:"" };
const srv = spawn("node", ["server.js"], { cwd: ROOT, env, stdio: ["ignore","pipe","pipe"] });
let log=""; srv.stdout.on("data",d=>log+=d); srv.stderr.on("data",d=>log+=d);
for (let i=0;i<60;i++){ try { await fetch("http://127.0.0.1:4598/api/quota"); break; } catch { await new Promise(r=>setTimeout(r,250)); } }
// tiny valid JPEG-ish base64 payload
const img = Buffer.alloc(2048, 7).toString("base64");
const scan = (h={}) => fetch("http://127.0.0.1:4598/api/identify",{method:"POST",headers:{"content-type":"application/json",...h},body:JSON.stringify({images:[img],photoRoles:["top"],imageMeta:[{filename:"a.jpg",mimeType:"image/jpeg",size:2048}]})}).then(async r=>({s:r.status,b:await r.json().catch(()=>({})),c:r.headers.get("set-cookie")}));
const out=[]; const check=(name,ok,detail="")=>{out.push(`${ok?"PASS":"FAIL"}  ${name}${detail?"  ("+detail+")":""}`);};
const ip = n => ({"cf-connecting-ip":`198.51.100.${n}`});

// 1. Three free scans, the 4th is refused with NO paid call
let c0=calls; const r=[]; for(let i=0;i<4;i++) r.push(await scan(ip(1)));
check("anon gets exactly 3 scans", r.slice(0,3).every(x=>x.s===200) && r[3].s===403, r.map(x=>x.s).join(","));
check("4th scan makes zero paid calls", calls-c0===3, `paid calls ${calls-c0}`);
check("refusal says used all free scans", r[3].b.quota_exceeded===true && /used all free scans/.test(r[3].b.error));
check("device cookie set (HttpOnly)", /oz_did=[a-f0-9]{32}.*HttpOnly/.test(r[0].c||""));

// 2. Faked X-Forwarded-For does not reset the count (CF header wins)
c0=calls; const sp=await scan({...ip(1),"x-forwarded-for":"203.0.113.5"});
check("spoofed X-Forwarded-For still blocked", sp.s===403 && calls===c0);

// 3. Same phone (device id), new network -> blocked
const did="ab".repeat(16); c0=calls;
for(let i=0;i<3;i++) await scan({...ip(2),"x-device-id":did});
const sw=await scan({...ip(3),"x-device-id":did});
check("same phone on new IP blocked", sw.s===403 && calls-c0===3, `status ${sw.s}, paid ${calls-c0}`);
const q3=await fetch("http://127.0.0.1:4598/api/quota",{headers:{...ip(3),"x-device-id":did}}).then(x=>x.json());
check("quota for that phone shows 0 left", q3.used>=q3.limit, JSON.stringify(q3));

// 4. Burst: 6 simultaneous scans from one fresh IP -> at most 3 pass, at most 3 paid
c0=calls; const par=await Promise.all(Array.from({length:6},()=>scan(ip(4))));
const okN=par.filter(x=>x.s===200).length;
check("6 simultaneous scans: max 3 allowed", okN<=3 && calls-c0===okN, `allowed ${okN}, paid ${calls-c0}, statuses ${par.map(x=>x.s).join(",")}`);

// 5. Daily cap (set to 8 for this test): further new visitors refused, no paid call
c0=calls; let capRes=[]; for(let n=10;n<16;n++) capRes.push(await scan(ip(n)));
const capRef=capRes.filter(x=>x.s===403 && /busy today/.test(x.b.error||""));
check("daily cap stops new visitors without paid calls", capRef.length>0 && calls-c0===capRes.filter(x=>x.s===200).length, `allowed ${capRes.filter(x=>x.s===200).length}, refused ${capRef.length}`);
const qc=await fetch("http://127.0.0.1:4598/api/quota",{headers:ip(99)}).then(x=>x.json());
check("quota for new visitor reports daily_cap", qc.reason==="daily_cap" && qc.used>=qc.limit, JSON.stringify(qc));

srv.kill(); stub.close();
console.log(out.join("\n")); console.log(`total paid calls: ${calls}`);
if (/Error|error/.test(log) && process.env.SHOWLOG) console.log(log.slice(-1500));
process.exit(out.some(x=>x.startsWith("FAIL"))?1:0);
