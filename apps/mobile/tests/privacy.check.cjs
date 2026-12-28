const test=require('node:test'),assert=require('node:assert/strict');
const {client}=require('../client');
const user={id:'u',membership:'m',club:{id:'t'}};
const payload={tenantId:'t',membership:'m',userId:'u',notice:{controller:'Club',privacyNotice:'Text',authorityNotice:'Authority',withdrawal:'Contact',approvedAt:'2026-12-28'}};
const mock=value=>client(async(url,options)=>{
 assert.equal(options.method,'GET');assert.equal(url,'https://stage.sportclubevo.com/api/mobile/privacy');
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
 for(const partial of [null,{}, {...user,id:''},{...user,club:null},{...user,membership:' '}])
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
