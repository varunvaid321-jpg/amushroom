import http from "node:http"; import { spawn } from "node:child_process"; import fs from "node:fs";
const SP=process.argv[2] || (await import("node:os")).tmpdir(), ROOT=process.argv[3] || new URL("..", import.meta.url).pathname; let calls=0, failMode=false;
const stub=http.createServer((q,r)=>{let b="";q.on("data",c=>b+=c);q.on("end",()=>{calls++; if(failMode){r.writeHead(500);r.end("{}");return;}
 setTimeout(()=>{r.writeHead(200,{"content-type":"application/json"});r.end(JSON.stringify({result:{classification:{suggestions:[{name:"Amanita muscaria",probability:0.55,details:{common_names:["Fly agaric"]}},{name:"Amanita pantherina",probability:0.40,details:{}}]}}}));},100);});});
await new Promise(r=>stub.listen(4599,r));
for (const f of ["u.db","u.db-wal","u.db-shm"]) { try { fs.unlinkSync(`${SP}/${f}`); } catch {} }
const env={...process.env,PORT:"4597",MUSHROOM_API_URL:"http://127.0.0.1:4599/id",MUSHROOM_API_KEY:"stub",TURSO_DATABASE_URL:`file:${SP}/u.db`,TURSO_AUTH_TOKEN:"",TRUST_PROXY:"true",NODE_ENV:"test",RESEND_API_KEY:"",STRIPE_SECRET_KEY:""};
const srv=spawn("node",["server.js"],{cwd:ROOT,env,stdio:["ignore","pipe","pipe"]}); let log=""; srv.stdout.on("data",d=>log+=d); srv.stderr.on("data",d=>log+=d);
const B="http://127.0.0.1:4597";
for(let i=0;i<60;i++){try{await fetch(B+"/api/quota");break;}catch{await new Promise(r=>setTimeout(r,250));}}
const reg=await fetch(B+"/api/auth/register",{method:"POST",headers:{"content-type":"application/json","cf-connecting-ip":"198.51.100.50"},body:JSON.stringify({email:"tester@example.test",password:"Testpass-12345",name:"Tester"})});
const cookie=(reg.headers.get("set-cookie")||"").split(";")[0];
const img=Buffer.alloc(2048,7).toString("base64");
const scan=(n=1)=>fetch(B+"/api/identify",{method:"POST",headers:{"content-type":"application/json",cookie,"cf-connecting-ip":"198.51.100.50"},body:JSON.stringify({images:Array(n).fill(img),photoRoles:["top","gills"].slice(0,n),imageMeta:Array(n).fill({filename:"a.jpg",mimeType:"image/jpeg",size:2048})})}).then(async r=>({s:r.status,b:await r.json().catch(()=>({}))}));
const out=[]; const check=(n,ok,d="")=>out.push(`${ok?"PASS":"FAIL"}  ${n}${d?"  ("+d+")":""}`);
check("free account registered", reg.status===200||reg.status===201, `status ${reg.status}`);
// failure gives scan back
failMode=true; const f=await scan(); failMode=false;
const q1=await fetch(B+"/api/quota",{headers:{cookie}}).then(x=>x.json());
check("service failure returns the scan", f.s===502 && q1.used===0, `status ${f.s}, used ${q1.used}`);
// 2-photo scan triggers per-photo check: 1 + 2 calls
let c0=calls; const two=await scan(2);
check("2-photo uncertain scan = 3 paid calls, counted once", two.s===200 && calls-c0===3, `paid ${calls-c0}`);
// 8 simultaneous single-photo scans with 4 left -> exactly 4 allowed
c0=calls; const par=await Promise.all(Array.from({length:8},()=>scan(1)));
const ok=par.filter(x=>x.s===200).length;
check("8 simultaneous scans with 4 left: exactly 4 allowed", ok===4 && calls-c0===4, `allowed ${ok}, paid ${calls-c0}`);
const q2=await fetch(B+"/api/quota",{headers:{cookie}}).then(x=>x.json());
check("quota shows 5 of 5 used", q2.used===5 && q2.limit===5, JSON.stringify(q2));
srv.kill(); stub.close();
console.log(out.join("\n"));
process.exit(out.some(x=>x.startsWith("FAIL"))?1:0);
