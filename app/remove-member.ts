import {env} from 'cloudflare:workers';
import {emailFingerprint,purgeRemovedFiles,normalizeEmail} from './member-access';
import {memberAliases,matchesMember} from './team-identity';

export async function removeMember(id:string,version:number,confirmation:string,user:{email:string;userId?:string}){
 const db=env.DB!,target=await db.prepare("SELECT * FROM records WHERE id=? AND kind='member'").bind(id).first<any>();
 if(!target)return {status:404,error:'This member is no longer in the workspace.'};
 const data=JSON.parse(target.data);
 if(matchesMember({...target,data},user))return {status:400,error:'You cannot remove your own admin account.'};
 if(version!==target.version)return {status:409,error:'This profile changed. Refresh before removing it.'};
 if(confirmation!==data.email)return {status:400,error:'Type the member’s email exactly to confirm removal.'};
 const members=(await db.prepare("SELECT * FROM records WHERE kind='member'").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 const accounts=(await db.prepare('SELECT email,member_id FROM accounts').all()).results as {email:string;member_id:string}[];
 const ids=new Set<string>([id]),emails=new Set<string>();
 // Include alternate sign-in addresses and profiles linked to those addresses.
 let changed=true;while(changed){const before=ids.size+emails.size;
  for(const memberId of ids)for(const email of memberAliases(memberId))emails.add(normalizeEmail(email));
  for(const m of members)if(ids.has(m.id)||emails.has(normalizeEmail(m.data.email||''))){ids.add(m.id);if(m.data.email)emails.add(normalizeEmail(m.data.email));}
  for(const a of accounts)if(ids.has(a.member_id)||emails.has(normalizeEmail(a.email))){ids.add(a.member_id);emails.add(normalizeEmail(a.email));}
  changed=before!==ids.size+emails.size;
 }
 if(members.some(m=>ids.has(m.id)&&matchesMember(m,user)))return {status:400,error:'You cannot remove your own admin account.'};
 const linked=members.filter(m=>ids.has(m.id)),names=linked.map(m=>normalizeEmail(m.data.name||'')),userIds=linked.map(m=>m.data.userId).filter(Boolean);
 const hashes=await Promise.all([...emails].map(emailFingerprint)),now=new Date().toISOString();
 const scope=[JSON.stringify([...ids]),JSON.stringify([...emails]),JSON.stringify(userIds),JSON.stringify(names)];
 const cte='WITH scope AS (SELECT ? AS ids,? AS emails,? AS userIds,? AS names) ';
 const inIds=(path:string)=>`json_extract(data,'${path}') IN (SELECT value FROM json_each(scope.ids))`;
 const inEmails=(path:string)=>`lower(trim(json_extract(data,'${path}'))) IN (SELECT value FROM json_each(scope.emails))`;
 const personal=`(kind IN ('session','leave','update','inactivity') AND ${inIds('$.member')}) OR (kind='file' AND (${inIds('$.actorMember')} OR ${inEmails('$.actor')}))`;
 const statements=[db.prepare("INSERT INTO retired_members(member_id) SELECT CASE WHEN EXISTS(SELECT 1 FROM records WHERE id=? AND kind='member' AND version=?) THEN ? ELSE NULL END").bind(id,version,id),...hashes.map(hash=>db.prepare('INSERT OR IGNORE INTO removed_emails(email_hash) VALUES(?)').bind(hash)),...[...ids].filter(v=>v!==id).map(v=>db.prepare('INSERT OR IGNORE INTO retired_members(member_id) VALUES(?)').bind(v))];
 // These queries include records saved after the confirmation dialog opened.
 statements.push(db.prepare(cte+`INSERT OR IGNORE INTO storage_deletions(object_key) SELECT id FROM records,scope WHERE kind='file' AND (json_extract(data,'$.size')>0 OR json_extract(data,'$.url') IS NULL) AND (${inIds('$.actorMember')} OR ${inEmails('$.actor')})`).bind(...scope));
 statements.push(db.prepare(cte+`DELETE FROM records WHERE kind='event' AND json_extract(data,'$.task') IN (SELECT id FROM records,scope WHERE ${personal})`).bind(...scope));
 statements.push(db.prepare(cte+`DELETE FROM records WHERE id IN (SELECT id FROM records,scope WHERE ${personal})`).bind(...scope));
 // Clear identity fields without overwriting teammates' concurrent task edits.
 const paths:string[]=[];
 for(const prefix of ['$','$.previousData']){
  for(const key of ['member','actorMember'])paths.push(`CASE WHEN ${inIds(prefix+'.'+key)} THEN '${prefix}.${key}' ELSE '$.__unused_removed_field__' END`);
  for(const key of ['actor','closedBy','createdBy','updatedBy','invitedBy','restoredBy','markedBy','voidedBy','inactiveBy','email'])paths.push(`CASE WHEN ${inEmails(prefix+'.'+key)} THEN '${prefix}.${key}' ELSE '$.__unused_removed_field__' END`);
  paths.push(`CASE WHEN json_extract(data,'${prefix}.userId') IN (SELECT value FROM json_each(scope.userIds)) THEN '${prefix}.userId' ELSE '$.__unused_removed_field__' END`);
  paths.push(`CASE WHEN lower(trim(json_extract(data,'${prefix}.sourceOwner'))) IN (SELECT value FROM json_each(scope.names)) OR ${inIds(prefix+'.member')} THEN '${prefix}.sourceOwner' ELSE '$.__unused_removed_field__' END`);
 }
 const cleared=`json_remove(data,${paths.join(',')})`;
 const cleaned=`CASE WHEN kind='task' AND ${inIds('$.member')} THEN json_set(${cleared},'$.member',NULL) WHEN kind='event' AND ${inEmails('$.actor')} THEN json_set(${cleared},'$.actor','Former teammate') ELSE ${cleared} END`;
 statements.push(db.prepare(cte+`, clean AS MATERIALIZED (SELECT id,data AS original,${cleaned} AS cleaned FROM records,scope WHERE kind!='member' OR id NOT IN (SELECT value FROM json_each(scope.ids))) UPDATE records SET data=(SELECT cleaned FROM clean WHERE clean.id=records.id),version=version+1,updated=? WHERE id IN (SELECT id FROM clean WHERE cleaned!=original)`).bind(...scope,now));
 statements.push(db.prepare(cte+"DELETE FROM records WHERE kind='member' AND id IN (SELECT value FROM scope,json_each(scope.ids))").bind(...scope));
 for(const table of ['account_sessions','account_tokens','accounts'])statements.push(db.prepare(cte+`DELETE FROM ${table} WHERE lower(email) IN (SELECT value FROM scope,json_each(scope.emails))`).bind(...scope));
 statements.push(db.prepare(cte+"DELETE FROM email_jobs WHERE lower(json_extract(payload,'$.to')) IN (SELECT value FROM scope,json_each(scope.emails)) OR lower(json_extract(payload,'$.actor')) IN (SELECT value FROM scope,json_each(scope.emails)) OR json_extract(payload,'$.member') IN (SELECT value FROM scope,json_each(scope.ids)) OR json_extract(payload,'$.subjectMember') IN (SELECT value FROM scope,json_each(scope.ids))").bind(...scope));
 try{await db.batch(statements);}catch(e){
  const current=await db.prepare("SELECT version FROM records WHERE id=? AND kind='member'").bind(id).first<any>();
  if(!current||current.version!==version)return {status:409,error:'This profile changed. Refresh before removing it.'};
  throw e;
 }
 let pending=1;try{pending=await purgeRemovedFiles();}catch{}
 return {ok:true,message:`Member removed. Their account, time records, leave, reports, and uploaded files were deleted. Shared tasks are now unassigned.${pending?' File storage cleanup will retry automatically.':''}`,pendingFileCleanup:pending};
}
