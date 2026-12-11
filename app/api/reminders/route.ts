import {env} from 'cloudflare:workers';
import {constantEqual} from '../../account-auth';
import {processReminders} from '../../mail';
export async function POST(req:Request){
 const token=req.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
 if(!env.REMINDER_CRON_KEY||!constantEqual(token,env.REMINDER_CRON_KEY))return Response.json({error:'Unauthorized scheduler.'},{status:401});
 return Response.json(await processReminders(),{headers:{'Cache-Control':'no-store'}});
}
