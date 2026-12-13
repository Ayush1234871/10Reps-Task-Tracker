export class ApiTransportError extends Error{}
// Only reads are retried. Retrying an unacknowledged save could duplicate work.
export async function apiFetch(url:string,init:RequestInit={}){
 const read=!init.method||init.method.toUpperCase()==='GET';
 for(let attempt=0;attempt<(read?2:1);attempt++){
  try{
   const response=await fetch(url,init),body=await response.text();
   let data:any;
   try{data=JSON.parse(body);}catch{throw new ApiTransportError('Incomplete response');}
   if(!data||typeof data!=='object'||Array.isArray(data))throw new ApiTransportError('Invalid response');
   if(read&&[408,429,500,502,503,504].includes(response.status)&&attempt===0){await new Promise(r=>setTimeout(r,400));continue;}
   return {ok:response.ok,status:response.status,json:async()=>data};
  }catch(error){
   if(init.signal?.aborted)throw error;
   if(read&&attempt===0){await new Promise(r=>setTimeout(r,400));continue;}
   throw new ApiTransportError(read?'The workspace is reconnecting. Please try again shortly.':'The server did not confirm this request. Refresh to check whether it was saved before trying again.');
  }
 }
 throw new ApiTransportError('The workspace is reconnecting. Please try again shortly.');
}
