import {env} from 'cloudflare:workers';
import snapshot from '../data/current-task-sheet.json';
import baseline from '../data/imported-tasks.json';
export const SYNC_ID='import:sample-task-sheet-v2';
// An explicitly reviewed snapshot, applied once. No live Google connection is implied.
export async function syncTaskSheet(dryRun=false){
 const db=env.DB!,prior=await db.prepare("SELECT data FROM records WHERE id=? AND kind='import'").bind(SYNC_ID).first<any>();
 if(prior)return {...JSON.parse(prior.data),alreadyImported:true};
 const rows=(await db.prepare("SELECT * FROM records WHERE kind IN ('task','member','file')").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 const now=new Date().toISOString(),changes:any[]=[],skipped:string[]=[];
 for(const task of snapshot.tasks){
  const old=rows.find((r:any)=>r.kind==='task'&&r.id===task.id),base=baseline.tasks.find(t=>t.id===task.id);
  if(old?.data.deletedTaskId){skipped.push(task.id);continue;}
  const requested=task.member||rows.find((r:any)=>r.kind==='member'&&r.data.name?.trim().toLowerCase()===task.sourceOwner?.trim().toLowerCase())?.id||null;
  const member=rows.some((r:any)=>r.kind==='member'&&r.id===requested)?requested:null;
  const data={...(old?.data||{}),...task,member,sourceKey:task.id,sourceRevision:snapshot.revision,sourceSyncedAt:now,
   // Keep deliberate edits to the title/brief, but retain the latest source alongside them.
   title:old&&base&&old.data.title!==base.title?old.data.title:task.title,
   description:old&&base&&old.data.description!==base.description?old.data.description:task.description,
   sourceDescription:task.description,
   status:task.status==='Closed'?'Closed':old&&old.data.status!=='Closed'?old.data.status:'Open',
   due:old?.data.due||null,planned:old?.data.planned||null,created:old?.data.created||now,completed:old?.data.completed||null,
   closedAt:task.status==='Closed'?(old?.data.closedAt||now):null,closedBy:task.status==='Closed'?'Task sheet':null};
  changes.push({task,old,data});
 }
 const summary={source:snapshot.sourceDocument,revision:snapshot.revision,total:snapshot.tasks.length,open:snapshot.tasks.filter(t=>t.status==='Open').length,closed:snapshot.tasks.filter(t=>t.status==='Closed').length,created:changes.filter(c=>!c.old).length,updated:changes.filter(c=>c.old).length,skipped,importedAt:now};
 if(dryRun)return {...summary,dryRun:true};
 for(const {task,old,data} of changes){
  const write=old?db.prepare("UPDATE records SET data=?,version=version+1,updated=? WHERE id=? AND version=?").bind(JSON.stringify(data),now,task.id,old.version):db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'task',?,1,?)").bind(task.id,JSON.stringify(data),now);
  const backup=old?[db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) SELECT ?,'task-snapshot',?,1,? WHERE EXISTS(SELECT 1 FROM records WHERE id=? AND version=?)").bind(SYNC_ID+':backup:'+task.id,JSON.stringify({task:task.id,previousData:old.data,previousVersion:old.version,previousUpdated:old.updated}),now,task.id,old.version)]:[];
  const history=db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) SELECT ?,'event',?,1,? WHERE changes()>0").bind(SYNC_ID+':event:'+task.id,JSON.stringify({task:task.id,title:data.title,member:data.member,status:data.status,previousStatus:old?.data.status||null,actor:'Task sheet sync',sourceSync:true}),now);
  const results=await db.batch([...backup,write,history]);
  if(!results[backup.length].meta.changes)throw Error('Task changed during sync; retry safely.');
  const urls=[...new Set<string>(task.outcomeUrls as string[])];
  for(const url of urls){
   if(rows.some((r:any)=>r.kind==='file'&&r.data.task===task.id&&r.data.url===url))continue;
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url))),n=>n.toString(16).padStart(2,'0')).join('');
   await db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'file',?,1,?)").bind(task.id+':source-link:'+digest,JSON.stringify({task:task.id,name:new URL(url).hostname,url,size:0,actor:'Task sheet sync'}),now).run();
  }
 }
 await db.prepare("INSERT OR IGNORE INTO records(id,kind,data,version,updated) VALUES(?,'import',?,1,?)").bind(SYNC_ID,JSON.stringify(summary),now).run();
 return summary;
}
