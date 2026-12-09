export type WorkSession={data:{start:string;end?:string|null;period?:string;member?:string}};
export function workdayAt(now=Date.now()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
}
export function dayBounds(day:string){const start=Date.parse(day+'T00:00:00+05:30');return {start,end:start+86400000};}
export function sessionOverlapsDay(session:WorkSession,day:string,now=Date.now()){
 const bounds=dayBounds(day);return Date.parse(session.data.start)<bounds.end&&(session.data.end?Date.parse(session.data.end):now)>=bounds.start;
}
export function dailyMilliseconds(sessions:WorkSession[],day:string,now=Date.now()){
 const bounds=dayBounds(day);
 return sessions.reduce((total,s)=>total+Math.max(0,Math.min(s.data.end?Date.parse(s.data.end):now,bounds.end)-Math.max(Date.parse(s.data.start),bounds.start)),0);
}
export function formatDuration(milliseconds:number){
 const seconds=Math.max(0,Math.floor(milliseconds/1000));
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
