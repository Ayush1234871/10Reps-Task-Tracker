export type CalendarRow={id:string;kind:string;data:any;version:number;updated:string};
export function shiftCalendarDay(day:string,offset:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
export function calendarWeek(day:string){const weekday=new Date(day+'T12:00:00Z').getUTCDay();const first=shiftCalendarDay(day,-weekday);return Array.from({length:7},(_,i)=>shiftCalendarDay(first,i));}
export function filterCalendar(rows:CalendarRow[],member:string){return member==='all'?rows:rows.filter(r=>r.kind==='member'?r.id===member:r.data.member===member);}
