import {env} from 'cloudflare:workers';
import {workspaceAccess,denied,sameOrigin} from '../../access';
import {importTaskSheet,IMPORT_ID} from '../../import-tasks';
import {syncTaskSheet,SYNC_ID} from '../../sync-task-sheet';
export async function POST(req:Request){
 const access=await workspaceAccess();
 const supplied=req.headers.get('X-Import-Key');
 const bootstrap=Boolean(env.INITIAL_IMPORT_KEY&&supplied&&supplied===env.INITIAL_IMPORT_KEY);
 if(!bootstrap){if(!access.allowed)return denied(access);if(access.role!=='admin')return Response.json({error:'Admin access required.'},{status:403});if(!sameOrigin(req))return Response.json({error:'Invalid origin.'},{status:403});}
 const sync=new URL(req.url).searchParams.get('snapshot')==='current',dryRun=new URL(req.url).searchParams.get('dryRun')==='1';
 if(bootstrap&&await env.DB!.prepare('SELECT id FROM records WHERE id=?').bind(sync?SYNC_ID:IMPORT_ID).first())return Response.json({ok:true,alreadyImported:true},{headers:{'Cache-Control':'no-store'}});
 try{return Response.json({ok:true,...await (sync?syncTaskSheet(dryRun):importTaskSheet())},{headers:{'Cache-Control':'no-store'}});}catch(e){console.error(e);return Response.json({error:'Import failed; retrying will not create duplicates.'},{status:500});}
}
