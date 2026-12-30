import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile,spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import {promisify} from 'node:util';
const run=promisify(execFile),dist=fileURLToPath(new URL('../dist/',import.meta.url)),session='passport-survey-'+process.pid;
const survey={id:'w26g7m4Q',open:true,title:'겨울방학 스터디 모집',question:'주간 디스코드 모임 참여가능시간',timezone:'Asia/Seoul',days:['월','화','수','목','금'],startHour:11,slotsPerDay:24,slotMinutes:30,consentVersion:'2026-12-30.1'};
const future=new Date(Date.now()+3600000).toISOString();
let signedIn=false,response=null,payload=null,surveyGets=0;
const profile={id:'fixture',displayName:'합성 학생',studentId:'20260001',identityProvider:'usaint',department:'AI',academicStatus:'재학',universityVerifiedAt:new Date().toISOString(),universityVerifiedUntil:future,accessSuspended:false,membership:{status:'active',effectiveStatus:'active',roleLabel:'회원',verifiedUntil:future},minecraft:null,discordConnection:null,csrfToken:'fixture'};
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(url.pathname==='/v1/auth/session')return json(200,{authenticated:signedIn,csrfToken:'fixture',authMode:'university'});
 if(url.pathname==='/v1/me')return json(signedIn?200:401,signedIn?profile:{code:'session_required'});
 if(url.pathname==='/v1/me/servers')return json(200,{servers:[]});
 if(url.pathname==='/v1/privacy')return json(200,{version:'fixture',purpose:'fixture',items:['fixture'],retention:'fixture',withdrawal:'fixture'});
 if(url.pathname==='/v1/surveys/w26g7m4Q'){
  if(!signedIn)return json(401,{code:'session_required'});
  if(req.method==='PUT'){let s='';for await(const c of req)s+=c;payload=JSON.parse(s);assert.equal(req.headers['x-csrf-token'],'fixture');response={slots:payload.slots,unavailable:payload.unavailable,updatedAt:new Date().toISOString()};return json(200,{response})}
  surveyGets++;return json(200,{survey,identity:{displayName:profile.displayName,studentId:profile.studentId,membershipStatus:'active'},response});
 }
 if(url.pathname.startsWith('/v1/'))return json(404,{});
 const requested=path.resolve(dist,'.'+(['/', '/s/w26g7m4Q'].includes(url.pathname)?'/index.html':url.pathname));
 if(!requested.startsWith(dist))return json(404,{});
 try{const data=await readFile(requested);res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'}[path.extname(requested)]||'application/octet-stream','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'"});res.end(data)}catch{json(404,{})}
});

test('touch drag selects and clears a rectangular range with actual CDP touch input',{timeout:45000},async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'survey-touch-'));
 const bin=process.env.PASSPORT_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
 const chrome=spawn(bin,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+temp,'about:blank'],{stdio:'ignore'});
 let ws;
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let port;
  for(let n=0;n<80;n++){try{port=(await readFile(path.join(temp,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await wait(100)}}
  assert.ok(port,'Chrome CDP ready');
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let serial=0;const pending=new Map();
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const [resolve,reject]=pending.get(m.id);pending.delete(m.id);m.error?reject(m.error):resolve(m.result)}});
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}))});
  const ev=async expression=>(await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  const until=async expr=>{for(let n=0;n<100;n++){if(await ev(expr))return;await wait(100)}assert.fail(expr)};
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  signedIn=true;
  await cdp('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/s/w26g7m4Q'});
  await until('document.querySelectorAll("[data-slot]").length===120');
  await ev('document.querySelector("[data-slot]").scrollIntoView({block:"center"})');
  const point=async id=>ev('(()=>{const r=document.querySelector(\'[data-slot="'+id+'"]\').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  const a=await point(0),b=await point(26);
  assert.ok(a.y>=0&&b.y<844);
  assert.equal(await ev('getComputedStyle(document.querySelector("[data-slot]")).touchAction'),'pan-y');
  const tap=async p=>{await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait(150)};
  const drag=async()=>{await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});await wait(340);for(let i=1;i<=8;i++){await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*i/8,y:a.y+(b.y-a.y)*i/8}]});await wait(30)}await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait(150)};
  const selected=async()=>ev('Array.from(document.querySelectorAll("[data-slot][aria-pressed=true]"),e=>Number(e.dataset.slot)).sort((a,b)=>a-b)');
  const priorScroll=await ev('scrollY');
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y+90}]});
  for(let i=1;i<=5;i++){await cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x,y:a.y+90-i*28}]});await wait(15)}
  await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait(250);
  assert.deepEqual(await selected(),[]);assert.ok(await ev('scrollY')>priorScroll,'quick swipe scrolls');
  await ev('document.querySelector("[data-slot]").scrollIntoView({block:"center"})');await wait(300);
  Object.assign(a,await point(0));Object.assign(b,await point(26));
  await drag();assert.deepEqual(await selected(),[0,1,2,24,25,26]);
  await drag();assert.deepEqual(await selected(),[]);
  await tap(a);assert.deepEqual(await selected(),[0]);
  await tap(a);assert.deepEqual(await selected(),[]);
 }finally{ws?.close();chrome.kill('SIGTERM');await new Promise(r=>server.close(r));await wait(300);await rm(temp,{recursive:true,force:true}).catch(()=>{})}
});
