// The server keys coach and reply cards by kind and event ID.
// Different teams may use the same title and start time.
function eventKey(item){
 const [role,kind,id]=item.id.split(':');
 return ['coach','reply'].includes(role)&&kind&&id ? kind+':'+id : null;
}
function conflicts(item,events){
 const key=eventKey(item);
 if(!key||item.state==='NO')return [];
 const seen=new Set([key]);
 return events.filter(other=>{
  const ref=eventKey(other);
  if(!ref||seen.has(ref)||other.state==='NO')return false;
  const a=Date.parse(item.startAt),b=Date.parse(item.endAt);
  const c=Date.parse(other.startAt),d=Date.parse(other.endAt);
  if(!(a<b&&c<d&&a<d&&c<b))return false;
  seen.add(ref);
  return true;
 });
}
// Use only the current scoped response. Never infer invitations from title or time.
function otherInvitations(item,events){
 const eligible=x=>/^reply:[^:]+:[^:]+:[^:]+$/.test(x?.id)&&!x.ambiguous;
 if(!eligible(item))return [];
 return events.filter(x=>eligible(x)&&x.id!==item.id&&eventKey(x)===eventKey(item));
}
module.exports={conflicts,otherInvitations};
