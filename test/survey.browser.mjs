import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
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
const browser=async(...args)=>(await run(process.env.PASSPORT_AGENT_BROWSER||'npx',[...(process.env.PASSPORT_AGENT_BROWSER?[]:['--yes','agent-browser@0.38.1']),'--session',session,...args],{timeout:30000,maxBuffer:1e6})).stdout.trim();
const inspect=async expression=>{let value=JSON.parse(await browser('eval',`JSON.stringify(${expression})`));if(typeof value==='string')value=JSON.parse(value);return value;};
const until=async expression=>{for(let n=0;n<20;n++){if(await inspect(expression))return;await new Promise(resolve=>setTimeout(resolve,250));}assert.fail(expression);};
const click=name=>browser('find','role','button','click','--name',name);
const open=async url=>{await browser('open','about:blank');await browser('open',url);await browser('wait','--load','networkidle')};
test('study survey portal requires login, selects weekday times, persists and edits responses',{timeout:180000},async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port+'/s/w26g7m4Q';
 try{
  await open(origin);await until('Boolean(document.querySelector(".survey-login-card"))');assert.equal(await inspect('document.querySelector(".survey-grid")===null'),true);assert.equal(surveyGets,0);assert.equal(await inspect('document.querySelector(".app-sidebar, .topbar, nav")===null'),true);
  signedIn=true;await browser('eval','sessionStorage.setItem("passport-survey-return",JSON.stringify({id:"w26g7m4Q",at:Date.now()}))');await browser('open',origin.replace('/s/w26g7m4Q','/'));await until('location.pathname==="/s/w26g7m4Q"');await until('document.querySelectorAll("[data-slot]").length===120');
  assert.equal(await inspect('document.querySelector(".survey-person").textContent.includes("20260001")'),true);assert.equal(await inspect('document.querySelectorAll(".survey-person input").length'),0);assert.equal(await inspect('document.querySelector(".survey-person small, .survey-legend, .survey-consent, .survey-tz")===null'),true);assert.equal(await inspect('document.querySelector(".survey-confirm").open'),false);assert.equal(await inspect('document.querySelector(".app-sidebar, .topbar, nav")===null'),true);
  await browser('set','viewport','1440','900');await browser('screenshot','/tmp/overworld-survey-desktop.png','--full');await browser('set','viewport','390','844');await browser('screenshot','/tmp/overworld-survey-mobile-v5.png','--full');await browser('set','viewport','1440','900');
  await click('월요일 11:00–11:30');await until('document.querySelectorAll("[data-slot]")[0].getAttribute("aria-pressed")==="true"');
  await click('금요일 22:30–23:00');await click('제출');await until('document.querySelector(".survey-confirm").open');assert.equal(payload,null);await click('동의하고 제출');await until('Boolean(document.querySelector(".survey-success"))');assert.deepEqual(payload.slots,[0,119]);assert.equal(payload.unavailable,false);assert.equal(payload.consentAccepted,true);assert.equal(Object.hasOwn(payload,'studentId'),false);
  await open(origin);await until('Boolean(document.querySelector(".survey-success"))');assert.equal(await inspect('document.querySelectorAll(".survey-cell.selected").length'),2);
  await browser('set','viewport','390','844');assert.equal(await inspect('document.documentElement.scrollWidth<=innerWidth'),true);await browser('screenshot','/tmp/overworld-survey-mobile.png','--full');
  await browser('find','role','checkbox','click','--name','참여 어려움 (희망하지 않음)');await until('document.querySelectorAll(".survey-cell:disabled").length===120');await click('응답 수정');await until('Boolean(document.querySelector(".survey-success"))');assert.equal(payload.unavailable,true);assert.deepEqual(payload.slots,[]);
  assert.equal(await browser('errors'),'');
 }finally{await browser('close').catch(()=>{});await new Promise(r=>server.close(r));}
});
