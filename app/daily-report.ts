type RecordRow={id:string;kind:string;data:any;version:number;updated:string};
function localDay(value:string){const stamp=Date.parse(value);return Number.isFinite(stamp)?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(stamp)):null;}
// Completion entries belong to the day the work was completed, never the backlog.
export function completedTasksForReport(tasks:RecordRow[],events:RecordRow[],day:string,member:string,resetAt:string|null=null):RecordRow[]{
 return tasks.flatMap(task=>{
  const completion=events.filter(e=>e.data.task===task.id&&e.data.status==='Completed'&&e.data.previousStatus!=='Completed'&&(!resetAt||e.updated>resetAt)&&localDay(e.updated)===day).sort((a,b)=>b.updated.localeCompare(a.updated))[0];
  if(completion)return completion.data.member===member?[{...task,data:{...task.data,title:completion.data.title||task.data.title,member,status:'Completed',completed:completion.updated}}]:[];
  if(events.some(e=>e.data.task===task.id&&e.data.status==='Completed'))return [];
  return task.data.member===member&&['Completed','Closed'].includes(task.data.status)&&task.data.completed&&(!resetAt||task.data.completed>resetAt)&&localDay(task.data.completed)===day?[task]:[];
 });
}
