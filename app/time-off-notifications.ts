import {env} from 'cloudflare:workers';
import {matchesMember} from './team-identity';
const fields=['member','start','end','type'] as const;
export const sameTimeOff=(a:any,b:any)=>!!a&&!!b&&fields.every(key=>a[key]===b[key]);
const schedule=(data:any)=>Object.fromEntries(fields.map(key=>[key,data[key]]));

export function timeOffStatements(id:string,data:any,old:any,members:any[],actor:string,cancelled=false){
 if(!cancelled&&sameTimeOff(data,old))return [];
 const subject=members.find(m=>m.kind==='member'&&m.id===data.member);
 if(!subject||subject.data.revoked)return [];
 const change=cancelled?'cancelled':old?'updated':'scheduled',notice=crypto.randomUUID(),emails=new Set<string>();
 const recipients=members.filter(m=>{
  const email=String(m.data.email||'').trim().toLowerCase();
  if(m.kind!=='member'||m.data.revoked||!email||m.id===data.member||matchesMember(subject,{email})||emails.has(email))return false;
  emails.add(email);return true;
 });
 const jobs=recipients.map(recipient=>{
  const jobId=`time-off:${notice}:${recipient.id}`;
  const payload={type:'time-off',change,leave:id,subjectMember:data.member,member:recipient.id,to:recipient.data.email.trim().toLowerCase(),leaveType:data.type,start:data.start,end:data.end,
   // member always identifies the recipient; subjectMember identifies the person off.
   title:`${data.type} ${change} · ${subject.data.name}`,actor,previous:old?schedule(old):null};
  return {id:jobId,payload};
 });
 if(!jobs.length)return [];
 // A single INSERT covers all recipients and checks the preceding CAS write.
 // Live profile checks also exclude a teammate removed during this request.
 return [env.DB!.prepare(`INSERT OR IGNORE INTO email_jobs(id,payload)
 SELECT json_extract(j.value,'$.id'),json_extract(j.value,'$.payload') FROM json_each(?) j
 WHERE changes()>0 AND EXISTS(SELECT 1 FROM records r WHERE r.kind='member' AND r.id=json_extract(j.value,'$.payload.member') AND COALESCE(json_extract(r.data,'$.revoked'),0)=0 AND lower(json_extract(r.data,'$.email'))=json_extract(j.value,'$.payload.to'))
 AND EXISTS(SELECT 1 FROM records r WHERE r.kind='member' AND r.id=json_extract(j.value,'$.payload.subjectMember'))`).bind(JSON.stringify(jobs))];
}

const dateLabel=(day:string)=>new Date(day+'T12:00:00+05:30').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
export function timeOffMessage(payload:any,rows:any[],today:string,appUrl:string){
 const subject=rows.find(r=>r.kind==='member'&&r.id===payload.subjectMember),recipient=rows.find(r=>r.kind==='member'&&r.id===payload.member);
 const leave=rows.find(r=>r.kind==='leave'&&r.id===payload.leave);
 if(!subject||subject.data.revoked||!recipient||recipient.data.revoked||payload.end<today)return null;
 if(payload.change==='cancelled'?!!leave:!leave||!sameTimeOff({...payload,member:payload.subjectMember,type:payload.leaveType},leave.data))return null;
 const type=payload.leaveType;
 const label=type==='Week off'?'Week off':'Leave';
 const dates=`${dateLabel(payload.start)} through ${dateLabel(payload.end)} (inclusive)`;
 let text=`${recipient.data.name},\n\n${subject.data.name}'s ${label.toLowerCase()} has been ${payload.change}.\nDates: ${dates}\n`;
 if(payload.change==='updated'&&payload.previous){const previous=payload.previous,previousMember=rows.find(r=>r.kind==='member'&&r.id===previous.member);text+=`Previous schedule: ${previousMember?.data.name||subject.data.name} · ${previous.type} · ${dateLabel(previous.start)} through ${dateLabel(previous.end)}.\n`;}
 text+=`\nView the team calendar: ${appUrl}\n`;
 return {subject:`${label} ${payload.change}: ${subject.data.name}`,text};
}
