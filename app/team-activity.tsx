'use client';
import {ThemedSelect} from './themed-controls';
import {useState} from 'react';
import {Activity,CheckSquare,Check,Plus} from 'lucide-react';
import {CalendarRow} from './calendar-data';
import {workdayAt,dayBounds} from './work-time';
import {matchesMember} from './team-identity';
type Props={events:CalendarRow[];members:CalendarRow[];tasks:CalendarRow[];onTask:(task:CalendarRow)=>void};
export default function TeamActivity({events,members,tasks,onTask}:Props){
 const [person,setPerson]=useState('all'),[limit,setLimit]=useState(12);
 const actor=(e:CalendarRow)=>members.find(m=>matchesMember(m,{email:e.data.actor}))?.data.name||e.data.actor?.split('@')[0]||'Teammate';
 const selectedMember=members.find(m=>m.id===person);
 const visible=events.filter(e=>!e.data.sourceSync&&(person==='all'||e.data.member===person||(selectedMember&&matchesMember(selectedMember,{email:e.data.actor})))).sort((a,b)=>b.updated.localeCompare(a.updated));
 const groups=new Map<string,CalendarRow[]>();for(const event of visible.slice(0,limit)){const key=workdayAt(Date.parse(event.updated));groups.set(key,[...(groups.get(key)||[]),event]);}
 const today=workdayAt(),yesterday=workdayAt(dayBounds(today).start-1);
 const dayLabel=(day:string)=>day===today?'Today':day===yesterday?'Yesterday':new Date(day+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 return <section id="team-activity" tabIndex={-1} className="panel team-activity"><header className="activity-heading"><div><span className="section-kicker">LATEST UPDATES</span><h2>Team activity</h2></div><ThemedSelect aria-label="Filter team activity by person" value={person} onChange={e=>{setPerson(e.target.value);setLimit(12);}}><option value="all">All teammates</option>{members.map(m=><option key={m.id} value={m.id}>{m.data.name}</option>)}</ThemedSelect></header>
  {!visible.length?<div className="activity-empty"><Activity size={27}/><h3>No activity yet</h3><p>Task updates will appear here.</p></div>:<div className="activity-timeline">{Array.from(groups,([day,rows])=><section key={day}><h3>{dayLabel(day)}</h3>{rows.map(e=>{const task=tasks.find(t=>t.id===e.data.task),status=e.data.status||'Updated',created=!e.data.previousStatus,changed=e.data.previousStatus&&e.data.previousStatus!==status,Icon=created?Plus:status==='Completed'||status==='Closed'?Check:CheckSquare;return <article className="activity-item" key={e.id}><span className={'activity-marker '+status.toLowerCase().replaceAll(' ','-')}><Icon size={16}/></span><div className="activity-content"><div className="activity-byline"><strong>{actor(e)}</strong><time dateTime={e.updated}>{new Date(e.updated).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})}</time></div><p>{created?'Created a task':changed?'Updated the status':'Updated task details'}</p>{task?<button className="activity-task-link" onClick={()=>onTask(task)}>{e.data.title||task.data.title}</button>:<span className="activity-task-link">{e.data.title||'Task'}</span>}<div className="activity-transition">{changed&&<span>{e.data.previousStatus}<small>to</small></span>}<span className={'pill '+status.toLowerCase().replaceAll(' ','-')}>{status}</span>{e.data.member&&<small>{members.find(m=>m.id===e.data.member)?.data.name||'Teammate'}</small>}</div></div></article>;})}</section>)}</div>}
  {visible.length>limit&&<div className="activity-more"><button className="secondary" onClick={()=>setLimit(n=>n+12)}>Show more activity</button><span>{Math.min(limit,visible.length)} of {visible.length}</span></div>}
 </section>;
}
