import {isEmailBlocked,emailFingerprint} from '../../member-access';
import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '../../chatgpt-auth';
import {initial,sameOrigin} from '../../access';
import {ensureAccounts,hashPassword,digest,randomToken,constantEqual,rateLimit,issueSession,sessionCookie} from '../../account-auth';
import {sendEmail,mailConfigured} from '../../mail';

const reply=(v:any,status=200,extra:Record<string,string>={})=>Response.json(v,{status,headers:{'Cache-Control':'no-store',...extra}});
const validEmail=(s:string)=>s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
async function activate(account:any){
 if(await isEmailBlocked(account.email))throw Error('Workspace access removed.');
 const old=await env.DB!.prepare("SELECT * FROM records WHERE id=? AND kind='member'").bind(account.member_id).first<any>();
 const profile={...(old?JSON.parse(old.data):{}),...JSON.parse(account.profile),email:account.email,accessRole:account.access_role};
 await env.DB!.batch([
  env.DB!.prepare('UPDATE accounts SET verified=1 WHERE email=? AND member_id=?').bind(account.email,account.member_id),
  env.DB!.prepare("INSERT INTO records(id,kind,data,version,updated) SELECT ?,'member',?,1,? WHERE EXISTS(SELECT 1 FROM accounts WHERE email=?) AND NOT EXISTS(SELECT 1 FROM removed_emails WHERE email_hash=?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=records.version+1,updated=excluded.updated").bind(account.member_id,JSON.stringify(profile),new Date().toISOString(),account.email,await emailFingerprint(account.email))
 ]);
}
async function emailToken(account:any,purpose:string,req:Request){
 const token=randomToken();
 const issued=await env.DB!.batch([
  env.DB!.prepare('DELETE FROM account_tokens WHERE email=? AND purpose=?').bind(account.email,purpose),
  env.DB!.prepare('INSERT INTO account_tokens(token_hash,email,purpose,expires) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM accounts WHERE email=? AND member_id=?) AND NOT EXISTS(SELECT 1 FROM removed_emails WHERE email_hash=?)').bind(await digest(token),account.email,purpose,Date.now()+(purpose==='verify'?86400000:1800000),account.email,account.member_id,await emailFingerprint(account.email))
 ]);
 if(!issued[1].meta.changes)throw Error('Account unavailable.');
 const url=(env.APP_URL||new URL(req.url).origin).replace(/\/$/,'')+`/?accountAction=${purpose}&token=${token}`;
 const local=env.AUTH_LOCAL_PREVIEW==='true'&&['localhost','127.0.0.1'].includes(new URL(req.url).hostname);
 if(local)return {previewUrl:url,message:'Development only: use the confirmation link below. No email was sent.'};
 if(!mailConfigured())return {message:'Your account is pending email verification. The workspace owner must connect the email service; then use Resend verification.'};
 try{await sendEmail(`account:${purpose}:${await digest(token)}`,account.email,purpose==='verify'?'Verify your 10Reps account':'Reset your 10Reps password',`Open this link to ${purpose==='verify'?'verify your email':'reset your password'}:\n${url}\n\nThis link expires ${purpose==='verify'?'in 24 hours':'in 30 minutes'}. If you did not request this, ignore this email.`);return {message:'Check your email for the confirmation link.'};}
 catch{return {message:'Your account is saved, but the email could not be sent. Try Resend verification after the email service is checked.'};}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return reply({error:'Invalid request origin.'},403);
 try{
  if(Number(req.headers.get('content-length')||0)>12000)return reply({error:'Request too large.'},413);
  const raw=await req.text();if(raw.length>12000)return reply({error:'Request too large.'},413);
  await ensureAccounts();const b:any=JSON.parse(raw),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'');
  if(b.action==='logout'){
   const token=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('tenreps_session='))?.slice(16);
   if(token)await env.DB!.prepare('DELETE FROM account_sessions WHERE token_hash=?').bind(await digest(token)).run();
   const response=reply({ok:true},200,{'Set-Cookie':sessionCookie('',req,0)});response.headers.append('Set-Cookie','tenreps_legacy_block=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800'+(new URL(req.url).protocol==='https:'?'; Secure':''));return response;
  }
  if(!await rateLimit(req,email||'token'))return reply({error:'Too many attempts. Please try again in 15 minutes.'},429,{'Retry-After':'900'});
  if(b.action==='confirm'||b.action==='reset-password'){
   const purpose=b.action==='confirm'?'verify':'reset',token=String(b.token||'');if(!/^[a-f0-9]{64}$/.test(token))return reply({error:'Invalid or expired confirmation link.'},400);
   if(purpose==='reset'&&(password.length<12||password.length>128))return reply({error:'Use a password with 12–128 characters.'},400);
   const row=await env.DB!.prepare('DELETE FROM account_tokens WHERE token_hash=? AND purpose=? AND expires>? RETURNING *').bind(await digest(token),purpose,Date.now()).first<any>();if(!row)return reply({error:'Invalid or expired confirmation link.'},400);
   const account=await env.DB!.prepare('SELECT * FROM accounts WHERE email=?').bind(row.email).first<any>();if(!account||await isEmailBlocked(account.email))return reply({error:'Account unavailable. Ask your admin for a new invitation.'},403);
   if(purpose==='verify')await activate(account);
   else{
    if(password.length<12||password.length>128)return reply({error:'Use a password with 12–128 characters.'},400);
    const h=await hashPassword(password);await env.DB!.batch([env.DB!.prepare('UPDATE accounts SET password_hash=?,salt=? WHERE email=? AND member_id=?').bind(h.hash,h.salt,row.email,account.member_id),env.DB!.prepare('DELETE FROM account_sessions WHERE email=?').bind(row.email)]);
   }
   await env.DB!.prepare('DELETE FROM account_tokens WHERE email=? AND purpose=?').bind(row.email,purpose).run();
   return reply({ok:true,message:purpose==='verify'?'Email verified. You can now log in.':'Password changed. Log in with your new password.'});
  }
  if(!validEmail(email))return reply({error:'Enter a valid email address.'},400);
  if(await isEmailBlocked(email))return reply({error:'Your workspace access was removed. Ask an admin to invite you again.'},403);
  const existing=await env.DB!.prepare('SELECT * FROM accounts WHERE email=?').bind(email).first<any>();
  if(b.action==='forgot'||b.action==='resend'){
   const message='If an eligible account exists, a confirmation email has been requested.';
   if(existing&&(b.action==='forgot'?existing.verified:!existing.verified))return reply({ok:true,...await emailToken(existing,b.action==='forgot'?'reset':'verify',req)});
   return reply({ok:true,message});
  }
  if(b.action==='login'){
   const adminEmail=String(env.ADMIN_LOGIN_EMAIL||'').trim().toLowerCase();
   if(env.ADMIN_LOGIN_PASSKEY&&adminEmail===email){
    if(b.accessRole!=='admin')return reply({error:'Choose Admin to sign in with this email.'},403);
    if(password.length>128||!constantEqual(password,env.ADMIN_LOGIN_PASSKEY))return reply({error:'Email or admin passkey is incorrect.'},401);
    if(initial[email]!=='admin'||(existing&&existing.access_role!=='admin'))return reply({error:'Admin access is unavailable.'},403);
    const members=(await env.DB!.prepare("SELECT * FROM records WHERE kind='member'").all()).results as any[];
    const member=members.find(r=>existing?r.id===existing.member_id:JSON.parse(r.data).email?.trim().toLowerCase()===email);
    if(!member||JSON.parse(member.data).revoked)return reply({error:'Admin access is unavailable. Contact the workspace owner.'},403);
    if(!existing){const h=await hashPassword(password);await env.DB!.prepare('INSERT OR IGNORE INTO accounts(email,member_id,password_hash,salt,access_role,verified,profile,created) SELECT ?,?,?,?,\'admin\',1,?,? WHERE NOT EXISTS(SELECT 1 FROM removed_emails WHERE email_hash=?)').bind(email,member.id,h.hash,h.salt,member.data,new Date().toISOString(),await emailFingerprint(email)).run();}
    else await env.DB!.prepare("UPDATE accounts SET verified=1 WHERE email=? AND member_id=? AND access_role='admin'").bind(email,member.id).run();
    return reply({ok:true},200,{'Set-Cookie':sessionCookie(await issueSession(email,member.id),req)});
   }
   if(password.length>128)return reply({error:'Email or password is incorrect.'},401);
   const h=await hashPassword(password,existing?.salt||'invalid-account-dummy-salt');
   if(!existing||!constantEqual(h.hash,existing.password_hash))return reply({error:'Email or password is incorrect.'},401);
   if(!existing.verified)return reply({error:'Verify your email first. Use Resend verification if needed.'},403);
   if(b.accessRole&&b.accessRole!==existing.access_role)return reply({error:'Choose the correct account type for this account.'},403);
   const member=await env.DB!.prepare("SELECT data FROM records WHERE id=? AND kind='member'").bind(existing.member_id).first<any>();if(!member||JSON.parse(member.data).revoked)return reply({error:'Workspace access is unavailable. Contact your admin.'},403);
   return reply({ok:true},200,{'Set-Cookie':sessionCookie(await issueSession(email,existing.member_id),req)});
  }
  if(b.action!=='signup')return reply({error:'Unknown account action.'},400);
  if(existing)return reply({error:'An account already exists. Log in or reset your password.'},409);
  const name=String(b.name||'').trim(),role=String(b.role||'').trim(),morningStart=String(b.morningStart||''),morningEnd=String(b.morningEnd||''),dailyHours=Number(b.dailyHours),eveningHours=Number(b.eveningHours);
  if(!name||name.length>80||!role||role.length>120||!/^\d{2}:\d{2}$/.test(morningStart)||!/^\d{2}:\d{2}$/.test(morningEnd)||![morningStart,morningEnd].every(t=>Number(t.slice(0,2))<24&&Number(t.slice(3))<60)||!Number.isFinite(dailyHours)||dailyHours<1||dailyHours>16||!Number.isFinite(eveningHours)||eveningHours<0||eveningHours>8||eveningHours>dailyHours)return reply({error:'Enter your name, job role, valid working times, and daily hours (1–16).'},400);
  if(password.length<12||password.length>128)return reply({error:'Use a password with 12–128 characters.'},400);
  const admin=b.accessRole==='admin';
  if(admin&&initial[email]!=='admin'&&!(env.ADMIN_REGISTRATION_KEY&&constantEqual(String(b.adminKey||''),env.ADMIN_REGISTRATION_KEY)))return reply({error:'Admin registration requires authorization from the workspace owner.'},403);
  if(!admin&&initial[email]==='admin')return reply({error:'This email belongs to an admin. Select Admin.'},400);
  const memberRows=(await env.DB!.prepare("SELECT * FROM records WHERE kind='member'").all()).results as any[];
  const old=memberRows.find(r=>JSON.parse(r.data).email?.toLowerCase()===email),memberId=old?.id||'member:'+crypto.randomUUID(),h=await hashPassword(password);
  const profile={name,role,morningStart,morningEnd,dailyHours,eveningHours};
  const inserted=await env.DB!.prepare('INSERT OR IGNORE INTO accounts(email,member_id,password_hash,salt,access_role,profile,created) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM removed_emails WHERE email_hash=?)').bind(email,memberId,h.hash,h.salt,admin?'admin':'member',JSON.stringify(profile),new Date().toISOString(),await emailFingerprint(email)).run();if(!inserted.meta.changes)return reply({error:'Account already exists.'},409);
  const account=await env.DB!.prepare('SELECT * FROM accounts WHERE email=?').bind(email).first<any>();
  const identity=env.TRUST_SITES_IDENTITY==='true'?await getChatGPTUser():null;if(identity?.email?.trim().toLowerCase()===email){await activate(account);return reply({ok:true,message:'Account created using your verified existing identity. Log in with your password.'},201);}
  return reply({ok:true,...await emailToken(account,'verify',req)},201);
 }catch(e){console.error('Account operation failed');return reply({error:'Unable to complete the account request. Please try again.'},500);}
}
