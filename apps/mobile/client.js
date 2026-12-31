const {readWork,supported}=require('./contract');
const origin='https://stage.sportclubevo.com';
const apiError=(code)=>Object.assign(new Error('SCE '+code),{code});
function identity(session){
 const u=session?.user;
 if(typeof u?.id!=='string'||!u.id.trim() || u.isImpersonating || (u.actorUserId && u.actorUserId!==u.id) || (u.effectiveUserId && u.effectiveUserId!==u.id))throw apiError(401);
 const matches=Array.isArray(u.availableTenants)?u.availableTenants.filter(t=>t?.id===u.activeTenantId):[];
 if(matches.length!==1)throw apiError(403);
 const club=matches[0];
 if(![club?.id,club?.name,u.activeMembershipId].every(value=>typeof value==='string'&&value.trim()) ||
    typeof club.key!=='string' || !/^[a-zA-Z0-9_-]+$/.test(club.key))throw apiError(403);
 return {id:u.id,first:u.firstName||'',membership:u.activeMembershipId,club};
}
// Capture primitive values before yielding to transport. A caller can reuse
// its objects while the session read is pending.
function snapshotScope(user){
 if(!user?.club)throw apiError(409);
 return {id:user.id,membership:user.membership,club:{id:user.club.id,key:user.club.key}};
}
function assertScope(live,expected){
 if(!expected?.club||live.id!==expected.id||live.membership!==expected.membership||
    live.club.id!==expected.club.id||live.club.key!==expected.club.key)throw apiError(409);
}
// Legacy responses may omit these fields. Any explicit scope must agree
// with the session, even if the surrounding envelope already matched.
function conflicts(record,key,expected){
 return record?.[key]!==undefined && record[key]!==expected;
}
function clubLogo(value){
 if(typeof value!=='string'||/[\\\s]/.test(value))return null;
 const path=value.startsWith(origin+'/')?value.slice(origin.length):value;
 return /^\/(?!\/).+/.test(path)?origin+path:null;
}
function validColor(value){
 return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
}
function palette(color){
 const bg=validColor(color)?color:'#184885';
 const values=bg.slice(1).match(/../g).map(h=>parseInt(h,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return {bg,fg:values[0]*0.2126+values[1]*0.7152+values[2]*0.0722>0.179?'#000000':'#ffffff'};
}
function validApproval(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value))return false;
 const day=value.slice(0,10);
 return Number.isFinite(Date.parse(value))&&new Date(day).toISOString().slice(0,10)===day;
}
// A calendar date has no time zone. Avoid shifting it to the previous day
// when a device is west of UTC. Instants still use the device's local time.
function approvalLabel(value){
 if(!validApproval(value))return '';
 return new Date(value).toLocaleDateString('de-CH',value.length===10?{timeZone:'UTC'}:undefined);
}
function client(transport=fetch){
 async function request(path,form,json){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await transport(origin+path,{credentials:'include',signal:controller.signal,redirect:'error',
    method:form||json?'POST':'GET',headers:{Accept:'application/json','Cache-Control':'no-store',
    ...(json?{'Content-Type':'application/json','X-SCE-Mobile':'1'}:{}),...(form?{'Content-Type':'application/x-www-form-urlencoded','X-Auth-Return-Redirect':'1'}:{})},
    ...(json?{body:JSON.stringify(json)}:{}),...(form?{body:Object.entries(form).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&')}:{})});
   if(response.url && !response.url.startsWith(origin+'/'))throw apiError(502);
   if(!response.ok)throw apiError(response.status);
   return await response.json();
  }finally{clearTimeout(timer)}
 }
 async function post(action,fields={}){
  const {csrfToken}=await request('/api/auth/csrf');
  if(!csrfToken)throw apiError(401);
  const result=await request('/api/auth/'+action,{...fields,csrfToken,callbackUrl:origin+'/'});
  if(!result?.url || /[?&]error=/.test(result.url))throw apiError(401);
 }
 const session=()=>request('/api/auth/session');
 async function load(email,expected){
  const pinned=expected===undefined?null:snapshotScope(expected);
  const raw=await session(), user=identity(raw), club=user.club;
  if(pinned){assertScope(user,pinned);assertScope(user,expected)}
  if(email && raw.user.email?.toLowerCase()!==email.toLowerCase())throw apiError(401);
  const base='/api/public/'+encodeURIComponent(club.key)+'/website/';
  async function publicData(path){
   const x=await request(base+path);
   if(x?.tenant?.key!==club.key||conflicts(x.tenant,'id',club.id)||conflicts(x.tenant,'tenantId',club.id))throw apiError(409);
   return x.data;
  }
  async function branding(){
   try{
    const data=await request('/api/mobile/club');
    if(data?.id!==club.id || conflicts(data,'tenantId',club.id) || data.key!==club.key || data.membership!==user.membership || data.userId!==user.id)throw apiError(409);
    return data;
   }catch(e){
    if(e.code!==404)return Promise.reject(e);
    const theme=await publicData('design-system').catch(e=>{if([403,404].includes(e.code))return null;throw e});
    const colors=theme?.designSystem?.colors;
    return {primaryColor:colors?.primary,secondaryColor:colors?.secondary};
   }
  }
  const [brand,work]=await Promise.all([branding(),request('/api/mobile/work')]);
  if(work?.tenantId!==club.id||work.userId!==user.id||work.membership!==user.membership||!Array.isArray(work.items))throw apiError(409);
  if(work.items.some(row=>conflicts(row,'tenantId',club.id)))throw apiError(409);
  const {items,newer}=readWork(work);
  const capabilities=work.capabilities;
  if(capabilities!==undefined&&(!capabilities||typeof capabilities.commands!=='boolean'||typeof capabilities.guardianSchedule!=='boolean'||typeof capabilities.readOnlyTasks!=='boolean'))throw apiError(502);
  if(capabilities?.commands===false&&items.some(x=>x.actions.length))throw apiError(502);
  if(capabilities?.guardianSchedule===false&&items.some(x=>x.id.startsWith('reply:')&&!x.id.endsWith(':self')))throw apiError(409);
  const last=identity(await session());
  assertScope(last,user);
  if(pinned){assertScope(last,pinned);assertScope(last,expected)}
  const theme=palette(brand.primaryColor);
  const accent=validColor(brand.secondaryColor)?brand.secondaryColor:theme.bg;
  return {user,newer,timezone:work.timezone,logo:clubLogo(brand.logoUrl),theme,accent,capabilities,
   readOnlyTasks:capabilities?.readOnlyTasks===true?items.filter(x=>x.id.startsWith('task:')&&!x.actions.length):[],
   events:items.filter(x=>x.startAt&&!x.id.startsWith('move:')).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt)),
   inbox:items.filter(x=>x.actions.length&&(x.state==null||x.state==='OPEN')).sort((a,b)=>(a.due||a.startAt||'z').localeCompare(b.due||b.startAt||'z')),
   count:items.filter(x=>x.actions.length&&(!x.state||x.state==='OPEN')).length};
 }
 return {load,async privacy(user){
  const id=user?.id,membership=user?.membership,tenantId=user?.club?.id,key=user?.club?.key;
  if(![id,membership,tenantId,key].every(v=>typeof v==='string'&&v.trim())||!/^[a-zA-Z0-9_-]+$/.test(key))throw apiError(409);
  const result=await request('/api/mobile/privacy');
  if(result?.tenantId!==tenantId||result.userId!==id||result.membership!==membership)throw apiError(409);
  const n=result.notice;
  if(n!==null&&(!n||![n.controller,n.privacyNotice,n.authorityNotice,n.withdrawal].every(t=>typeof t==='string'&&t.trim())||!validApproval(n.approvedAt)))throw apiError(502);
  // A matching response can still be stale after a sign-out or club switch.
  const live=identity(await session());
  const matches=actor=>actor?.id===id&&actor.membership===membership&&actor.club?.id===tenantId&&actor.club.key===key;
  if(!matches(live)||!matches(user))throw apiError(409);
  return n;
 },async act(user,item,action,note){
  if(!supported(item,action)||item.ambiguous||!Array.isArray(item.actions)||!item.actions.includes(action))throw apiError(403);
  const {id,version}=item;
  const pinned=snapshotScope(user);
  const live=identity(await session());
  assertScope(live,pinned);
  assertScope(live,user);
  if(typeof version!=='string'||!version.trim())throw apiError(403);
  if(item.id!==id||item.version!==version||item.ambiguous||
     !Array.isArray(item.actions)||!item.actions.includes(action))throw apiError(409);
  const result=await request('/api/mobile/work',null,{
   id,action,version,tenantId:pinned.club.id,userId:pinned.id,membership:pinned.membership,
   ...(action==='COMMENT'?{note}:{}),
  });
  // A write may have reached the server. Surface an uncertain outcome and
  // let the existing refresh reconcile it without resending the command.
  if(result?.ok!==true || conflicts(result,'tenantId',pinned.club.id) ||
     conflicts(result,'userId',pinned.id) || conflicts(result,'membership',pinned.membership))throw apiError(409);
 },async login(email,password){email=email.trim();await post('callback/credentials',{email,password});return load(email)},
 async logout(){await post('signout');if((await session())?.user)throw apiError(409)}};
}
module.exports={client,palette,identity,approvalLabel};
