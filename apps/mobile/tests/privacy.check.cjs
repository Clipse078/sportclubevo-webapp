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
