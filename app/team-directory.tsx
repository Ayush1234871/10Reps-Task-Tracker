'use client';
import {Plus,Clock3,Mail,Users,Activity,UserMinus} from 'lucide-react';
import {CalendarRow} from './calendar-data';
import {SessionTimestamps,WorkProgress} from './work-session-summary';
import {formatDuration,summarizeMemberToday,workTargets,isBreakSession,isInactiveSession} from './work-time';
import {isFinished} from './task-status';
type Props={members:CalendarRow[];tasks:CalendarRow[];sessions:CalendarRow[];now:number;currentId?:string;canInvite:boolean;onInvite:()=>void;onActivity:()=>void;onView:(id:string)=>void;onEdit:(member:CalendarRow)=>void;onRemove:(member:CalendarRow)=>void};
const initials=(name:string)=>{const parts=name.trim().split(/\s+/);return parts.length>1?parts.slice(0,2).map(p=>p[0]).join('').toUpperCase():name.slice(0,2).toUpperCase();};
export default function TeamDirectory({members,tasks,sessions,now,currentId,canInvite,onInvite,onActivity,onView,onEdit,onRemove}:Props){
 return <section className="team-directory"><div className="directory-heading"><div><span className="section-kicker">WORKSPACE PEOPLE</span><h2>Your team <span>{members.length}</span></h2></div><div className="directory-actions"><button className="secondary" onClick={onActivity}><Activity size={16}/> Activity</button>{canInvite&&<button className="primary" onClick={onInvite}><Plus size={17}/> Add people</button>}</div></div><div className="directory-grid">{members.map((m,index)=>{
  const owned=tasks.filter(t=>t.data.member===m.id),liveDay=summarizeMemberToday(sessions,m.id,now),running=!!liveDay.active;
  const access=m.id==='hritvik'||m.data.accessRole==='admin'?'Admin':/team lead/i.test(m.data.role||'')?'Team lead':'Member';
  return <article className="panel directory-card" key={m.id}>
   <header><span className={'avatar a'+index}>{initials(m.data.name)}</span><span className={'directory-access '+(access==='Member'?'':'elevated')}>{access}</span></header>
   <h3>{m.data.name}{m.id===currentId&&<small>You</small>}</h3><p className="directory-role">{m.data.role||'Teammate'}</p>
   <div className="directory-presence"><span className={isInactiveSession(liveDay.active)?'inactive-state':isBreakSession(liveDay.active)?'is-on-break':running?'is-working':''}><i/>{isInactiveSession(liveDay.active)?'Inactive':isBreakSession(liveDay.active)?'On break':running?'Clocked in':'Clocked out'}</span><strong title="Work hours logged today, excluding breaks">{formatDuration(liveDay.milliseconds)}</strong></div>
   <SessionTimestamps session={liveDay.latestSession} now={now}/><WorkProgress profile={m.data} summary={liveDay}/><div className="directory-contact"><span><Clock3 size={15}/>{m.data.morningStart||'06:00'} – {m.data.morningEnd||'13:30'} IST</span><span>{workTargets(m.data).morningHours}h morning + {workTargets(m.data).eveningHours}h evening · {workTargets(m.data).totalHours}h daily target</span><a href={'mailto:'+m.data.email}><Mail size={15}/>{m.data.email}</a></div>
   <div className="directory-numbers">{[[owned.filter(t=>!isFinished(t.data.status)).length,'Active'],[owned.filter(t=>t.data.status==='Completed').length,'Completed'],[owned.filter(t=>t.data.status==='Closed').length,'Closed']].map(([count,label])=><div key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
   <footer><button className="secondary" onClick={()=>onView(m.id)}><Users size={15}/> View tasks</button>{(canInvite||m.id===currentId)&&<button className="text-button" onClick={()=>onEdit(m)}>Edit profile</button>}{canInvite&&m.id!==currentId&&<button className="text-button remove-person" onClick={()=>onRemove(m)} aria-label={'Remove '+m.data.name}><UserMinus size={15}/> Remove</button>}</footer>
  </article>;
 })}</div></section>;
}
