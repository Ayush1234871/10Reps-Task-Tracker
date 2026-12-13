import {readWithRetry} from './db-read';
import {env} from 'cloudflare:workers';
export const normalizeEmail=(email:string)=>email.trim().toLowerCase();
export async function emailFingerprint(email:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalizeEmail(email)));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function isEmailBlocked(email:string){const hash=await emailFingerprint(email);return !!await readWithRetry(()=>env.DB!.prepare('SELECT email_hash FROM removed_emails WHERE email_hash=?').bind(hash).first());}
export async function purgeRemovedFiles(){
 const rows=(await env.DB!.prepare('SELECT object_key FROM storage_deletions LIMIT 100').all()).results as {object_key:string}[];
 let pending=0;
 for(const row of rows){try{if(!env.BUCKET)throw Error('Storage unavailable');await env.BUCKET.delete(row.object_key);await env.DB!.prepare('DELETE FROM storage_deletions WHERE object_key=?').bind(row.object_key).run();}catch{pending++;}}
 return pending+Math.max(0,Number((await env.DB!.prepare('SELECT COUNT(*) AS n FROM storage_deletions').first<any>())?.n||0)-pending);
}
