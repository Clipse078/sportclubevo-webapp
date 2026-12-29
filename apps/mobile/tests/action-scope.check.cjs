const test=require('node:test'),assert=require('node:assert/strict');
const {client,identity}=require('../client');

const club={id:'club',key:'red',name:'Red'};
const session={id:'member',activeTenantId:'club',activeMembershipId:'season',availableTenants:[club]};
const original=identity({user:session});
const card={id:'reply:TRAINING:event:child',actions:['YES'],version:'v1'};

function fixture(sessions){
 const calls=[];
 const api=client(async(url,init)=>{
  const path=new URL(url).pathname;
  calls.push([init.method,path]);
  const user=sessions[0];
  const active=user.availableTenants[0];
  const scope={userId:user.id,tenantId:active.id,membership:user.activeMembershipId};
  let body;
  if(path==='/api/auth/session'){
   body={user};
   if(sessions.length>1)sessions.shift();
  }else if(path==='/api/mobile/club')body={...active,...scope};
  else if(path==='/api/mobile/work')body=init.method==='POST'?{ok:true}:{...scope,items:[]};
  else throw Error(path);
  return {ok:true,url,json:async()=>body};
 });
 return {api,calls};
}

for(const [field,changed] of [
 ['user',{...session,id:'another'}],
 ['membership',{...session,activeMembershipId:'replacement'}],
 ['club',{...session,activeTenantId:'other',availableTenants:[{...club,id:'other'}]}],
 ['club key',{...session,availableTenants:[{...club,key:'blue'}]}],
]){
 test('action refresh rejects changed '+field+' before requesting work',async()=>{
  const {api,calls}=fixture([session,changed]);
  await api.act(original,card,'YES');
  await assert.rejects(api.load(undefined,original),{code:409});
  assert.deepEqual(calls,[['GET','/api/auth/session'],['POST','/api/mobile/work'],['GET','/api/auth/session']]);
 });
 test('changed '+field+' prevents submission',async()=>{
  const {api,calls}=fixture([changed]);
  await assert.rejects(api.act(original,card,'YES'),{code:409});
  assert.deepEqual(calls,[['GET','/api/auth/session']]);
 });
}

test('same identity can refresh after a confirmed action',async()=>{
 const {api,calls}=fixture([session]);
 await api.act(original,card,'YES');
 assert.equal((await api.load(undefined,original)).user.id,original.id);
 assert.equal(calls.filter(([method])=>method==='POST').length,1);
});
test('unversioned and ambiguous cards cannot submit commands',async()=>{
 for(const patch of [{version:''},{version:null},{ambiguous:true},{actions:'YES'}]){
  const {api,calls}=fixture([session]);
  await assert.rejects(api.act(original,{...card,...patch},'YES'),{code:403});
  assert.equal(calls.some(([method])=>method==='POST'),false);
 }
});

test('malformed identity fields cannot form a session scope',()=>{
 for(const patch of [{id:' '},{activeMembershipId:' '},{availableTenants:[{...club,key:undefined}]},
   {availableTenants:[{...club,key:null}]},{availableTenants:[{...club,key:123}]}]){
  assert.throws(()=>identity({user:{...session,...patch}}));
 }
});

for(const [field,change] of [
 ['card id',(_,item)=>{item.id='reply:TRAINING:replacement:child'}],
 ['card revision',(_,item)=>{item.version='v2'}],
 ['available actions',(_,item)=>{item.actions=[]}],
 ['ambiguous card',(_,item)=>{item.ambiguous=true}],
 ['account',(user,_,next)=>{user.id=next.id='second'}],
 ['membership',(user,_,next)=>{user.membership=next.activeMembershipId='replacement'}],
 ['club',(user,_,next)=>{user.club.id=next.activeTenantId=next.availableTenants[0].id='other'}],
 ['club key',(user,_,next)=>{user.club.key=next.availableTenants[0].key='renamed'}],
]){
 test('rejects a changed '+field+' during the session read',async()=>{
  const user={...original,club:{...club}},item={...card},next={...session,availableTenants:[{...club}]};
  const posts=[];
  const api=client(async(url,init)=>{
   if(init.method==='POST')posts.push(JSON.parse(init.body));
   else change(user,item,next);
   return {ok:true,url,json:async()=>init.method==='POST'?{ok:true}:{user:next}};
  });
  await assert.rejects(api.act(user,item,'YES'),{code:409});
  assert.deepEqual(posts,[]);
 });
}

test('refresh remains bound to the initiating membership while the session is pending',async()=>{
 const expected={...original,club:{...club}},calls=[];
 const api=client(async(url,init)=>{
  calls.push(init.method);
  expected.membership='replacement';
  return {ok:true,url,json:async()=>({user:{...session,activeMembershipId:'replacement'}})};
 });
 await assert.rejects(api.load(undefined,expected),{code:409});
 assert.deepEqual(calls,['GET']);
});

test('only one unambiguous active club record can supply the session identity',()=>{
 for(const availableTenants of [[club,{...club,key:'second'}],null,[],{id:club.id}]){
  assert.throws(()=>identity({user:{...session,availableTenants}}),{code:403});
 }
});

test('an unchanged versioned comment posts the confirmed identity and revision exactly once',async()=>{
 const bodies=[];
 const api=client(async(url,init)=>{
  if(init.method==='POST')bodies.push(JSON.parse(init.body));
  return {ok:true,url,json:async()=>init.method==='POST'?{ok:true}:{user:session}};
 });
 await api.act(original,{id:'task:one',version:'rev1',actions:['COMMENT']},'COMMENT','Hinweis');
 assert.deepEqual(bodies,[{
  id:'task:one',action:'COMMENT',version:'rev1',tenantId:'club',userId:'member',membership:'season',note:'Hinweis',
 }]);
});

test('a late caller scope change withholds an otherwise valid response',async()=>{
 const expected={...original,club:{...club}};
 const api=client(async(url)=>{
  const path=new URL(url).pathname;
  const scope={userId:session.id,tenantId:club.id,membership:session.activeMembershipId};
  if(path==='/api/mobile/work')expected.club.key='renamed';
  const data=path==='/api/auth/session'?{user:session}:path==='/api/mobile/club'?{...club,...scope}:{...scope,items:[]};
  return {ok:true,url,json:async()=>data};
 });
 await assert.rejects(api.load(undefined,expected),{code:409});
});
