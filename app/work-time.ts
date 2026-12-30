export type WorkSession={data:{start:string;end?:string|null;period?:string;member?:string;autoClockOut?:boolean;resumePeriod?:string;inactiveIntervals?:{start:string;end:string}[]}};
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
export function elapsedMilliseconds(sessions:WorkSession[],day:string,now=Date.now()){
 const bounds=dayBounds(day);
 return sessions.reduce((total,s)=>{const start=Date.parse(s.data.start),end=sessionEndAt(s,now);return total+(Number.isFinite(start)&&Number.isFinite(end)?Math.max(0,Math.min(end,bounds.end)-Math.max(start,bounds.start)):0);},0);
}
export function isBreakSession(session?:WorkSession){return session?.data.period==='Break';}
export function isInactiveSession(session?:WorkSession){return session?.data.period==='Inactive';}
export function dailyMilliseconds(sessions:WorkSession[],day:string,now=Date.now()){
 const bounds=dayBounds(day);
 return sessions.filter(s=>!isBreakSession(s)&&!isInactiveSession(s)).reduce((total,s)=>{const start=Math.max(Date.parse(s.data.start),bounds.start),end=Math.min(sessionEndAt(s,now),bounds.end);if(!Number.isFinite(start)||!Number.isFinite(end))return total;return total+Math.max(0,end-start-inactiveOverlap(s.data.inactiveIntervals||[],start,end));},0);
}
export function inactiveOverlap(intervals:{start:string;end:string}[],start:number,end:number){
 const ranges=intervals.map(i=>[Math.max(start,Date.parse(i.start)),Math.min(end,Date.parse(i.end))]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((a,b)=>a[0]-b[0]);
 let total=0,last=start;for(const [a,b] of ranges){total+=Math.max(0,b-Math.max(a,last));last=Math.max(last,b);}return total;
}
export function withInactivity<T extends WorkSession>(sessions:T[],records:{data:any}[]):T[]{return sessions.map(s=>({...s,data:{...s.data,inactiveIntervals:records.filter(r=>!r.data.voidedAt&&r.data.member===s.data.member).map(r=>({start:r.data.start,end:r.data.end}))}}));}
export function dailyBreakMilliseconds(sessions:WorkSession[],day:string,now=Date.now()){
 return elapsedMilliseconds(sessions.filter(isBreakSession),day,now);
}
export function canStartMorningBreak(sessions:WorkSession[],member:string|undefined,now=Date.now()){
 if(!member)return false;
 const today=sessions.filter(s=>s.data.member===member&&sessionOverlapsDay(s,workdayAt(now),now));
 const active=today.find(s=>isSessionActive(s,now)),latest=[...today].sort((a,b)=>Date.parse(b.data.start)-Date.parse(a.data.start))[0];
 return active?!isBreakSession(active)&&!isInactiveSession(active)&&active.data.period!=='Evening':!!latest&&!isInactiveSession(latest)&&latest.data.period!=='Evening'&&today.some(s=>!isBreakSession(s)&&!isInactiveSession(s)&&s.data.period!=='Evening');
}
export function formatDuration(milliseconds:number){
 const seconds=Math.max(0,Math.floor(milliseconds/1000));
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export function summarizeMemberDay(sessions:WorkSession[],member:string|undefined,day:string,now=Date.now()){
 const own=member?sessions.filter(s=>s.data.member===member):[],today=own.filter(s=>sessionOverlapsDay(s,day,now));
 const milliseconds=dailyMilliseconds(own,day,now),eveningMilliseconds=dailyMilliseconds(own.filter(s=>s.data.period==='Evening'),day,now);
 return {day,active:today.find(s=>isSessionActive(s,now)),latestSession:[...today].sort((a,b)=>Date.parse(b.data.start)-Date.parse(a.data.start))[0],milliseconds,morningMilliseconds:milliseconds-eveningMilliseconds,eveningMilliseconds,breakMilliseconds:dailyBreakMilliseconds(own,day,now)};
}
export function summarizeMemberToday(sessions:WorkSession[],member:string|undefined,now=Date.now()){
 return summarizeMemberDay(sessions,member,workdayAt(now),now);
}
export function workTargets(profile:any={}){
 const daily=Number(profile.dailyHours),evening=Number(profile.eveningHours??1),totalHours=Number.isFinite(daily)&&daily>0?daily:8.5;
 const eveningHours=Number.isFinite(evening)?Math.max(0,Math.min(totalHours,evening)):1;
 return {totalHours,morningHours:totalHours-eveningHours,eveningHours};
}
export function formatClockTime(value?:string|null){
 return value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}):'—';
}
export function formatClockTimestamp(value?:string|null){
 return value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true})+' IST':'—';
}
