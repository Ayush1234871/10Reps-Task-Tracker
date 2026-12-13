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

env.TRUST_SITES_IDENTITY='true';legacy={email:'ayush@example.com',userId:'ayush'};
const request=async body=>{const r=await workspace.POST(new Request('https://workspace.example.com/api/workspace',{method:'POST',body:JSON.stringify(body)}));return {status:r.status,...await r.json()};};
assert.equal((await request({action:'setup'})).status,200);
const seed=(id,kind,data)=>sql.prepare('INSERT INTO records(id,kind,data,version,updated) VALUES(?,?,?,1,?)').run(id,kind,JSON.stringify(data),new Date(now).toISOString());
seed('revoked','member',{name:'Removed',email:'removed@example.com',revoked:true});
seed('duplicate','member',{name:'Duplicate',email:'FAISAL@EXAMPLE.COM'});
env.RESEND_API_KEY='test-provider-key';env.MAIL_FROM='Workspace <notifications@example.com>';env.APP_URL='https://workspace.example.com';
const scheduled={member:'ayush',start:'2026-12-14',end:'2026-12-16',type:'Leave',note:'A private personal reason'};
const leave=await request({kind:'leave',data:scheduled});assert.equal(leave.status,200,JSON.stringify(leave));assert.equal(sent.length,3,'three other teammates, including the mentor, receive the notice');
assert.deepEqual(new Set(sent.map(m=>m.to[0])),new Set(['faisal@example.com','gaurav@example.com','ritvik@example.com']));
assert.ok(sent.every(m=>/Leave scheduled: Ayush/.test(m.subject)&&/14 Dec 2026 through 16 Dec 2026/.test(m.text)&&!m.text.includes(scheduled.note)));
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM email_jobs').get().n,3);await Promise.all([mail.processReminders(),mail.processReminders()]);assert.equal(sent.length,3,'scheduler retries do not duplicate notices');
assert.equal((await request({kind:'leave',id:leave.id,version:0,data:{...scheduled,end:'2026-12-17'}})).status,409);assert.equal(sent.length,3,'stale edits do not queue emails');
assert.equal((await request({kind:'leave',id:leave.id,version:1,data:{...scheduled,note:'Changed note only'}})).status,200);assert.equal(sent.length,3,'note-only changes do not email the team');
assert.equal((await request({kind:'leave',id:leave.id,version:2,data:{...scheduled,type:'Week off',end:'2026-12-17'}})).status,200);assert.equal(sent.length,6);assert.match(sent.at(-1).subject,/Week off updated/);assert.match(sent.at(-1).text,/Previous schedule/);
assert.equal((await request({action:'delete',kind:'leave',id:leave.id,version:1})).status,409);assert.equal(sent.length,6);
assert.equal((await request({action:'delete',kind:'leave',id:leave.id,version:3})).status,200);assert.equal(sent.length,9);assert.match(sent.at(-1).subject,/Week off cancelled/);
const manager=load('app/api/notifications/route.ts');
let response=await manager.POST(new Request('https://workspace.example.com/api/notifications',{method:'POST',body:JSON.stringify({action:'settings',enabled:true,assignment:true,deadline:true,timeOff:false,leadHours:24})}));assert.equal(response.status,200);
const muted=await request({kind:'leave',data:{...scheduled,member:'gaurav'}});assert.equal(muted.status,200);assert.equal(sent.length,9,'time-off notices respect their separate setting');
assert.equal(JSON.parse(sql.prepare("SELECT data FROM records WHERE id='config:notifications'").get().data).timeOff,false);
sql.prepare("UPDATE records SET data=json_set(data,'$.timeOff',1) WHERE id='config:notifications'").run();
failMail=true;const retry=await request({kind:'leave',data:{...scheduled,type:'Week off'}});assert.equal(retry.status,200);assert.equal(sent.length,9);assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM email_jobs WHERE status='retry'").get().n,3);
failMail=false;now+=120000;await mail.processReminders();assert.equal(sent.length,12,'transient sender failures retry automatically');
// Pending schedules superseded before delivery must not announce the old dates.
env.RESEND_API_KEY='';const pending=await request({kind:'leave',data:{...scheduled,member:'gaurav'}});
assert.equal((await request({kind:'leave',id:pending.id,version:1,data:{...scheduled,member:'gaurav',start:'2026-12-20',end:'2026-12-22'}})).status,200);
env.RESEND_API_KEY='test-provider-key';await Promise.all([mail.processReminders(),mail.processReminders()]);assert.equal(sent.length,15);assert.ok(sent.slice(-3).every(m=>m.subject.includes('updated')&&m.text.includes('20 Dec 2026')));
const logs=await(await manager.GET()).json();assert.ok(logs.jobs.some(j=>j.type==='time-off'&&j.status==='sent'));assert.equal(Boolean(logs.settings.timeOff),true);
// Removing the subject purges all their notices, including copies for other recipients.
legacy={email:'ritvik@example.com',userId:'hritvik'};
const management=load('app/api/manage/route.ts');const target=sql.prepare("SELECT * FROM records WHERE id='gaurav'").get();
const removed=await management.POST(new Request('https://workspace.example.com/api/manage',{method:'POST',body:JSON.stringify({action:'remove-member',id:target.id,version:target.version,confirmation:'gaurav@example.com'})}));assert.equal(removed.status,200);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM email_jobs WHERE json_extract(payload,'$.subjectMember')='gaurav' OR json_extract(payload,'$.member')='gaurav'").get().n,0);
console.log('PASS: automatic leave/week-off scheduling, edits and cancellations; all other active teammates/mentor; deduplicated recipients; no private notes; stale-edit and note-only suppression; settings; concurrent deduplication; retries; superseded notice cancellation; delivery logs; removed-member cleanup. No real emails sent.');
