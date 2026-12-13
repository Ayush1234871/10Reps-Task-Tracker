import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('drizzle/0000_small_edwin_jarvis.sql','utf8'));
sql.exec(readFileSync('drizzle/0001_accounts_and_notifications.sql','utf8'));
sql.exec(readFileSync('drizzle/0002_member_removal.sql','utf8'));
const db={prepare(query){let values=[];return {bind(...args){values=args;return this;},async first(){return sql.prepare(query).get(...values);},async all(){return {results:sql.prepare(query).all(...values)};},async run(){const r=sql.prepare(query).run(...values);return {meta:{changes:Number(r.changes)}};}};},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
let currentHeaders=new Headers(),legacy=null,now=Date.parse('2026-12-11T06:00:00Z'),failMail=false;
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
const env={DB:db,AUTH_LOCAL_PREVIEW:'true',ADMIN_REGISTRATION_KEY:'test-admin-key'};
const sent=[],cache=new Map();
function load(file){file=resolve(file);if(cache.has(file))return cache.get(file).exports;const mod={exports:{}};cache.set(file,mod);const context={exports:mod.exports,require(id){if(id==='cloudflare:workers')return {env};if(id==='next/headers')return {headers:async()=>currentHeaders};if(id.endsWith('chatgpt-auth'))return {getChatGPTUser:async()=>legacy};const target=resolve(dirname(file),id);if(target.endsWith('.json'))return {default:JSON.parse(readFileSync(target,'utf8'))};return load(target+'.ts');},setTimeout,crypto,TextEncoder,Request,Response,Headers,URL,AbortSignal,Intl,Date:Clock,console,fetch:async(url,init)=>{assert.equal(url,'https://api.resend.com/emails');if(failMail)return Response.json({error:'temporary'},{status:500});sent.push({key:init.headers['Idempotency-Key'],...JSON.parse(init.body)});return Response.json({id:'provider-'+sent.length});}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);return mod.exports;}
const auth=load('app/api/account/route.ts'),workspace=load('app/api/workspace/route.ts'),mail=load('app/mail.ts'),identity=load('app/account-auth.ts');
async function call(b){const r=await auth.POST(new Request('http://127.0.0.1/api/account',{method:'POST',headers:currentHeaders,body:JSON.stringify(b)}));return {status:r.status,cookie:r.headers.get('set-cookie'),...await r.json()};}
const profile={name:'New teammate',email:'new.joiner@example.com',password:'a-long-unique-password',role:'Designer',accessRole:'member',morningStart:'07:00',morningEnd:'14:30',dailyHours:8.5,eveningHours:1};
let r=await call({action:'signup',...profile});assert.equal(r.status,201);assert.ok(r.previewUrl);assert.equal((await call({action:'login',...profile})).status,403);assert.equal((await call({action:'signup',...profile})).status,409);
const token=new URL(r.previewUrl).searchParams.get('token');assert.equal((await call({action:'confirm',token})).status,200);assert.equal((await call({action:'confirm',token})).status,400);
assert.equal((await call({action:'login',...profile,password:'incorrect'})).status,401);
r=await call({action:'login',...profile});assert.equal(r.status,200);assert.match(r.cookie,/HttpOnly/);assert.match(r.cookie,/SameSite=Lax/);currentHeaders=new Headers({Cookie:r.cookie.split(';')[0]});
let data=await (await workspace.GET()).json();assert.equal(data.role,'member');assert.equal(data.records.filter(x=>x.kind==='member').length,1);assert.equal(data.records[0].data.dailyHours,8.5);assert.equal(JSON.stringify(data).includes('password_hash'),false);assert.equal(JSON.stringify(data).includes(profile.password),false);
assert.equal((await call({action:'signup',...profile,email:'admin-candidate@example.com',accessRole:'admin'})).status,403);
let admin=await call({action:'signup',...profile,email:'admin-candidate@example.com',accessRole:'admin',adminKey:env.ADMIN_REGISTRATION_KEY});assert.equal(admin.status,201);assert.equal((await call({action:'confirm',token:new URL(admin.previewUrl).searchParams.get('token')})).status,200);
await call({action:'logout'});assert.equal(await identity.getSessionUser(),null);currentHeaders=new Headers();
const reset=await call({action:'forgot',email:profile.email});const resetToken=new URL(reset.previewUrl).searchParams.get('token');assert.equal((await call({action:'reset-password',token:resetToken,password:'my-new-long-password'})).status,200);assert.equal((await call({action:'login',...profile})).status,401);
r=await call({action:'login',...profile,password:'my-new-long-password'});currentHeaders=new Headers({Cookie:r.cookie.split(';')[0]});assert.equal((await identity.getSessionUser()).email,profile.email);
const account=sql.prepare('SELECT * FROM accounts WHERE email=?').get(profile.email);assert.notEqual(account.password_hash,profile.password);assert.equal(account.password_hash.length,64);
env.RESEND_API_KEY='test-provider-key';env.MAIL_FROM='Workspace <notifications@example.com>';env.APP_URL='https://workspace.example.com';
const post=async b=>{const response=await workspace.POST(new Request(env.APP_URL+'/api/workspace',{method:'POST',body:JSON.stringify(b)}));const d=await response.json();assert.equal(response.status,200,JSON.stringify(d));return d;};
const saved=await post({kind:'task',data:{title:'A task for the new teammate',member:account.member_id,due:'2026-12-12',dueTime:'11:31',status:'Open',priority:'High'}});assert.equal(sent.length,1);assert.match(sent[0].subject,/assigned/);assert.equal(sent[0].to[0],profile.email);
await mail.processReminders();assert.equal(sent.length,1,'assignment retries must not duplicate delivery');
now+=60*1000;await Promise.all([mail.processReminders(),mail.processReminders()]);assert.equal(sent.length,2,'due reminder is delivered once with concurrent workers');
await post({kind:'task',id:saved.id,version:1,data:{title:'A task for the new teammate',member:account.member_id,due:'2026-12-12',dueTime:'11:31',status:'Completed',priority:'High'}});await mail.processReminders();assert.equal(sent.length,2,'completion suppresses deadline reminders');
failMail=true;const retry=await post({kind:'task',data:{title:'Retry task',member:account.member_id,due:null,status:'Open'}});assert.equal(sql.prepare("SELECT status FROM email_jobs WHERE id LIKE ?").get('assignment:'+retry.id+'%').status,'retry');failMail=false;now+=120000;await mail.processReminders();assert.equal(sent.length,3);
const foreign=await auth.POST(new Request('http://127.0.0.1/api/account',{method:'POST',headers:{Origin:'https://foreign.example.com'},body:JSON.stringify({action:'logout'})}));assert.equal(foreign.status,403);
for(let i=0;i<16;i++)r=await call({action:'login',email:'rate-limited@example.com',password:'bad'});assert.equal(r.status,429);
console.log('PASS: open member signup, email verification, protected admin signup, profile creation, hashed passwords, session cookies/logout, password reset, private credential isolation, CSRF checks, throttling, assignment emails, deadline reminders, concurrent deduplication, completion suppression, and failed-email retry.');
