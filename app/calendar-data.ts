export type CalendarRow={id:string;kind:string;data:any;version:number;updated:string};
export function shiftCalendarDay(day:string,offset:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
export function calendarWeek(day:string){const weekday=new Date(day+'T12:00:00Z').getUTCDay();const first=shiftCalendarDay(day,-weekday);return Array.from({length:7},(_,i)=>shiftCalendarDay(first,i));}
export function filterCalendar(rows:CalendarRow[],member:string){return member==='all'?rows:rows.filter(r=>r.kind==='member'?r.id===member:r.data.member===member);}
export function shiftCalendarMonth(day:string,offset:number){
 const date=new Date(day+'T12:00:00Z'),target=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+offset,1,12));
 target.setUTCDate(Math.min(date.getUTCDate(),new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate()));
 return target.toISOString().slice(0,10);
}
export function calendarMonth(day:string){
 const first=day.slice(0,7)+'-01',count=new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).getUTCDate();
 const leading=new Date(first+'T12:00:00Z').getUTCDay(),start=shiftCalendarDay(first,-leading);
 return Array.from({length:Math.ceil((leading+count)/7)*7},(_,i)=>shiftCalendarDay(start,i));
}
export const tasksOnDay=(tasks:CalendarRow[],day:string)=>tasks.filter(t=>t.data.due===day||t.data.planned===day).sort((a,b)=>Number(b.data.due===day)-Number(a.data.due===day)||Number(b.data.priority==='High')-Number(a.data.priority==='High'));
export const timeOffOnDay=(leaves:CalendarRow[],day:string)=>leaves.filter(l=>l.data.start<=day&&l.data.end>=day);
