import {env} from 'cloudflare:workers';
import imported from '../data/imported-tasks.json';
export const IMPORT_ID='import:sample-task-sheet-v1';
export async function importTaskSheet(){
 const db=env.DB!,prior=await db.prepare("SELECT data FROM records WHERE id=? AND kind='import'").bind(IMPORT_ID).first<any>();
 if(prior)return {...JSON.parse(prior.data),alreadyImported:true};
 const now=new Date().toISOString(),statements=[];
 const retired=new Set((await db.prepare('SELECT member_id FROM retired_members').all()).results.map((r:any)=>r.member_id));
 for(const [id,name,email,role] of [['ayush','Ayush','ayush@example.com','Team Lead · Product & operations'],['faisal','Faisal','faisal@example.com','Product innovation & venture building'],['gaurav','Gaurav','gaurav@example.com','Product innovation & venture building'],['hritvik','Ritvik','ritvik@example.com','Mentor & CEO · Admin']])statements.push(db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) SELECT ?,'member',?,1,? WHERE NOT EXISTS(SELECT 1 FROM retired_members WHERE member_id=?)").bind(id,JSON.stringify({name,email,role,...(['ayush','faisal'].includes(id)?{dailyHours:8,eveningHours:1}:{})}),now,id));
 for(const task of imported.tasks){
  const data={...task,sourceKey:task.id,member:task.member&&!retired.has(task.member)?task.member:null,due:null,planned:null,created:now,completed:null,importedAt:now};
  statements.push(db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'task',?,1,?)").bind(task.id,JSON.stringify(data),now));
  for(const [index,url] of task.outcomeUrls.entries())statements.push(db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'file',?,1,?)").bind(task.id+':outcome:'+index,JSON.stringify({task:task.id,name:'Imported outcome · '+new URL(url).hostname,url,size:0,actor:'Imported from Task Sheet'}),now));
 }
 // Bound each batch and use stable IDs, so an interrupted import can be retried safely.
 for(let i=0;i<statements.length;i+=20)await db.batch(statements.slice(i,i+20));
 const summary={source:imported.sourceDocument,total:imported.tasks.length,open:imported.tasks.filter(t=>t.status==='Open').length,closed:imported.tasks.filter(t=>t.status==='Completed').length,unassigned:imported.tasks.filter(t=>!t.member&&t.status==='Open').length,importedAt:now};
 await db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'import',?,1,?)").bind(IMPORT_ID,JSON.stringify(summary),now).run();
 return summary;
}
