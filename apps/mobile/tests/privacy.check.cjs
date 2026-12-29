const test=require('node:test'),assert=require('node:assert/strict');
const {client,approvalLabel}=require('../client');
const user={id:'u',membership:'m',club:{id:'t',key:'first',name:'First'}};
const payload={tenantId:'t',membership:'m',userId:'u',notice:{controller:'Club',privacyNotice:'Text',authorityNotice:'Authority',withdrawal:'Contact',approvedAt:'2026-12-28'}};
const live={id:user.id,activeTenantId:user.club.id,activeMembershipId:user.membership,availableTenants:[user.club]};
const mock=(value,session={user:live})=>client(async(url,options)=>{
 assert.equal(options.method,'GET');
 assert.equal(options.headers['Cache-Control'],'no-store');
 if(url==='https://stage.sportclubevo.com/api/auth/session')return {ok:true,url,json:async()=>session};
 assert.equal(url,'https://stage.sportclubevo.com/api/mobile/privacy');
 return {ok:true,url,json:async()=>value}
});
test('read only, no cached club notice',async()=>{
 const data=structuredClone(payload),api=mock(data);
 assert.equal((await api.privacy(user)).privacyNotice,'Text');
 data.notice={...data.notice,privacyNotice:'Revision'};
 assert.equal((await api.privacy(user)).privacyNotice,'Revision')
});
for(const key of ['tenantId','userId','membership'])test('reject changed '+key,async()=>{
 await assert.rejects(mock({...payload,[key]:'other'}).privacy(user),{code:409})
});
test('missing notice remains unavailable',async()=>assert.equal(await mock({...payload,notice:null}).privacy(user),null));
test('malformed response',async()=>assert.rejects(mock({...payload,notice:{}}).privacy(user),{code:502}));

test('incomplete local identity prevents any request',async()=>{
 let requests=0;
 const api=client(async()=>{requests++});
 for(const partial of [null,{}, {...user,id:''},{...user,club:null},{...user,club:{id:'t'}},{...user,club:{...user.club,key:'../bad'}},{...user,membership:' '}])
  await assert.rejects(api.privacy(partial),{code:409});
 assert.equal(requests,0);
});
test('reject invalid approval dates even if the JS parser normalizes them',async()=>{
 for(const approvedAt of [0,['2026-12-28'],'2026-02-29','2026-04-31','12/28/2026','2026-12-28T24:00:00Z','2026-12-28T10:00:00'])
  await assert.rejects(mock({...payload,notice:{...payload.notice,approvedAt}}).privacy(user),{code:502});
});
test('accept leap days and timestamps with explicit zones',async()=>{
 for(const approvedAt of ['2024-02-29','2026-12-28T00:00:00.000Z','2026-12-28T00:30:00+01:00'])
  assert.equal((await mock({...payload,notice:{...payload.notice,approvedAt}}).privacy(user)).approvedAt,approvedAt);
});

for(const [name,patch,code] of [
 ['account',{id:'second'},409],
 ['membership',{activeMembershipId:'second'},409],
 ['club',{activeTenantId:'second',availableTenants:[{...user.club,id:'second'}]},409],
 ['club key',{availableTenants:[{...user.club,key:'second'}]},409],
 ['impersonation',{isImpersonating:true},401],
 ['substituted actor',{actorUserId:'other'},401],
 ['substituted effective user',{effectiveUserId:'other'},401],
])test('withholds a notice after a change of '+name,async()=>{
 await assert.rejects(mock(payload,{user:{...live,...patch}}).privacy(user),{code});
});
test('sign-out invalidates both a notice and an empty response',async()=>{
 for(const notice of [payload.notice,null])
  await assert.rejects(mock({...payload,notice},null).privacy(user),{code:401});
});
test('the session check follows the notice and fails closed while offline',async()=>{
 const urls=[];
 const api=client(async url=>{
  urls.push(url);
  if(url.endsWith('/session'))throw new Error('Offline');
  return {ok:true,url,json:async()=>payload};
 });
 await assert.rejects(api.privacy(user),/Offline/);
 assert.deepEqual(urls,['https://stage.sportclubevo.com/api/mobile/privacy','https://stage.sportclubevo.com/api/auth/session']);
});
test('changing the caller identity while waiting cannot retarget an earlier read',async()=>{
 const current=structuredClone(user);
 const api=client(async url=>{
  if(url.endsWith('/session'))current.club.key='changed';
  return {ok:true,url,json:async()=>url.endsWith('/session')?{user:live}:payload};
 });
 await assert.rejects(api.privacy(current),{code:409});
});
test('date-only notices retain their calendar day and timestamps retain their instant',()=>{
 assert.equal(approvalLabel('2024-02-29'),new Date('2024-02-29').toLocaleDateString('de-CH',{timeZone:'UTC'}));
 const instant='2026-12-29T00:30:00+01:00';
 assert.equal(approvalLabel(instant),new Date(instant).toLocaleDateString('de-CH'));
 assert.equal(approvalLabel('2026-02-29'),'');
});
