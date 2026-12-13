// Alternate login requested for Faisal; both accounts use the same work record.
const aliases:Record<string,string>={'faisal.alternate@example.com':'faisal'};
export const memberAliases=(id:string)=>Object.keys(aliases).filter(email=>aliases[email]===id);
export function matchesMember(member:{id:string;data:any},user:{userId?:string;email?:string}|null|undefined){
 if(!user)return false;
 const email=user.email?.trim().toLowerCase();
 return Boolean((user.userId&&member.data.userId===user.userId)||(email&&(member.data.email?.toLowerCase()===email||aliases[email]===member.id)));
}
