export type WorkSession={data:{start:string;end?:string|null;period?:string;member?:string}};
export function workdayAt(now=Date.now()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
}
export function dayBounds(day:string){const start=Date.parse(day+'T00:00:00+05:30');return {start,end:start+86400000};}
export function sessionMidnight(session:WorkSession){
 const start=Date.parse(session.data.start);
 return Number.isFinite(start)?dayBounds(workdayAt(start)).end:NaN;
}
export function isSessionActive(session:WorkSession,now=Date.now()){
 const start=Date.parse(session.data.start);
 return !session.data.end&&Number.isFinite(start)&&start<=now&&now<sessionMidnight(session);
}
export function sessionEndAt(session:WorkSession,now=Date.now()){
 // Saved clock-outs retain their history. Open sessions stop at their first IST midnight.
 return session.data.end?Date.parse(session.data.end):Math.min(now,sessionMidnight(session));
}
export function sessionOverlapsDay(session:WorkSession,day:string,now=Date.now()){
 const bounds=dayBounds(day),start=Date.parse(session.data.start),end=sessionEndAt(session,now);
 return start<bounds.end&&(end>bounds.start||(end===bounds.start&&isSessionActive(session,now)));
}
export function dailyMilliseconds(sessions:WorkSession[],day:string,now=Date.now()){
 const bounds=dayBounds(day);
 return sessions.reduce((total,s)=>{const start=Date.parse(s.data.start),end=sessionEndAt(s,now);return total+(Number.isFinite(start)&&Number.isFinite(end)?Math.max(0,Math.min(end,bounds.end)-Math.max(start,bounds.start)):0);},0);
}
export function formatDuration(milliseconds:number){
 const seconds=Math.max(0,Math.floor(milliseconds/1000));
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export function summarizeMemberToday(sessions:WorkSession[],member:string|undefined,now=Date.now()){
 const day=workdayAt(now),own=member?sessions.filter(s=>s.data.member===member):[];
 return {day,active:own.find(s=>isSessionActive(s,now)),milliseconds:dailyMilliseconds(own,day,now),eveningMilliseconds:dailyMilliseconds(own.filter(s=>s.data.period==='Evening'),day,now)};
}
