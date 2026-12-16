import {applyWorkTargetUpdate} from '../../work-target-update';
import {emailFingerprint} from '../../member-access';
import {closeExpiredSessions} from '../../session-maintenance';
import {isFinished,TASK_STATUSES} from '../../task-status';
import {ensureAccounts} from '../../account-auth';
import {timeOffStatements} from '../../time-off-notifications';
import {assignmentStatement,processReminders} from '../../mail';
import { env } from 'cloudflare:workers';
import {matchesMember} from '../../team-identity';
import {workspaceAccess,denied,sameOrigin} from '../../access';
const json=(v:any,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store, max-age=0','Pragma':'no-cache'}});
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const date=(s:any)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s));
const clean=(s:any,n=4000)=>String(s??'').trim().slice(0,n);
export async function GET(req?:Request){try{await ensureAccounts();const access=await workspaceAccess();if(!access.allowed)return denied(access);await applyWorkTargetUpdate();await closeExpiredSessions();const state=await env.DB!.prepare('SELECT COUNT(*) AS count,COALESCE(SUM(version),0) AS versions,MAX(updated) AS latest FROM records').first<any>();const revision=[access.user!.userId,access.role,state.count,state.versions,state.latest].join(':');if(req&&new URL(req.url).searchParams.get('revision')===revision)return json({unchanged:true,revision,user:access.user,role:access.role,canReset:access.canReset,canManageReminders:access.canManageReminders,serverNow:new Date().toISOString()});const rows=await env.DB!.prepare("SELECT * FROM records WHERE kind!='task-snapshot' AND json_extract(data,'$.resetId') IS NULL ORDER BY updated DESC").all();const rawRecords=rows.results.map((r:any)=>({...r,data:JSON.parse(r.data)})).filter((r:any)=>r.kind!=='config'&&r.kind!=='task-snapshot'&&r.id!=='local-preview-admin').map((r:any)=>r.kind==='member'&&r.id==='hritvik'?{...r,data:{...r.data,name:'Ritvik',role:'Mentor & CEO · Admin'}}:r);const reportResetAt=rawRecords.filter((r:any)=>r.kind==='reset'&&!r.data.restoredAt).map((r:any)=>r.data.created).sort().at(-1)||null;const records=rawRecords.filter((r:any)=>!r.data.deletedTaskId&&(access.role==='admin'||r.kind!=='reset'));const resetKeyConfigured=Boolean(await env.DB!.prepare("SELECT id FROM records WHERE id='config:reset-key' AND kind='config'").first());return json({user:access.user,role:access.role,canReset:access.canReset,canManageReminders:access.canManageReminders,resetKeyConfigured,reportResetAt,revision,records,today:day(),serverNow:new Date().toISOString()});}catch{console.error('Workspace refresh failed during data access.');return json({error:'The workspace is reconnecting. Please try again shortly.'},503);}}
export async function POST(req:Request){
 const access=await workspaceAccess();if(!access.allowed)return denied(access);if(!sameOrigin(req))return json({error:'Invalid origin.'},403);const user=access.user!;
 try{
 const b=await req.json() as any,now=new Date().toISOString(),db=env.DB!;
 await applyWorkTargetUpdate();await closeExpiredSessions();
 const all=(await db.prepare("SELECT * FROM records WHERE kind!='task-snapshot' AND json_extract(data,'$.resetId') IS NULL").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)})) as any[];
 const me=all.find(r=>r.kind==='member'&&matchesMember(r,user));
 if(b.action==='setup'){await db.batch([['ayush','Ayush','ayush@example.com','Team Lead · Product & operations'],['faisal','Faisal','faisal@example.com','Product innovation & venture building'],['gaurav','Gaurav','gaurav@example.com','Product innovation & venture building'],['hritvik','Ritvik','ritvik@example.com','Mentor & CEO · Admin']].map(([id,name,email,role])=>db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) SELECT ?,'member',?,1,? WHERE NOT EXISTS(SELECT 1 FROM retired_members WHERE member_id=?)").bind(id,JSON.stringify({name,email,role,...(['ayush','faisal'].includes(id)?{dailyHours:8,eveningHours:1}:{})}),now,id)));return json({ok:true});}
 if(b.action==='join'){
  if(me)return json({error:'You already have a profile.'},409);if(!clean(b.name,80))return json({error:'Enter your name.'},400);
  await db.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'member',?,1,? WHERE NOT EXISTS(SELECT 1 FROM removed_emails WHERE email_hash=?)").bind('member:'+user.userId,JSON.stringify({name:clean(b.name,80),userId:user.userId,email:user.email}),now,await emailFingerprint(user.email)).run();return json({ok:true});
 }
 if(b.action==='clock'){
  if(!me)return json({error:'Create your team profile first.'},400);
  const active=all.find(r=>r.kind==='session'&&r.data.member===me.id&&!r.data.end);
  if(b.stop){if(!active)return json({error:'No active session.'},409);const r=await db.prepare('UPDATE records SET data=?,version=version+1,updated=? WHERE id=? AND version=?').bind(JSON.stringify({...active.data,end:now}),now,active.id,active.version).run();return r.meta.changes?json({ok:true,session:{...active,data:{...active.data,end:now},version:active.version+1,updated:now},serverNow:new Date().toISOString(),message:'Clocked out. Today’s total is saved.'}):json({error:'Session changed. Refresh and try again.'},409);}
  const today=day();if(all.some(r=>r.kind==='leave'&&r.data.member===me.id&&r.data.start<=today&&r.data.end>=today))return json({error:'You have time off today. Edit the calendar before clocking in.'},409);
  const sessionId=crypto.randomUUID(),data={member:me.id,start:now,end:null,date:today,period:b.period==='Evening'?'Evening':'Morning'};
  const r=await db.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?, 'session', ?, 1, ? WHERE NOT EXISTS(SELECT 1 FROM records WHERE kind='session' AND json_extract(data,'$.member')=? AND json_extract(data,'$.end') IS NULL)").bind(sessionId,JSON.stringify(data),now,me.id).run();return r.meta.changes?json({ok:true,session:{id:sessionId,kind:'session',data,version:1,updated:now},serverNow:new Date().toISOString(),message:'Clocked in. Your timer is running.'}):json({error:'End your active session first.'},409);
 }
 if(b.action==='delete-task'){
  const task=all.find(r=>r.id===b.id&&r.kind==='task'&&!r.data.deletedTaskId);if(!task)return json({error:'Task not found.'},404);
  const token=crypto.randomUUID();
  const result=await db.batch([
   db.prepare("UPDATE records SET data=json_set(data,'$.deletedTaskId',id,'$.deletionToken',?,'$.deletedAt',?),version=version+1,updated=? WHERE id=? AND version=? AND kind='task' AND json_extract(data,'$.deletedTaskId') IS NULL").bind(token,now,now,task.id,b.version),
   db.prepare("UPDATE records SET data=json_set(data,'$.deletedTaskId',?,'$.deletionToken',?,'$.deletedAt',?),version=version+1,updated=? WHERE json_extract(data,'$.task')=? AND EXISTS(SELECT 1 FROM records WHERE id=? AND json_extract(data,'$.deletionToken')=?)").bind(task.id,token,now,now,task.id,task.id,token)
  ]);
  return result[0].meta.changes?json({ok:true,id:task.id,token,message:'Task deleted. You can undo this deletion.'}):json({error:'Someone updated this task. Refresh before deleting it.'},409);
 }
 if(b.action==='restore-task'){
  const token=String(b.token||''),id=String(b.id||'');if(!token)return json({error:'Missing undo token.'},400);
  const result=await db.prepare("UPDATE records SET data=json_remove(data,'$.deletedTaskId','$.deletionToken','$.deletedAt'),version=version+1,updated=? WHERE json_extract(data,'$.deletedTaskId')=? AND json_extract(data,'$.deletionToken')=?").bind(now,id,token).run();
  return result.meta.changes?json({ok:true,message:'Task and attached items restored.'}):json({error:'This deletion was already undone or the undo token is invalid.'},409);
 }
 const kind=b.kind,id=b.id||crypto.randomUUID();if(!['task','update','leave','member'].includes(kind))return json({error:'Unsupported record.'},400);
 const old=all.find(r=>r.id===id&&!r.data.deletedTaskId);if(all.some(r=>r.id===id&&r.data.deletedTaskId))return json({error:'This task is deleted. Undo deletion before editing.'},409);if(old&&old.kind!==kind)return json({error:'Invalid record type.'},400);
 if(kind==='member'&&!old)return json({error:'Use profile setup.'},400);
 if(b.action==='delete'){if(kind!=='leave')return json({error:'Cannot delete this record.'},400);if(!old)return json({error:'Time off not found.'},404);const notices=timeOffStatements(id,old.data,old.data,all,user.email,true);const r=(await db.batch([db.prepare('DELETE FROM records WHERE id=? AND version=?').bind(id,b.version),...notices]))[0];if(r.meta.changes&&notices.length)try{await processReminders();}catch{}return r.meta.changes?json({ok:true,message:'Time off removed.'}):json({error:'Record changed. Refresh and try again.'},409);}
 const d=b.data||{};let data:any;
 if(kind==='member'){if(access.role!=='admin'&&old.id!==me?.id)return json({error:'Edit your own profile only.'},403);if(!clean(d.name,80))return json({error:'Name is required.'},400);data={...old.data,name:clean(d.name,80),role:clean(d.role||old.data.role,120),dailyHours:Math.max(1,Math.min(16,Number(d.dailyHours)||old.data.dailyHours||8.5)),morningStart:/^\d{2}:\d{2}$/.test(d.morningStart)?d.morningStart:old.data.morningStart,morningEnd:/^\d{2}:\d{2}$/.test(d.morningEnd)?d.morningEnd:old.data.morningEnd};}
 else{if(!(kind==='task'&&!d.member)&&!all.some(r=>r.kind==='member'&&r.id===d.member))return json({error:'Choose a team member.'},400);
 if(kind==='task'){if(!clean(d.title,160)||(d.due&&!date(d.due))||!TASK_STATUSES.includes(d.status))return json({error:'Title, due date and valid status are required.'},400);if(d.status==='Closed'&&(!old||!isFinished(old.data.status)))return json({error:'Complete this task before closing it.'},400);data={...(old?.data||{}),dueTime:/^([01]\d|2[0-3]):[0-5]\d$/.test(d.dueTime)?d.dueTime:'23:59',title:clean(d.title,160),member:d.member||null,due:date(d.due)?d.due:null,planned:date(d.planned)?d.planned:null,status:d.status,priority:['High','Medium','Low'].includes(d.priority)?d.priority:'Medium',description:clean(d.description,60000),created:old?.data.created||now,completed:isFinished(d.status)?(old&&isFinished(old.data.status)?(old.data.completed||null):now):null,closedAt:d.status==='Closed'?(old?.data.closedAt||now):null,closedBy:d.status==='Closed'?(old?.data.closedBy||user.email):null};}
 else if(kind==='update'){if(!date(d.date)||!clean(d.summary))return json({error:'Date and summary are required.'},400);data={member:d.member,date:d.date,summary:clean(d.summary),blockers:clean(d.blockers),next:clean(d.next)};}
 else{if(!date(d.start)||!date(d.end)||d.end<d.start||!['Leave','Week off'].includes(d.type))return json({error:'Choose valid dates and time-off type.'},400);data={member:d.member,start:d.start,end:d.end,type:d.type,note:clean(d.note)};}}
 data.actorMember=me?.id||null;
 const write=old?db.prepare('UPDATE records SET data=?,version=version+1,updated=? WHERE id=? AND version=?').bind(JSON.stringify(data),now,id,b.version):db.prepare('INSERT INTO records(id,kind,data,version,updated) VALUES(?,?,?,1,?)').bind(id,kind,JSON.stringify(data),now);
 const history=db.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'event',?,1,? WHERE changes()>0").bind(crypto.randomUUID(),JSON.stringify({task:id,actor:user.email,actorMember:me?.id||null,title:data.title,status:data.status,previousStatus:old?.data.status||null,member:data.member}),now);
 const assignment=kind==='task'?assignmentStatement(id,(old?.version||0)+1,data,old?.data,all,user.email):null;
 const timeOff=kind==='leave'?timeOffStatements(id,data,old?.data,all,user.email):[];
 const r=kind==='task'?(await db.batch([write,history,...(assignment?[assignment]:[])]))[0]:kind==='leave'?(await db.batch([write,...timeOff]))[0]:await write.run();if(!r.meta.changes)return json({error:'Someone updated this record. Refresh and try again.'},409);if(assignment||timeOff.length)try{await processReminders();}catch{}return json({ok:true,id,...(kind==='task'&&data.status==='Closed'?{message:'Task closed. View it in Closed.'}:kind==='task'&&old?.data.status==='Closed'?{message:'Task reopened.'}:{})});
 }catch(e){console.error(e);return json({error:'Unable to save. Please try again.'},500);}
}
