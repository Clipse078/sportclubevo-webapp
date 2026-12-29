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
