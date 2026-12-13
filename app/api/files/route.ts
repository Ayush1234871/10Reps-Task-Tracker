import {emailFingerprint} from '../../member-access';
import {env} from 'cloudflare:workers';
import {workspaceAccess,denied,sameOrigin} from '../../access';
export async function GET(req:Request){
 const access=await workspaceAccess();if(!access.allowed)return denied(access);
 const params=new URL(req.url).searchParams,id=params.get('id');if(!id)return new Response('Missing file',{status:400});
 const row=await env.DB!.prepare("SELECT data FROM records WHERE id=? AND kind='file'").bind(id).first<any>();if(!row)return new Response('Not found',{status:404});
 const d=JSON.parse(row.data);if(d.resetId||d.deletedTaskId)return new Response('This file is archived.',{status:404});if(d.url&&params.get('download')!=='1')return Response.redirect(d.url,302);
 const object=await env.BUCKET!.get(id);if(!object)return new Response('File not found',{status:404});
 return new Response(object.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`,'X-Content-Type-Options':'nosniff'}});
}
export async function POST(req:Request){
 const access=await workspaceAccess();if(!access.allowed)return denied(access);if(!sameOrigin(req))return Response.json({error:'Invalid origin'},{status:403});const user=access.user!;
 try{
  const form=await req.formData(),task=String(form.get('task')||'');
  if(!await env.DB!.prepare("SELECT id FROM records WHERE id=? AND kind='task' AND json_extract(data,'$.resetId') IS NULL AND json_extract(data,'$.deletedTaskId') IS NULL").bind(task).first())return Response.json({error:'Choose a task'},{status:400});
  const value=form.get('file'),file=value&&typeof value!=='string'&&value.name?value:null,url=String(form.get('url')||'').trim();
  if(!file&&!url)return Response.json({error:'Choose a file or enter a link.'},{status:400});
  if(url){try{const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol))throw Error();}catch{return Response.json({error:'Use a valid http or https link.'},{status:400});}}
  if(file&&file.size>20*1024*1024)return Response.json({error:'Maximum file size is 20 MB.'},{status:400});
  const saved=[];
  // A file and a link are separate deliverables, even when submitted together.
  const items=[...(file?[{file,name:file.name,url:null,size:file.size}]:[]),...(url?[{file:null,name:String(form.get('name')||url).slice(0,200),url,size:0}]:[])];
  for(const item of items){
   const id=crypto.randomUUID(),data={task,name:item.name,url:item.url,size:item.size,actor:user.email,actorMember:access.member?.id||null};
   if(item.file)await env.BUCKET!.put(id,await item.file.arrayBuffer());
   try{const r=await env.DB!.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'file',?,1,? WHERE NOT EXISTS(SELECT 1 FROM removed_emails WHERE email_hash=?)").bind(id,JSON.stringify(data),new Date().toISOString(),await emailFingerprint(user.email)).run();if(!r.meta.changes)throw Error('Access removed');saved.push(id);}catch(e){if(item.file){await env.DB!.prepare('INSERT OR IGNORE INTO storage_deletions(object_key) VALUES(?)').bind(id).run();try{await env.BUCKET!.delete(id);await env.DB!.prepare('DELETE FROM storage_deletions WHERE object_key=?').bind(id).run();}catch{}}throw e;}
  }
  return Response.json({ok:true,ids:saved});
 }catch(e){console.error(e);return Response.json({error:'Upload failed. Please try again.'},{status:500});}
}
