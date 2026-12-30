'use client';
import {ThemedSelect} from './themed-controls';
import {useEffect,useState,useRef} from 'react';
import {ChevronLeft,ChevronRight,Plus,CalendarDays,Clock3,Paperclip,Users} from 'lucide-react';
import {calendarWeek,calendarMonth,shiftCalendarDay,shiftCalendarMonth,filterCalendar,tasksOnDay,timeOffOnDay,CalendarRow} from './calendar-data';
import {workdayAt} from './work-time';
type Props={members:CalendarRow[];tasks:CalendarRow[];leaves:CalendarRow[];files:CalendarRow[];selected:string;onSelect:(day:string)=>void;onAddLeave:(member?:string)=>void;onAddTask:(member?:string)=>void;onEditLeave:(row:CalendarRow)=>void;onTask:(row:CalendarRow)=>void};
const label=(day:string,options:Intl.DateTimeFormatOptions={day:'numeric',month:'short'})=>new Date(day+'T12:00:00Z').toLocaleDateString('en-GB',{...options,timeZone:'UTC'});
const badge=(value:string)=><span className={'pill '+value.toLowerCase().replaceAll(' ','-')}>{value}</span>;
export default function TeamCalendar({members,tasks,leaves,files,selected,onSelect,onAddLeave,onAddTask,onEditLeave,onTask}:Props){
 const [person,setPerson]=useState('all'),[view,setView]=useState<'week'|'month'>('month'),[anchor,setAnchor]=useState(selected);
 const agendaRef=useRef<HTMLElement|null>(null);
 useEffect(()=>setAnchor(selected),[selected]);
 const people=filterCalendar(members,person),visibleTasks=filterCalendar(tasks,person),visibleLeaves=filterCalendar(leaves,person);
 const name=(id:string)=>members.find(m=>m.id===id)?.data.name||'Not assigned';
 const days=view==='week'?calendarWeek(anchor):calendarMonth(anchor),month=anchor.slice(0,7),today=workdayAt();
 const title=view==='week'?label(days[0])+' – '+label(days[6],{day:'numeric',month:'short',year:'numeric'}):label(anchor,{month:'long',year:'numeric'});
 const rangeStart=view==='week'?days[0]:month+'-01',rangeEnd=view==='week'?days[6]:month+'-31';
 const inRange=(date:string)=>date&&date>=rangeStart&&date<=rangeEnd;
 const scheduled=visibleTasks.filter(t=>inRange(t.data.due)||inRange(t.data.planned)),deadlines=visibleTasks.filter(t=>inRange(t.data.due));
 const timeOff=visibleLeaves.filter(l=>l.data.start<=rangeEnd&&l.data.end>=rangeStart);
 const dayTasks=tasksOnDay(visibleTasks,selected),dayLeaves=timeOffOnDay(visibleLeaves,selected);
 const addTask=()=>onAddTask(person==='all'?undefined:person),addLeave=()=>onAddLeave(person==='all'?undefined:person);
 function select(day:string,showAgenda=false){setAnchor(day);onSelect(day);if(showAgenda&&window.matchMedia('(max-width:700px)').matches)requestAnimationFrame(()=>agendaRef.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'}));}
 function move(direction:number){select(view==='week'?shiftCalendarDay(anchor,direction*7):shiftCalendarMonth(anchor,direction));}
 return <div className="planner">
  <section className="planner-toolbar">
   <div className="planner-period"><div className="planner-arrows"><button className="icon" aria-label="Previous calendar period" onClick={()=>move(-1)}><ChevronLeft size={19}/></button><button className="icon" aria-label="Next calendar period" onClick={()=>move(1)}><ChevronRight size={19}/></button></div><h2>{title}</h2><button className="secondary planner-today" onClick={()=>select(today)}>Today</button></div>
   <div className="planner-controls"><label className="planner-person"><Users size={16}/><ThemedSelect aria-label="Filter calendar by person" value={person} onChange={e=>setPerson(e.target.value)}><option value="all">All teammates</option>{members.map(m=><option key={m.id} value={m.id}>{m.data.name}</option>)}</ThemedSelect></label><div className="segmented" role="group" aria-label="Calendar display"><button aria-pressed={view==='month'} className={view==='month'?'selected':''} onClick={()=>setView('month')}>Month</button><button aria-pressed={view==='week'} className={view==='week'?'selected':''} onClick={()=>setView('week')}>Week</button></div><button className="secondary" onClick={addLeave}><Plus size={16}/> Time off</button></div>
  </section>
  <div className="planner-summary">{[[CalendarDays,scheduled.length,'Dated tasks'],[Clock3,deadlines.length,'Deadlines'],[Users,timeOff.length,'Time off']].map(([Icon,count,text]:any)=><div key={text}><Icon size={17}/><strong>{count}</strong><span>{text}</span></div>)}</div>
  <div className="planner-layout">
   <section className="panel planner-month" aria-label={view==='month'?'Monthly calendar':'Weekly calendar'}>
    <div className="planner-weekdays">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><span key={d}>{d}</span>)}</div>
    <div className={'planner-grid '+(view==='week'?'planner-week':'')}>
     {days.map(day=>{const items=tasksOnDay(visibleTasks,day),off=timeOffOnDay(visibleLeaves,day),count=items.length+off.length,outside=view==='month'&&!day.startsWith(month),limit=view==='week'?5:2;
      return <div className={'planner-day '+(outside?'outside ':'')+(day===selected?'selected ':'')+(day===today?'is-today':'')} key={day}>
       <button className="planner-date" aria-label={'Select '+day} aria-pressed={day===selected} onClick={()=>select(day,true)}><span>{Number(day.slice(-2))}</span>{day===today&&<em>Today</em>}{count>0&&<small>{count}</small>}</button>
       <div className="planner-cell-events">{off.slice(0,limit).map(l=><button className="planner-event off" key={l.id} onClick={()=>{select(day);onEditLeave(l);}} title={name(l.data.member)+' · '+l.data.type}><span/>{name(l.data.member)} · {l.data.type}</button>)}{items.slice(0,Math.max(0,limit-off.length)).map(t=><button className={'planner-event '+(t.data.status==='Closed'||t.data.status==='Completed'?'finished':t.data.due===day?'deadline':'work')} key={t.id} onClick={()=>{select(day);onTask(t);}} title={t.data.title+' · '+name(t.data.member)+' · '+t.data.status}><span/>{t.data.number?'#'+t.data.number+' ':''}{t.data.title}</button>)}{count>limit&&<button className="planner-more" onClick={()=>select(day,true)}>+{count-limit} more</button>}</div>
       <div className="planner-mobile-dots" aria-hidden="true">{items.slice(0,3).map(t=><i key={t.id} className={t.data.due===day?'deadline':'work'}/>)}{off.length>0&&<i className="off"/>}</div>
      </div>;
     })}
    </div>
    <div className="planner-legend"><span><i className="work"/>Work</span><span><i className="deadline"/>Deadline</span><span><i className="off"/>Time off</span></div>
   </section>
   <aside ref={agendaRef} className="panel day-agenda" aria-label="Selected day agenda">
    <header><span className="section-kicker">{person==='all'?'Team schedule':name(person)}</span><h2>{label(selected,{weekday:'long'})}</h2><p>{label(selected,{day:'numeric',month:'long',year:'numeric'})}</p></header>
    <div className="agenda-section-heading"><h3>Tasks <span>{dayTasks.length}</span></h3><button className="icon" aria-label="Add task on selected date" onClick={addTask}><Plus size={17}/></button></div>
    <div className="agenda-items">{dayTasks.map(t=>{const attachments=files.filter(f=>f.data.task===t.id).length;return <article className="agenda-task" key={t.id}><div className="agenda-task-top"><small>{t.data.number?'Task '+t.data.number:'Task'}</small>{badge(t.data.status)}</div><button className="agenda-title" onClick={()=>onTask(t)}>{t.data.title}</button><span className="agenda-owner">{name(t.data.member)}</span><div className="agenda-meta"><span><Clock3 size={13}/>{t.data.due===selected?'Due '+(t.data.dueTime||'23:59')+' IST':'Work date'}</span>{attachments>0&&<span><Paperclip size={13}/>{attachments}</span>}<span className={'priority '+t.data.priority}>{t.data.priority}</span></div></article>;})}
     {!dayTasks.length&&<div className="agenda-empty"><CalendarDays size={23}/><p>No tasks scheduled</p><small>Tasks appear on their work date or deadline.</small><button className="text-button" onClick={addTask}>Add a task</button></div>}
    </div>
    <div className="agenda-section-heading"><h3>Time off <span>{dayLeaves.length}</span></h3><button className="icon" aria-label="Add time off on selected date" onClick={addLeave}><Plus size={17}/></button></div>
    <div className="agenda-items">{dayLeaves.map(l=><article className="agenda-leave" key={l.id}><div><strong>{name(l.data.member)}</strong>{badge(l.data.type)}</div><p>{label(l.data.start)}{l.data.end!==l.data.start?' – '+label(l.data.end):''}</p>{l.data.note&&<p className="leave-note">{l.data.note}</p>}<button className="text-button" onClick={()=>onEditLeave(l)}>Edit time off</button></article>)}{!dayLeaves.length&&<p className="agenda-no-leave">No time off scheduled.</p>}</div>
    <details className="agenda-availability"><summary>Team availability <span>{people.length-new Set(dayLeaves.filter(l=>people.some(p=>p.id===l.data.member)).map(l=>l.data.member)).size} working</span></summary><div>{people.map(m=>{const off=dayLeaves.find(l=>l.data.member===m.id);return <div key={m.id}><span>{m.data.name}</span><small className={off?'away':''}>{off?.data.type||'Working day'}</small></div>;})}</div></details>
   </aside>
  </div>
 </div>;
}
