import {env} from 'cloudflare:workers';
export const WORK_TARGET_UPDATE='config:work-targets-2026-12-16';
let applied=false;
// One bounded data update; stored sessions, tasks, reports, and files are untouched.
export async function applyWorkTargetUpdate(){
 if(applied)return;
 const db=env.DB!;
 if(await db.prepare("SELECT id FROM records WHERE id=? AND kind='config'").bind(WORK_TARGET_UPDATE).first()){applied=true;return;}
 const now=new Date().toISOString(),emails=JSON.stringify(['ayush@example.com','faisal@example.com','faisal.alternate@example.com']);
 await db.batch([
  db.prepare("UPDATE records SET data=json_set(data,'$.dailyHours',8,'$.eveningHours',1),version=version+1,updated=? WHERE kind='member' AND (id IN ('ayush','faisal') OR lower(json_extract(data,'$.email')) IN (SELECT value FROM json_each(?))) AND (COALESCE(json_extract(data,'$.dailyHours'),8.5)!=8 OR COALESCE(json_extract(data,'$.eveningHours'),1)!=1) AND NOT EXISTS(SELECT 1 FROM records WHERE id=?)").bind(now,emails,WORK_TARGET_UPDATE),
  db.prepare("UPDATE accounts SET profile=json_set(profile,'$.dailyHours',8,'$.eveningHours',1) WHERE (member_id IN ('ayush','faisal') OR lower(email) IN (SELECT value FROM json_each(?))) AND NOT EXISTS(SELECT 1 FROM records WHERE id=?)").bind(emails,WORK_TARGET_UPDATE),
  db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'config',?,1,?)").bind(WORK_TARGET_UPDATE,JSON.stringify({appliedAt:now,scope:'Ayush and Faisal work targets',dailyHours:8,morningHours:7,eveningHours:1}),now)
 ]);
 applied=true;
}
