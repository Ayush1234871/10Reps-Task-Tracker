// Retrying a read cannot duplicate a task, clock-in, upload, or email.
export async function readWithRetry<T>(operation:()=>Promise<T>):Promise<T>{
 try{return await operation();}catch{await new Promise(r=>setTimeout(r,150));return operation();}
}
