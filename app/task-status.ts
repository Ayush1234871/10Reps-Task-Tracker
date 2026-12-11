export const TASK_STATUSES=['Open','In progress','In review','Completed','Blocked','Closed'];
export const isFinished=(status:string)=>status==='Completed'||status==='Closed';
export function inTaskScope(task:{data:any},scope:string,member?:string){
 const d=task.data;
 if(scope==='closed')return d.status==='Closed';
 if(scope==='completed')return d.status==='Completed';
 if(isFinished(d.status))return false;
 return scope==='mine'?d.member===member:scope==='unassigned'?!d.member:true;
}
