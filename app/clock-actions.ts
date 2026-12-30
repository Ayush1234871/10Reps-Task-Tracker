import {canStartMorningBreak,isBreakSession,isInactiveSession,workdayAt} from './work-time';
type RecordRow={id:string;kind:string;data:any;version:number;updated:string};
const json=(value:any,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store, max-age=0','Pragma':'no-cache'}});

// All transitions use server timestamps. The batch commits both sides together.
export async function clockAction(db:any,records:RecordRow[],memberId:string,body:any,now:string){
 const active=records.find(r=>r.kind==='session'&&r.data.member===memberId&&!r.data.end);
 const today=workdayAt(Date.parse(now));
 if(body.transition){
  if(!['break','resume','resume-inactive'].includes(body.transition))return json({error:'Choose a valid clock action.'},400);
  if(!active||active.id!==body.sessionId||active.version!==body.version)return json({error:'Your session changed. Refresh and try again.'},409);
  const startingBreak=body.transition==='break';
  if(startingBreak?!canStartMorningBreak(records.filter(r=>r.kind==='session'),memberId,Date.parse(now)):body.transition==='resume-inactive'?!isInactiveSession(active):!isBreakSession(active))return json({error:'Your current session does not support this action.'},409);
  if(records.some(r=>r.kind==='leave'&&r.data.member===memberId&&r.data.start<=today&&r.data.end>=today))return json({error:'You have time off today. Edit the calendar before clocking in.'},409);
  const id=crypto.randomUUID(),closed={...active,data:{...active.data,end:now,nextSession:id},version:active.version+1,updated:now};
  const session={id,kind:'session',data:{member:memberId,start:now,end:null,date:today,period:startingBreak?'Break':body.transition==='resume-inactive'&&body.period==='Evening'?'Evening':'Morning'},version:1,updated:now};
  const result=await db.batch([
   db.prepare("UPDATE records SET data=?,version=version+1,updated=? WHERE id=? AND version=? AND kind='session' AND json_extract(data,'$.end') IS NULL").bind(JSON.stringify(closed.data),now,active.id,active.version),
   db.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'session',?,1,? WHERE EXISTS(SELECT 1 FROM records WHERE id=? AND json_extract(data,'$.nextSession')=?) AND NOT EXISTS(SELECT 1 FROM records WHERE kind='session' AND json_extract(data,'$.member')=? AND json_extract(data,'$.end') IS NULL)").bind(id,JSON.stringify(session.data),now,active.id,id,memberId)
  ]);
  return result[0].meta.changes&&result[1].meta.changes?json({ok:true,session,sessions:[closed,session],serverNow:now,message:startingBreak?'Break started. Morning work is paused.':'Break ended. Morning work resumed.'}):json({error:'Your session changed. Refresh and try again.'},409);
 }
 if(body.stop){
  if(!active)return json({error:'No active session.'},409);
  const session={...active,data:{...active.data,end:now},version:active.version+1,updated:now};
  const result=await db.prepare('UPDATE records SET data=?,version=version+1,updated=? WHERE id=? AND version=?').bind(JSON.stringify(session.data),now,active.id,active.version).run();
  return result.meta.changes?json({ok:true,session,serverNow:now,message:isBreakSession(active)?'Break ended. Choose a work session when you are ready.':'Clocked out. Today’s total is saved.'}):json({error:'Session changed. Refresh and try again.'},409);
 }
 if(active)return json({error:'End your active session first.'},409);
 if(records.some(r=>r.kind==='leave'&&r.data.member===memberId&&r.data.start<=today&&r.data.end>=today))return json({error:'You have time off today. Edit the calendar before clocking in.'},409);
 const period=body.period==='Break'?'Break':body.period==='Evening'?'Evening':'Morning';
 if(period==='Break'&&!canStartMorningBreak(records.filter(r=>r.kind==='session'),memberId,Date.parse(now)))return json({error:'Start a morning session before taking a break. Breaks are not available in the evening.'},409);
 const id=crypto.randomUUID(),session={id,kind:'session',data:{member:memberId,start:now,end:null,date:today,period},version:1,updated:now};
 const result=await db.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'session',?,1,? WHERE NOT EXISTS(SELECT 1 FROM records WHERE kind='session' AND json_extract(data,'$.member')=? AND json_extract(data,'$.end') IS NULL)").bind(id,JSON.stringify(session.data),now,memberId).run();
 return result.meta.changes?json({ok:true,session,serverNow:now,message:period==='Break'?'Break started. Break time is separate from work hours.':'Clocked in. Your timer is running.'}):json({error:'End your active session first.'},409);
}
