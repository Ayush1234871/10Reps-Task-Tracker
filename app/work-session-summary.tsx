'use client';
import {WorkSession,formatDuration,formatClockTime,formatClockTimestamp,isSessionActive,sessionEndAt,workTargets} from './work-time';
import './work-session-summary.css';
export function SessionTimestamps({session,now}:{session?:WorkSession;now:number}){
 const running=!!session&&isSessionActive(session,now),end=session&&!running?new Date(sessionEndAt(session,now)).toISOString():null;
 return <div className="session-timestamps"><div className="session-timestamp-heading">{session?`Latest ${session.data.period==='Evening'?'evening':'morning'} session`:'Today’s session'} <span>IST</span></div><dl><div><dt>Clock in</dt><dd>{session?<time dateTime={session.data.start} title={formatClockTimestamp(session.data.start)}>{formatClockTime(session.data.start)}</time>:'—'}</dd></div><div><dt>Clock out</dt><dd>{running?<span className="session-running">Running</span>:end?<time dateTime={end} title={formatClockTimestamp(end)}>{formatClockTime(end)}</time>:'—'}</dd></div></dl>{session&&!running&&(session.data.autoClockOut||!session.data.end)&&<small>Auto clock-out at midnight</small>}</div>;
}
type ProgressProps={profile:any;summary:{morningMilliseconds:number;eveningMilliseconds:number;active?:WorkSession};};
export function WorkProgress({profile,summary}:ProgressProps){
 const targets=workTargets(profile),morningDone=targets.morningHours===0||summary.morningMilliseconds>=targets.morningHours*3600000;
 const showEvening=targets.eveningHours>0&&(morningDone||summary.eveningMilliseconds>0||summary.active?.data.period==='Evening');
 const periods=[{label:'Morning',milliseconds:summary.morningMilliseconds,target:targets.morningHours},...(showEvening?[{label:'Evening',milliseconds:summary.eveningMilliseconds,target:targets.eveningHours}]:[])];
 return <div className="work-progress">{periods.map(({label,milliseconds,target})=>{const percent=target>0?Math.min(100,milliseconds/(target*3600000)*100):0,done=target>0&&percent>=100;return <div className={'work-progress-period '+label.toLowerCase()+(done?' target-met':'')} key={label}><div className="work-progress-label"><span>{label}{done&&<small>Target met</small>}</span><strong>{formatDuration(milliseconds)} <span>/ {target}h</span></strong></div><div className="work-progress-track" role="progressbar" aria-label={`${label} hours for ${profile?.name||'you'}`} aria-valuemin={0} aria-valuemax={target||1} aria-valuenow={Math.min(target,milliseconds/3600000)} aria-valuetext={`${formatDuration(milliseconds)} of ${target} hours${done?', target met':''}`}><i style={{width:percent+'%'}}/></div></div>;})}</div>;
}
