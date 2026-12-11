import {env} from 'cloudflare:workers';
import {dayBounds,workdayAt} from './work-time';

export async function closeExpiredSessions(now=Date.now()){
 const todayStart=new Date(dayBounds(workdayAt(now)).start).toISOString();
 // One conditional update is safe against concurrent clock-outs and repeated workers.
 // Compute the first midnight after EACH start, rather than the time this job runs.
 const result=await env.DB!.prepare(`UPDATE records SET
  data=json_set(data,'$.end',strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(data,'$.start'),'+330 minutes','start of day','+1 day','-330 minutes'),'$.autoClockOut',json('true'),'$.endReason','midnight'),
  version=version+1,updated=?
  WHERE kind='session' AND json_extract(data,'$.end') IS NULL
   AND julianday(json_extract(data,'$.start'))<julianday(?)`).bind(new Date(now).toISOString(),todayStart).run();
 return Number(result.meta.changes||0);
}
