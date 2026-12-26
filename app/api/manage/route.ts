import {env} from 'cloudflare:workers';
import {workspaceAccess,denied,sameOrigin} from '../../access';
import {removeMember} from '../../remove-member';
import {emailFingerprint} from '../../member-access';
import {sendEmail,mailConfigured} from '../../mail';
import {matchesMember} from '../../team-identity';
import {makeResetKey,matchesResetKey} from '../../reset-key';
import {constantEqual} from '../../account-auth';
const reply=(value:any,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){
 const access=await workspaceAccess();if(!access.allowed)return denied(access);
 if(!sameOrigin(req))return reply({error:'Invalid request origin.'},403);
 try{
 const b=await req.json() as any,db=env.DB!,now=new Date().toISOString();
 if(b.action==='remove-member'){
  if(access.role!=='admin')return reply({error:'Only an admin can remove people.'},403);
  const result=await removeMember(String(b.id||''),Number(b.version),String(b.confirmation||''),access.user!);
  return reply(result,result.status||200);
 }
 if(b.action==='invite'){
  if(access.role!=='admin')return reply({error:'Only Ritvik can add people.'},403);
  const email=String(b.email||'').trim().toLowerCase(),role='member';
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)return reply({error:'Enter a valid sign-in email.'},400);
  const name=email.split('@')[0].replace(/[._+-]+/g,' ').replace(/\b\p{L}/gu,c=>c.toUpperCase()).slice(0,80);
  const members=(await db.prepare("SELECT * FROM records WHERE kind='member'").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
  if(members.some(m=>matchesMember(m,{email})))return reply({ok:true,message:'This email already has access through an existing team profile.'});
  const id='member:'+crypto.randomUUID();
  const result=await db.batch([db.prepare('DELETE FROM removed_emails WHERE email_hash=?').bind(await emailFingerprint(email)),db.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'member',?,1,? WHERE NOT EXISTS(SELECT 1 FROM records WHERE kind='member' AND lower(json_extract(data,'$.email'))=?)").bind(id,JSON.stringify({name,email,role:'Teammate',accessRole:role,invitedBy:access.user!.email,invitedAt:now}),now,email)]);
  let invitationSent=false;
  if(result[1].meta.changes&&mailConfigured())try{await sendEmail('invite:'+id,email,'You are invited to the 10Reps workspace',`An admin invited you to the 10Reps team workspace. Create a new account with this email at ${env.APP_URL}. If you were previously removed, your old password and data will not be restored.`);invitationSent=true;}catch{}
  return reply({ok:true,invitationSent,message:result[1].meta.changes?`Access granted to ${email}. ${invitationSent?'An invitation email was sent.':'Share the workspace link with them; the invitation email could not be sent.'} They can create a new account with this email.`:'This email already has a team profile.'});
 }
 if(b.action==='set-reset-key'){
  if(!access.canReset)return reply({error:'Only Ritvik, Ayush, and the workspace owner can configure the team reset key.'},403);
  if(env.ADMIN_LOGIN_PASSKEY)return reply({error:'Workspace reset uses the admin login passkey. A separate reset key cannot be set.'},409);
  const key=String(b.newKey||'');if(key.length<8||key.length>128||key!==b.confirmKey)return reply({error:'Use a team reset key of 8–128 characters and enter it twice.'},400);
  const old=await db.prepare("SELECT * FROM records WHERE id='config:reset-key' AND kind='config'").first<any>();
  if(old&&!await matchesResetKey(String(b.currentKey||''),JSON.parse(old.data)))return reply({error:'Enter the current team reset key to replace it.'},403);
  const data={...await makeResetKey(key),updatedBy:access.user!.email};
  const result=old?await db.prepare('UPDATE records SET data=?,version=version+1,updated=? WHERE id=? AND version=?').bind(JSON.stringify(data),now,old.id,old.version).run():await db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES('config:reset-key','config',?,1,?)").bind(JSON.stringify(data),now).run();
  return result.meta.changes?reply({ok:true,message:'Team reset key saved. Share it privately with the authorized reset operators.'}):reply({error:'Reset key changed. Refresh and try again.'},409);
 }
 if(b.action==='reset'){
  if(!access.canReset)return reply({error:'Only Ritvik, Ayush, and the workspace owner can reset work data.'},403);
  if(b.confirmation!=='RESET ALL DATA')return reply({error:'Type RESET ALL DATA to confirm.'},400);
  const suppliedKey=typeof b.teamKey==='string'?b.teamKey:'';
  if(env.ADMIN_LOGIN_PASSKEY){
   if(suppliedKey.length>128||!constantEqual(suppliedKey,env.ADMIN_LOGIN_PASSKEY))return reply({error:'The admin passkey is incorrect.'},403);
  }else{
   const key=await db.prepare("SELECT data FROM records WHERE id='config:reset-key' AND kind='config'").first<any>();
   if(!key)return reply({error:'Set a team reset key before resetting the workspace.'},400);
   if(!await matchesResetKey(suppliedKey,JSON.parse(key.data)))return reply({error:'The team reset key is incorrect.'},403);
  }
  const id='reset:'+crypto.randomUUID();
  const results=await db.batch([
   db.prepare("UPDATE records SET data=json_set(data,'$.resetId',?),version=version+1,updated=? WHERE kind='update' AND json_extract(data,'$.resetId') IS NULL").bind(id,now),
   db.prepare("INSERT INTO records(id,kind,data,version,updated) VALUES(?,'reset',?,1,?)").bind(id,JSON.stringify({actor:access.user!.email,created:now,restoredAt:null,scope:'reports-and-activity'}),now)
  ]);
  return reply({ok:true,message:`Daily reports and recent activity reset. ${results[0].meta.changes} submitted updates archived. Tasks, task history, files, attendance, calendars, and people were preserved.`});
 }
 if(b.action==='restore'){
  if(access.role!=='admin')return reply({error:'Only Ritvik can restore an archive.'},403);
  const reset=await db.prepare("SELECT * FROM records WHERE id=? AND kind='reset'").bind(String(b.id||'')).first<any>();
  if(!reset||JSON.parse(reset.data).restoredAt)return reply({error:'This archive is unavailable or already restored.'},409);
  await db.batch([
   db.prepare("UPDATE records SET data=json_remove(data,'$.resetId'),version=version+1,updated=? WHERE json_extract(data,'$.resetId')=?").bind(now,reset.id),
   db.prepare("UPDATE records SET data=json_set(data,'$.restoredAt',?,'$.restoredBy',?),version=version+1,updated=? WHERE id=?").bind(now,access.user!.email,now,reset.id)
  ]);
  return reply({ok:true,message:'Archived work restored. Any work created after the reset has also been kept.'});
 }
 return reply({error:'Unsupported management action.'},400);
 }catch(e){console.error(e);return reply({error:'Unable to update workspace settings. Please try again.'},500);}
}
