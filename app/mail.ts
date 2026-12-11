import {env} from 'cloudflare:workers';
import {ensureAccounts} from './account-auth';

export const mailConfigured=()=>Boolean(env.RESEND_API_KEY&&env.MAIL_FROM&&env.APP_URL);
export async function sendEmail(id:string,to:string,subject:string,text:string){
 if(!mailConfigured())throw Error('Email service is not configured.');
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,text}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error(`Email provider returned ${r.status}.`);
 const d:any=await r.json();if(!d.id)throw Error('Email provider did not confirm acceptance.');return d.id;
}
export const defaultNotifications={enabled:true,assignment:true,deadline:true,leadHours:24};
export async function notificationSettings(){const r=await env.DB!.prepare("SELECT data FROM records WHERE id='config:notifications'").first<any>();return {...defaultNotifications,...(r?JSON.parse(r.data):{})};}
export function deadlineAt(task:any){return task.due?Date.parse(task.due+'T'+(task.dueTime||'23:59')+':00+05:30'):NaN;}
export function assignmentStatement(taskId:string,version:number,data:any,old:any,members:any[],actor:string){
 if(!data.member||data.status==='Completed'||old?.member===data.member)return null;
 const member=members.find(m=>m.kind==='member'&&m.id===data.member);if(!member?.data.email)return null;
 const payload={type:'assignment',task:taskId,member:data.member,to:member.data.email,title:data.title,actor};
 return env.DB!.prepare("INSERT OR IGNORE INTO email_jobs(id,payload) SELECT ?,? WHERE changes()>0").bind(`assignment:${taskId}:${version}`,JSON.stringify(payload));
}
async function recordCheck(result:any){await env.DB!.prepare("INSERT INTO records(id,kind,data,version,updated) VALUES('config:reminder-health','config',?,1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=records.version+1,updated=excluded.updated").bind(JSON.stringify({...result,checkedAt:new Date().toISOString()}),new Date().toISOString()).run();return result;}
export async function processReminders(){
 await ensureAccounts();const now=Date.now(),settings=await notificationSettings();
 if(!settings.enabled||!mailConfigured())return recordCheck({sent:0,configured:mailConfigured(),enabled:settings.enabled});
 const rows=(await env.DB!.prepare("SELECT * FROM records WHERE kind IN ('task','member')").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 const tasks=rows.filter((r:any)=>r.kind==='task'&&!r.data.deletedTaskId&&!r.data.resetId),members=rows.filter((r:any)=>r.kind==='member');
 if(settings.deadline){for(const t of tasks){const due=deadlineAt(t.data);if(t.data.status==='Completed'||!t.data.member||!Number.isFinite(due)||now>due||now<due-settings.leadHours*3600000)continue;
  const member=members.find((m:any)=>m.id===t.data.member);if(!member?.data.email||member.data.revoked)continue;
  const id=`deadline:${t.id}:${t.data.member}:${due}:${settings.leadHours}`;
  await env.DB!.prepare('INSERT OR IGNORE INTO email_jobs(id,payload) VALUES(?,?)').bind(id,JSON.stringify({type:'deadline',task:t.id,member:t.data.member,to:member.data.email,title:t.data.title,due})).run();
 }}
 const jobs=(await env.DB!.prepare("SELECT * FROM email_jobs WHERE status IN ('pending','retry','sending') AND next_at<=? AND lease_until<? AND attempts<8 ORDER BY next_at,id LIMIT 15").bind(now,now).all()).results;
 let sent=0;for(const job of jobs as any[]){const p=JSON.parse(job.payload),task=tasks.find((t:any)=>t.id===p.task),member=members.find((m:any)=>m.id===p.member);
  if(!task||task.data.status==='Completed'||task.data.member!==p.member||!member||member.data.revoked||member.data.email!==p.to||(p.type==='deadline'&&(deadlineAt(task.data)!==p.due||!settings.deadline))||(p.type==='assignment'&&!settings.assignment)){
   await env.DB!.prepare("UPDATE email_jobs SET status='cancelled' WHERE id=? AND status!='sent'").bind(job.id).run();continue;
  }
  const claim=await env.DB!.prepare("UPDATE email_jobs SET status='sending',lease_until=?,attempts=attempts+1 WHERE id=? AND lease_until<? AND status IN ('pending','retry','sending')").bind(now+60000,job.id,now).run();if(!claim.meta.changes)continue;
  try{const subject=p.type==='assignment'?'You have been assigned a new task':'Task deadline reminder';const due=Number.isFinite(deadlineAt(task.data))?new Date(deadlineAt(task.data)).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':'Not scheduled';
   await sendEmail(job.id,p.to,`${subject}: ${task.data.title}`,`${member.data.name},\n\n${subject}: ${task.data.title}\nStatus: ${task.data.status}\nDeadline: ${due}\n\nOpen the task in your workspace: ${env.APP_URL}\n`);
   await env.DB!.prepare("UPDATE email_jobs SET status='sent',sent_at=?,lease_until=0,last_error=NULL WHERE id=?").bind(new Date().toISOString(),job.id).run();sent++;
  }catch(e){await env.DB!.prepare("UPDATE email_jobs SET status=CASE WHEN attempts>=8 THEN 'failed' ELSE 'retry' END,next_at=?,lease_until=0,last_error=? WHERE id=?").bind(now+Math.min(3600000,60000*2**job.attempts),String((e as Error).message).slice(0,200),job.id).run();}
 }
 return recordCheck({sent,configured:true,enabled:true});
}
