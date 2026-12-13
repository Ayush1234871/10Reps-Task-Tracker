import {isFinished} from '../../task-status';
import {env} from 'cloudflare:workers';
import {workspaceAccess,denied,sameOrigin} from '../../access';
import {ensureAccounts} from '../../account-auth';
import {notificationSettings,mailConfigured,processReminders} from '../../mail';
const reply=(v:any,s=200)=>Response.json(v,{status:s,headers:{'Cache-Control':'no-store'}});
export async function GET(){try{
 const a=await workspaceAccess();if(!a.allowed)return denied(a);if(!a.canManageReminders)return reply({error:'Only admins and the team lead can access reminders.'},403);await ensureAccounts();
 const jobs=(await env.DB!.prepare('SELECT id,status,attempts,sent_at,last_error,payload FROM email_jobs ORDER BY rowid DESC LIMIT 30').all()).results.map((r:any)=>{const p=JSON.parse(r.payload);return {id:r.id,status:r.status,attempts:r.attempts,sentAt:r.sent_at,error:r.last_error,title:p.title,to:p.to,type:p.type};});
 const health=await env.DB!.prepare("SELECT data FROM records WHERE id='config:reminder-health'").first<any>();
 return reply({settings:await notificationSettings(),configured:mailConfigured(),jobs,health:health?JSON.parse(health.data):null});
 }catch{return reply({error:'The workspace is reconnecting. Please try again shortly.'},503);}
}
export async function POST(req:Request){
 const a=await workspaceAccess();if(!a.allowed)return denied(a);if(!sameOrigin(req))return reply({error:'Invalid origin.'},403);
 const b:any=await req.json();
 if(!a.canManageReminders)return reply({error:'Only admins and the team lead can manage reminders.'},403);
 await ensureAccounts();
 if(b.action==='settings'){
  const leadHours=Number(b.leadHours);if(!Number.isInteger(leadHours)||leadHours<1||leadHours>168)return reply({error:'Choose 1–168 hours before the deadline.'},400);
  const settings={enabled:!!b.enabled,assignment:!!b.assignment,deadline:!!b.deadline,timeOff:b.timeOff!==false,leadHours};
  await env.DB!.prepare("INSERT INTO records(id,kind,data,version,updated) VALUES('config:notifications','config',?,1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=records.version+1,updated=excluded.updated").bind(JSON.stringify(settings),new Date().toISOString()).run();return reply({ok:true,message:'Email preferences saved.'});
 }
 if(b.action==='manual'){
  const t=await env.DB!.prepare("SELECT * FROM records WHERE id=? AND kind='task'").bind(String(b.task||'')).first<any>();if(!t)return reply({error:'Task not found.'},404);const d=JSON.parse(t.data);
  if(isFinished(d.status)||d.deletedTaskId||!d.member)return reply({error:'Choose an assigned, incomplete task.'},400);
  const m=await env.DB!.prepare("SELECT data FROM records WHERE id=? AND kind='member'").bind(d.member).first<any>();if(!m)return reply({error:'Assignee unavailable.'},400);
  const member=JSON.parse(m.data);const id=`manual:${t.id}:${d.member}:${Math.floor(Date.now()/3600000)}`;
  await env.DB!.prepare('INSERT OR IGNORE INTO email_jobs(id,payload) VALUES(?,?)').bind(id,JSON.stringify({type:'manual',task:t.id,member:d.member,to:member.email,title:d.title})).run();
  const result=await processReminders();return reply({ok:true,...result,message:!result.configured?'Reminder queued. Connect the Gmail sender before email can be sent.':!result.enabled?'Reminder queued. Enable email notifications to send it.':'Reminder processed. Check the email delivery log for its status.'});
 }
 if(b.action==='process')return reply({ok:true,...await processReminders()});
 return reply({error:'Unsupported action.'},400);
}
