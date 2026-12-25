// End-to-end: real server.js + a fake identification provider that fails with its own
// name in the error. The browser-facing response must never carry provider text.
import http from "node:http";
import { createIsolatedApp, freePort } from "./lib/isolated-app.mjs";
const iso = createIsolatedApp(); process.on("exit", () => iso.cleanup());
const STUB_PORT = await freePort();
const LEAK = new RegExp(`SENTINELSECRET|PHOTOSENTINEL|kindwise|flowerchecker|mushroom\\.id|api-key|127\\.0\\.0\\.1:${STUB_PORT}`, "i");
let mode = "error500";
const stub = http.createServer((req, res) => { let b=""; req.on("data",c=>b+=c); req.on("end",()=>{
  if (mode === "error500") { res.writeHead(500,{"content-type":"application/json"}); res.end(JSON.stringify({error:"Kindwise internal error at mushroom.kindwise.com (FlowerChecker)",message:"echo key="+req.headers["api-key"]+" body="+b.slice(0,400)})); return; }
  if (mode === "text401") { res.writeHead(401,{"content-type":"text/plain"}); res.end("Invalid Api-Key "+req.headers["api-key"]+" for Kindwise mushroom.id body="+b.slice(0,200)); return; }
  if (mode === "sentinel") { res.writeHead(400,{"content-type":"application/json"}); res.end(JSON.stringify({error:"SENTINELSECRET-"+req.headers["api-key"]+" PHOTOSENTINEL-"+b.slice(20,60)})); return; }
  if (mode === "badjson") { res.writeHead(200,{"content-type":"application/json"}); res.end("{not json SENTINELSECRET kindwise"); return; }
  if (mode === "dropped") { req.socket.destroy(); return; }
  if (mode === "empty") { res.writeHead(200,{"content-type":"application/json"}); res.end(JSON.stringify({result:{classification:{suggestions:[]}}})); return; }
  res.writeHead(200,{"content-type":"application/json"}); res.end(JSON.stringify({result:{classification:{suggestions:[{name:"Amanita muscaria",probability:0.9,details:{common_names:["Fly agaric"]}}]}}}));
}); });
await new Promise(r=>stub.listen(STUB_PORT,"127.0.0.1",r));
const srv = await iso.start({ MUSHROOM_API_URL: `http://127.0.0.1:${STUB_PORT}/id`, MUSHROOM_API_KEY: "SECRETKEY123", TRUST_PROXY: "true", ANON_DAILY_CAP: "50" }, await freePort());
const { base } = srv;
const img = Buffer.alloc(2048, 7).toString("base64");
let n=10; const scan = () => fetch(`${base}/api/identify`,{method:"POST",headers:{"content-type":"application/json","cf-connecting-ip":`198.51.100.${n++}`},body:JSON.stringify({images:[img],photoRoles:["top"],imageMeta:[{filename:"a.jpg",mimeType:"image/jpeg",size:2048}]})}).then(async r=>({s:r.status,t:await r.text(),h:[...r.headers].map(x=>x.join(": ")).join("\n")}));
const out=[]; const check=(name,ok,detail="")=>{out.push(`${ok?"PASS":"FAIL"}  ${name}${detail?"  ("+detail+")":""}`);};
for (const m of ["error500","text401","sentinel","badjson","dropped","empty","ok"]) {
  mode = m; const r = await scan();
  check(`${m}: response body has no provider text`, !LEAK.test(r.t), `${r.s} ${r.t.slice(0,90)}`);
  check(`${m}: response headers have no provider text`, !LEAK.test(r.h));
}
mode="error500"; const e = await scan();
check("upstream failure gives a plain retry message", e.s===502 && /not available right now/i.test(e.t), e.t);
// Provider down entirely (connection refused)
stub.close(); await new Promise(r=>setTimeout(r,200)); const d = await scan();
check("provider unreachable: no host/port or provider text", !LEAK.test(d.t) && d.s===502, `${d.s} ${d.t}`);
const { log } = srv;
const idLines = log.split("\n").filter(l=>l.includes("[identify]"));
check("server log keeps only a fixed reason code and the status", /reason=bad_status status=500/.test(log) && /reason=bad_status status=401/.test(log) && /reason=bad_json/.test(log) && /reason=unreachable/.test(log), idLines.slice(0,6).join(" | "));
check("every [identify] log line is from the closed set", idLines.length>0 && idLines.every(l=>/^\[identify\] (failed reason=(unreachable|bad_status|unreadable|bad_json|empty|bad_shape|unexpected)( status=\d{3})?|identification key is not configured)$/.test(l.trim())), idLines.filter(l=>!/reason=/.test(l)).join(" | "));
check("provider error text never reaches the log", !/SENTINELSECRET|PHOTOSENTINEL|kindwise|flowerchecker|Invalid Api-Key/i.test(log));
check("server log never contains the API key", !/SECRETKEY123/.test(log));
check("server log never contains uploaded image data", !log.includes(img.slice(0,40)));
// Quota: a failed scan is given back (status codes and quota behaviour unchanged)
const q=await fetch(`${base}/api/quota`,{headers:{"cf-connecting-ip":"198.51.100.250"}}).then(x=>x.json());
mode="error500"; stub.listen(STUB_PORT,"127.0.0.1"); await new Promise(r=>setTimeout(r,200));
const f1=await fetch(`${base}/api/identify`,{method:"POST",headers:{"content-type":"application/json","cf-connecting-ip":"198.51.100.250"},body:JSON.stringify({images:[img],photoRoles:["top"],imageMeta:[{filename:"a.jpg",mimeType:"image/jpeg",size:2048}]})});
const q2=await fetch(`${base}/api/quota`,{headers:{"cf-connecting-ip":"198.51.100.250"}}).then(x=>x.json());
check("failed scan keeps status 502 and does not use up a free scan", f1.status===502 && q2.used===q.used, `502? ${f1.status}, used ${q.used}->${q2.used}`);
// Quota: garbled provider reply is a provider failure (scan given back); a real no-match keeps the scan counted.
const scanAs=(ip)=>fetch(`${base}/api/identify`,{method:"POST",headers:{"content-type":"application/json","cf-connecting-ip":ip},body:JSON.stringify({images:[img],photoRoles:["top"],imageMeta:[{filename:"a.jpg",mimeType:"image/jpeg",size:2048}]})});
const usedBy=(ip)=>fetch(`${base}/api/quota`,{headers:{"cf-connecting-ip":ip}}).then(x=>x.json()).then(j=>j.used);
mode="badjson"; const b0=await usedBy("198.51.100.251"); const br=await scanAs("198.51.100.251"); const b1=await usedBy("198.51.100.251");
check("garbled 200 reply: 502 retry message and the free scan is given back", br.status===502 && /not available right now/i.test(await br.text()) && b1===b0, `used ${b0}->${b1}`);
mode="empty"; const e0=await usedBy("198.51.100.252"); const er=await scanAs("198.51.100.252"); const e1=await usedBy("198.51.100.252");
check("real no-match: an honest empty result and the scan stays counted", er.status===200 && (await er.json()).matches.length===0 && e1===e0+1, `used ${e0}->${e1}`);
await srv.stop(); stub.close(); iso.checkIsolation(check); console.log(out.join("\n")); const f=out.filter(x=>x.startsWith("FAIL")).length; console.log(`\n${out.length-f}/${out.length} PASS`); process.exit(f?1:0);
