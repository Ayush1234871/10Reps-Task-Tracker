/* 10Reps Gmail sender. Deploy under the Gmail account that will send emails.
 * Set GATEWAY_SECRET in Script Properties; never paste it into this source.
 * Required scope: script.send_mail (no inbox-reading permission).
 */
function doGet() {
  return json_({service:'10Reps Gmail gateway',version:1});
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function hex_(bytes) {
  return bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
}
function equal_(a,b) {
  var diff=a.length^b.length;
  for(var i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);
  return diff===0;
}
function doPost(e) {
  var lock;
  try {
    if(!e||!e.postData||e.postData.contents.length>60000)return json_({ok:false,code:'INVALID_REQUEST'});
    var request=JSON.parse(e.postData.contents);
    var properties=PropertiesService.getScriptProperties();
    var secret=properties.getProperty('GATEWAY_SECRET');
    if(!secret||secret.length<32)return json_({ok:false,code:'NOT_CONFIGURED'});
    if(typeof request.payload!=='string'||typeof request.timestamp!=='number'||Math.abs(Date.now()-request.timestamp)>300000||typeof request.signature!=='string')return json_({ok:false,code:'UNAUTHORIZED'});
    var signature=hex_(Utilities.computeHmacSha256Signature(String(request.timestamp)+'.'+request.payload,secret,Utilities.Charset.UTF_8));
    if(!equal_(signature,request.signature))return json_({ok:false,code:'UNAUTHORIZED'});
    var data=JSON.parse(request.payload);
    if(data.action==='status')return json_({ok:true,remaining:MailApp.getRemainingDailyQuota()});
    if(typeof data.id!=='string'||data.id.length>512||!data.id||typeof data.to!=='string'||!/^\S+@\S+\.\S+$/.test(data.to)||/[\r\n,;]/.test(data.to)||typeof data.subject!=='string'||data.subject.length>250||typeof data.text!=='string'||data.text.length>40000)return json_({ok:false,code:'INVALID_MESSAGE'});
    lock=LockService.getScriptLock();if(!lock.tryLock(5000))return json_({ok:false,code:'BUSY'});
    var key='MAIL_JOB_'+hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,data.id,Utilities.Charset.UTF_8));
    var fingerprint=hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,request.payload,Utilities.Charset.UTF_8));
    var prior=properties.getProperty(key);
    if(prior){prior=JSON.parse(prior);if(prior.fingerprint!==fingerprint)return json_({ok:false,code:'ID_CONFLICT'});if(prior.state==='sent')return json_({ok:true,id:data.id,replayed:true});return json_({ok:false,code:'DELIVERY_UNCERTAIN'});}
    if(MailApp.getRemainingDailyQuota()<1)return json_({ok:false,code:'DAILY_QUOTA'});
    var now=Date.now();
    if(Number(properties.getProperty('LAST_CLEANUP')||0)<now-86400000){
      var all=properties.getProperties();
      Object.keys(all).forEach(function(k){if(k.indexOf('MAIL_JOB_')===0){try{if(JSON.parse(all[k]).at<now-7*86400000)properties.deleteProperty(k);}catch(_){/* Leave unknown records for manual inspection. */}}});
      properties.setProperty('LAST_CLEANUP',String(now));
    }
    // Persist the claim before sending. An uncertain send is held for review,
    // rather than automatically risking duplicate emails after a timeout.
    properties.setProperty(key,JSON.stringify({state:'sending',at:now,fingerprint:fingerprint}));
    MailApp.sendEmail({to:data.to,subject:data.subject,body:data.text,name:'10Reps Team Workspace'});
    properties.setProperty(key,JSON.stringify({state:'sent',at:now,fingerprint:fingerprint}));
    return json_({ok:true,id:data.id,remaining:MailApp.getRemainingDailyQuota()});
  }catch(error){return json_({ok:false,code:'DELIVERY_UNCERTAIN'});}
  finally{if(lock)lock.releaseLock();}
}
function authorizeMail() {
  // Run once as the sender to authorize sending without reading the inbox.
  console.log('Remaining daily recipient quota: '+MailApp.getRemainingDailyQuota());
}

function initializeGateway() {
  var properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('GATEWAY_SECRET')) {
    properties.setProperty('GATEWAY_SECRET', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  }
  console.log('Gateway key is stored privately in Script Properties. No existing key was changed.');
}
