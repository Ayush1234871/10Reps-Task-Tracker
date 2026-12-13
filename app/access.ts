import {readWithRetry} from './db-read';
import {headers} from 'next/headers';
import {env} from 'cloudflare:workers';
import {getChatGPTUser} from './chatgpt-auth';
import {getSessionUser} from './account-auth';
import {isEmailBlocked} from './member-access';
import {matchesMember} from './team-identity';
export const initial:Record<string,'admin'|'member'>={
 'owner@example.com':'member','workspace@example.com':'member','ayush@example.com':'member','ritvik@example.com':'admin',
 'faisal@example.com':'member','faisal.alternate@example.com':'member','gaurav@example.com':'member'
};
export async function workspaceAccess(){
 const blocked=(await headers()).get('cookie')?.split(';').some(c=>c.trim()==='tenreps_legacy_block=1');
 const user=await getSessionUser()||(!blocked&&env.TRUST_SITES_IDENTITY==='true'?await getChatGPTUser():null);if(!user)return {user:null,allowed:false,role:'none',member:null,canReset:false,canManageReminders:false};
 const rows=(await readWithRetry(()=>env.DB!.prepare("SELECT * FROM records WHERE kind='member'").all())).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
 const member=rows.find(r=>matchesMember(r,user));
 if(await isEmailBlocked(user.email)||member?.data.revoked)return {user,member:null,allowed:false,role:'none',canReset:false,canManageReminders:false};
 const role=initial[user.email.trim().toLowerCase()]||(member&&!member.data.revoked?(member.data.accessRole==='admin'?'admin':'member'):null);
 return {user,member,allowed:!!role,role:role||'none',canManageReminders:!!role&&(role==='admin'||user.email.trim().toLowerCase()==='ayush@example.com'),canReset:role==='admin'||!!role&&['ritvik@example.com','ayush@example.com','owner@example.com'].includes(user.email.trim().toLowerCase())};
}
export function denied(access:Awaited<ReturnType<typeof workspaceAccess>>){return Response.json({error:access.user?'This email has not been invited. Ask an admin to add your sign-in email.':'Please sign in with an invited account.',signInPath:'/signin-with-chatgpt?return_to=/'},{status:access.user?403:401,headers:{'Cache-Control':'no-store'}});}
export function sameOrigin(req:Request){const origin=req.headers.get('Origin');return !origin||origin===new URL(req.url).origin;}
