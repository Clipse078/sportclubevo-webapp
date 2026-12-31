const test=require('node:test'),assert=require('node:assert/strict');
const {client,identity,palette}=require('../client');
const club={id:'t1',key:'red',name:'Red Club'};
const user={id:'u1',email:'m@example.org',firstName:'M',activeTenantId:'t1',activeMembershipId:'a',availableTenants:[club]};
const member={...club,userId:'u1',membership:'a',primaryColor:'#cc0000',logoUrl:'/logo.png'};
function fixture(options={}){
 let calls=[],sessions=0;
 const api=client(async(url,init)=>{
  assert.equal(new URL(url).origin,'https://stage.sportclubevo.com');
  assert.equal(init.credentials,'include');
  const path=new URL(url).pathname;calls.push([path,init.body]);
  let body,status=200;
  switch(path){
   case '/api/auth/csrf':body={csrfToken:'test&token'};break;
   case '/api/auth/callback/credentials':
   case '/api/auth/signout':body={url:options.bad?'/login?error=CredentialsSignin':'/'};break;
   case '/api/auth/session':body=options.out?null:{user:sessions++&&options.changed?{...user,id:'other'}:user};break;
   case '/api/mobile/club':body=options.brand||member;status=options.status||200;break;
   case '/api/public/red/website/design-system':body={tenant:club,data:{designSystem:{colors:{primary:'#aa33cc'}}}};break;
   case '/api/public/red/website/events':body={tenant:options.wrong?{key:'blue'}:club,data:{events:[]}};break;
   case '/api/mobile/work':body={tenantId:options.wrong?'other':'t1',userId:'u1',membership:'a',items:[],...options.work};break;
   default:throw Error(path)
  }
  return {ok:status===200,status,json:async()=>body,url}
 });
 return {api,calls}
}
test('credentials with CSRF and special characters',async()=>{
 const {api,calls}=fixture(),result=await api.login(user.email,'a& +ä');
 assert.equal(new URLSearchParams(calls[1][1]).get('password'),'a& +ä');
 assert.equal(new URLSearchParams(calls[1][1]).get('csrfToken'),'test&token');
 assert.equal(result.logo,'https://stage.sportclubevo.com/logo.png');
 assert.equal(result.theme.bg,'#cc0000')
});
test('reject failed sign-in even with stale session',async()=>assert.rejects(fixture({bad:true}).api.login(user.email,'x'),{code:401}));
test('reject stale user',async()=>assert.rejects(fixture().api.login('other@example.org','x'),{code:401}));
test('no session',async()=>assert.rejects(fixture({out:true}).api.load(),{code:401}));
test('no membership',()=>assert.throws(()=>identity({user:{...user,activeMembershipId:null}})));
test('no impersonation',()=>assert.throws(()=>identity({user:{...user,isImpersonating:true}})));
test('no substituted actor even with no impersonation flag',()=>assert.throws(()=>identity({user:{...user,actorUserId:'other'}}),{code:401}));
test('no substituted effective user even with no impersonation flag',()=>assert.throws(()=>identity({user:{...user,effectiveUserId:'other'}}),{code:401}));
test('no forged club slug',()=>assert.throws(()=>identity({user:{...user,availableTenants:[{...club,key:'../blue'}]}})));
test('member route unavailable',async()=>assert.equal((await fixture({status:404}).api.load()).theme.bg,'#aa33cc'));
test('no fallback after denied membership',async()=>assert.rejects(fixture({status:403}).api.load(),{code:403}));
test('cross tenant feed',async()=>assert.rejects(fixture({wrong:true}).api.load(),{code:409}));
test('cross tenant branding',async()=>assert.rejects(fixture({brand:{...member,id:'other'}}).api.load(),{code:409}));
test('changed session',async()=>assert.rejects(fixture({changed:true}).api.load(),{code:409}));
test('external logo not requested',async()=>assert.equal((await fixture({brand:{...member,logoUrl:'https://example.org/icon'}}).api.load()).logo,null));
test('readable colours',()=>{assert.equal(palette('#ffffff').fg,'#000000');assert.equal(palette('#000000').fg,'#ffffff')});
test('signout rechecks session',async()=>assert.rejects(fixture().api.logout(),{code:409}));
test('signout complete',async()=>fixture({out:true}).api.logout());

test('no club-wide event or notification fallback',async()=>{
 const {api,calls}=fixture();await api.load();
 assert.equal(calls.some(([p])=>p.includes('/events')||p.includes('/notifications')),false);
 assert.ok(calls.some(([p])=>p==='/api/mobile/work'))
});
test('unsupported action blocked before network',async()=>{
 let sent=false;
 await assert.rejects(client(async()=>{sent=true}).act(identity({user}),{actions:['YES']},'APPROVED'),{code:403});
 assert.equal(sent,false)
});
test('session change blocks write',async()=>{
 const {api,calls}=fixture();
 await assert.rejects(api.act({...identity({user}),membership:'old'},{id:'reply:TRAINING:id:p',actions:['YES']},'YES'),{code:409});
 assert.equal(calls.length,1)
});
test('sends only a versioned command, no note on participation',async()=>{
 let sent;
 const api=client(async(url,init)=>{
  if(init.method==='POST'){
   assert.equal(init.headers['X-SCE-Mobile'],'1');sent=JSON.parse(init.body)
  }
  return {ok:true,url,json:async()=>init.method==='POST'?{ok:true}:{user}}
 });
 await api.act(identity({user}),{id:'reply:TRAINING:id:p',version:'v',actions:['YES']},'YES','private draft');
 assert.deepEqual(sent,{id:'reply:TRAINING:id:p',version:'v',action:'YES',membership:'a',tenantId:'t1',userId:'u1'})
});
test('missing scoped route fails closed',async()=>{
 const api=client(async(url)=>({ok:!url.endsWith('/work'),status:404,url,json:async()=>url.endsWith('session')?{user}:member}));
 await assert.rejects(api.load(),{code:404})
});

const readOnlyCapabilities={guardianSchedule:false,commands:false,readOnlyTasks:true};
const selfEvent={id:'reply:TRAINING:e:self',title:'Training',label:'Ich · Team',version:'v',startAt:'2027-01-03T10:00:00Z',actions:[]};
const ownTask={id:'task:t',title:'Eigene Aufgabe',label:'Meine Aufgabe',version:'v',state:'OPEN',actions:[]};
test('connected read-only contract displays own schedule and personal tasks without action count',async()=>{
 const data=await fixture({work:{capabilities:readOnlyCapabilities,items:[selfEvent,ownTask]}}).api.load();
 assert.deepEqual(data.capabilities,readOnlyCapabilities);assert.equal(data.events.length,1);
 assert.deepEqual(data.readOnlyTasks.map(x=>x.id),['task:t']);assert.equal(data.inbox.length,0);assert.equal(data.count,0);
});
test('read-only contract refuses accidental command or child projections',async()=>{
 await assert.rejects(fixture({work:{capabilities:readOnlyCapabilities,items:[{...selfEvent,actions:['YES']}]}}).api.load(),{code:502});
 await assert.rejects(fixture({work:{capabilities:readOnlyCapabilities,items:[{...selfEvent,id:'reply:TRAINING:e:child'}]}}).api.load(),{code:409});
});
test('read-only contract refuses malformed capability negotiation',async()=>{
 await assert.rejects(fixture({work:{capabilities:{commands:false},items:[selfEvent]}}).api.load(),{code:502});
});
