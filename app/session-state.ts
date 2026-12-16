export type SessionRow={id:string;kind:string;data:any;version:number;updated:string};
// A confirmed save updates the current screen without waiting for another read.
export function mergeSessionUpdate(rows:SessionRow[],session:SessionRow){
 const existing=rows.find(r=>r.id===session.id);
 if(existing&&existing.version>session.version)return rows;
 return [session,...rows.filter(r=>r.id!==session.id)];
}
export function mergeSessionUpdates(rows:SessionRow[],sessions:SessionRow[]){
 return sessions.reduce(mergeSessionUpdate,rows);
}
