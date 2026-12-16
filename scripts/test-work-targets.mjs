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

const seed=(id,kind,data)=>sql.prepare('INSERT INTO records(id,kind,data,version,updated) VALUES(?,?,?,4,?)').run(id,kind,JSON.stringify(data),'2026-12-15T00:00:00Z');
seed('ayush','member',{name:'Ayush',email:'ayush@example.com',dailyHours:8.5,eveningHours:1,morningStart:'06:00',morningEnd:'13:30',role:'Team Lead',custom:'Retain profile info'});
seed('faisal','member',{name:'Faisal',email:'faisal@example.com',dailyHours:8.5,eveningHours:1});
seed('gaurav','member',{name:'Gaurav',email:'gaurav@example.com',dailyHours:8,eveningHours:1});
seed('hritvik','member',{name:'Ritvik',email:'ritvik@example.com',dailyHours:8.5,eveningHours:1});
seed('old-session','session',{member:'ayush',start:'2026-12-15T00:30:12Z',end:'2026-12-15T08:00:34Z',period:'Morning'});
seed('running-session','session',{member:'faisal',start:'2026-12-16T00:30:12Z',end:null,period:'Morning'});
for(const kind of ['task','task-snapshot','file','leave','update','event'])seed('retain-'+kind,kind,{member:'ayush',title:'Preserve '+kind,body:'Existing data',resetId:kind==='update'?'archive':null});
for(const [email,id]of [['ayush@example.com','ayush'],['faisal.alternate@example.com','alias-account'],['ritvik@example.com','hritvik']])sql.prepare('INSERT INTO accounts(email,member_id,password_hash,salt,access_role,verified,profile,created) VALUES(?,?,?,?,?,1,?,?)').run(email,id,'unchanged-hash','unchanged-salt',id==='hritvik'?'admin':'member',JSON.stringify({name:id,dailyHours:8.5,eveningHours:1,morningStart:'06:00',role:'Preserve role'}),'2026-12-15');
const before=sql.prepare('SELECT * FROM records ORDER BY id').all(),accountsBefore=sql.prepare('SELECT * FROM accounts ORDER BY email').all();
const updater=load('app/work-target-update.ts');await updater.applyWorkTargetUpdate();
for(const old of before){const saved=sql.prepare('SELECT * FROM records WHERE id=?').get(old.id);if(['ayush','faisal'].includes(old.id)){assert.deepEqual(JSON.parse(saved.data),{...JSON.parse(old.data),dailyHours:8,eveningHours:1});assert.equal(saved.version,old.version+1);}else assert.deepEqual(saved,old,'existing '+old.kind+' data must remain byte-for-byte unchanged');}
for(const old of accountsBefore){const saved=sql.prepare('SELECT * FROM accounts WHERE email=?').get(old.email),target=old.email!=='ritvik@example.com';assert.deepEqual({...saved,profile:old.profile},{...old},'credentials and identity remain unchanged');assert.deepEqual(JSON.parse(saved.profile),{...JSON.parse(old.profile),...(target?{dailyHours:8,eveningHours:1}:{})});}
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM records').get().n,before.length+1,'only the completion marker is added');
const once=sql.prepare('SELECT * FROM records ORDER BY id').all();await updater.applyWorkTargetUpdate();assert.deepEqual(sql.prepare('SELECT * FROM records ORDER BY id').all(),once,'repeat requests are idempotent');
sql.prepare("UPDATE records SET data=json_set(data,'$.dailyHours',9) WHERE id='ayush'").run();cache.delete(resolve('app/work-target-update.ts'));await load('app/work-target-update.ts').applyWorkTargetUpdate();assert.equal(JSON.parse(sql.prepare("SELECT data FROM records WHERE id='ayush'").get().data).dailyHours,9,'a later intentional profile edit is not overwritten by a new server instance');
console.log('PASS: targeted eight-hour daily goals, one-hour evening goals, unchanged other members, byte-for-byte retained sessions/tasks/files/reports/history, preserved credentials, idempotent updates, and preserved later profile edits.');
