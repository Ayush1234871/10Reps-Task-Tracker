import {env} from 'cloudflare:workers';
import {headers} from 'next/headers';

export const accountSchema = [
 `CREATE TABLE IF NOT EXISTS accounts (email TEXT PRIMARY KEY, member_id TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, access_role TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, profile TEXT NOT NULL, created TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS account_sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS account_tokens (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS auth_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS email_jobs (id TEXT PRIMARY KEY, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, lease_until INTEGER NOT NULL DEFAULT 0, sent_at TEXT, last_error TEXT)`,
 `CREATE INDEX IF NOT EXISTS email_jobs_pending ON email_jobs(status,next_at)`,
 `CREATE INDEX IF NOT EXISTS account_sessions_email ON account_sessions(email)`,
];
let ready:Promise<unknown>|undefined;
export async function ensureAccounts(){
 if(!ready)ready=env.DB!.prepare('SELECT email FROM accounts LIMIT 1').first().catch(e=>{ready=undefined;throw e;});
 await ready;
}
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export const randomToken=()=>hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
export const digest=async(s:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
export async function hashPassword(password:string,salt=randomToken()){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const value=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);
 return {hash:hex(value),salt};
}
export function constantEqual(a:string,b:string){let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0;}
export async function getSessionUser(){
 await ensureAccounts();
 const h=await headers(),token=h.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('tenreps_session='))?.slice(16);
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 const row=await env.DB!.prepare('SELECT a.email,a.member_id,a.profile FROM account_sessions s JOIN accounts a ON a.email=s.email WHERE s.token_hash=? AND s.expires>? AND a.verified=1').bind(await digest(token),Date.now()).first<any>();
 if(!row)return null;
 const p=JSON.parse(row.profile);return {userId:row.member_id,email:row.email,displayName:p.name,fullName:p.name};
}
export function sessionCookie(token:string,req:Request,maxAge=7*86400){
 const secure=new URL(req.url).protocol==='https:'?'; Secure':'';
 return `tenreps_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export async function issueSession(email:string){const token=randomToken();await env.DB!.prepare('INSERT INTO account_sessions(token_hash,email,expires) VALUES(?,?,?)').bind(await digest(token),email,Date.now()+7*86400000).run();return token;}
export async function rateLimit(req:Request,email:string){
 await ensureAccounts();const now=Date.now(),bucket=Math.floor(now/900000),ip=req.headers.get('CF-Connecting-IP')||'local';
 for(const [key,max]of [[`ip:${ip}`,60],[`email:${email}`,15]] as const){
  const id=await digest(`${key}:${bucket}`);
  const r=await env.DB!.prepare('INSERT INTO auth_limits(id,count,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 WHERE count<?').bind(id,now+900000,max).run();
  if(!r.meta.changes)return false;
 }
 await env.DB!.prepare('DELETE FROM auth_limits WHERE expires<?').bind(now).run();
 return true;
}
