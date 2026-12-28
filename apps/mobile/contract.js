// A newer server can add optional fields. Only known commands are rendered.
const commands=new Map([
 ['reply',new Set(['YES','NO','MAYBE'])],
 ['coach',new Set(['REQUEST'])],
 ['task',new Set(['COMMENT','DONE'])],
 ['move',new Set(['WITHDRAWN','APPROVED','REJECTED'])]
]);
function supported(item,key){
 if(typeof item?.id!=='string'||typeof key!=='string')return false;
 return commands.get(item.id.split(':')[0])?.has(key)===true;
}
const string=v=>typeof v==='string'&&v.trim().length>0;
const instant=v=>string(v)&&Number.isFinite(Date.parse(v));
function readWork(work){
 const invalid=()=>{throw Object.assign(new Error('Invalid work response'),{code:502})};
 if(work?.contractVersion!==undefined&&work.contractVersion!==1)throw Object.assign(new Error('Unsupported work version'),{code:426});
 if(!Array.isArray(work?.items))invalid();
 const seen=new Set(),items=[];
 let newer=false;
 for(const row of work.items){
  if(!string(row?.id)||seen.has(row.id))invalid();
  seen.add(row.id);
  const type=row.id.split(':')[0];
  if(!commands.has(type)){newer=true;continue}
  if(!string(row.title)||!string(row.label)||!string(row.version)||!Array.isArray(row.actions))invalid();
  if(type!=='task'&&!instant(row.startAt))invalid();
  if(type==='move'&&!instant(row.due))invalid();
  for(const k of ['startAt','endAt','due','proposedEnd'])if(row[k]!=null&&!instant(row[k]))invalid();
  if(row.location!=null&&typeof row.location!=='string')invalid();
  const knownState=row.state==null||['OPEN','YES','NO','MAYBE'].includes(row.state);
  const actions=[...new Set(row.actions.filter(key=>supported(row,key)))];
  if(actions.length!==row.actions.length||!knownState)newer=true;
  items.push({...row,state:knownState?row.state:undefined,actions:knownState&&!row.ambiguous?actions:[]});
 }
 return {items,newer}
}
module.exports={readWork,supported};
