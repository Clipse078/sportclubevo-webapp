const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{stripTypeScriptTypes}=require('node:module');
const serverRoot=process.env.SCE_MOBILE_SERVER_ROOT||path.resolve(__dirname,'../../..');
const source=name=>fs.readFileSync(path.join(serverRoot,'app/api/mobile',name,'route.ts'),'utf8');
const route=stripTypeScriptTypes(source('work')).replace(/import .*?from .*?;/g,'').replaceAll('export async','async');
function setup(opts={}){
 const user={id:'actor',activeMembershipId:'member',activeTenantId:'club',...opts.user},writes=[];
 let membershipChecks=0;
 const ctx={tenantId:opts.contextClub||'club',userId:opts.contextUser||'actor',permissionKeys:opts.permissions||[]};
 const start=new Date(opts.start||Date.now()+4*86400000),deadline=new Date(Date.now()+86400000);
 const slot=(id,teamSeasonId)=>({id,teamSeasonId,sessionAllocations:opts.session,trainingSeries:{teamSeasonId,title:id,allocations:opts.series},teamSeason:{displayName:teamSeasonId},updatedAt:new Date(0),startAt:start,endAt:start,participationResponseDueAt:id==='family'?deadline:null});
 const rows=[slot('family','A'),slot('staff','B'),slot('other','C')];
 const prisma={
 tenantMembership:{findFirst:async({where})=>where.tenantId==='club'&&where.userId==='actor'&&where.id==='member'&&where.isActive&&!opts.revoked&&(!opts.revokedDuring||++membershipChecks===1)?{id:'member'}:null},
 person:{findFirst:async()=>({id:'p',firstName:'Parent'})},
 orgUnitMembership:{findMany:async()=>opts.org?[{orgUnitId:'unitB',seasonId:null}]:[]},
 guardianRelationship:{findMany:async({where})=>opts.parent&&where.guardianPersonId==='p'&&where.tenantId==='club'?[{childPerson:{id:'child',firstName:'Sam',lastName:'Meier'}},...(opts.twin?[{childPerson:{id:'child2',firstName:'Sam',lastName:opts.twin}}]:[])]:[]},
 playerSquadMember:{findMany:async({where})=>where.personId.in.includes('child')&&where.status==='ACTIVE'&&where.teamSeason.season.isActive?where.personId.in.filter(id=>id.startsWith('child')).map(personId=>({personId,teamSeasonId:'A'})):[]},
 trainerTeamMember:{findMany:async({where})=>opts.trainer&&where.status==='ACTIVE'&&where.personId==='p'?[{teamSeasonId:'B'}]:[]},
 teamSeasonOrgUnit:{findMany:async({where})=>where.orgUnitId.in.includes('unitB')?[{orgUnitId:'unitB',teamSeasonId:'B',teamSeason:{seasonId:'s'}}]:[]},
 trainingSession:{findMany:async({where})=>(opts.queries?.push("calendar"),rows).filter(x=>where.tenantId==='club'&&where.teamSeasonId.in.includes(x.teamSeasonId)&&where.trainingSeries.planningStage==='PUBLISHED')},
 event:{findMany:async()=>[]},participationResponse:{findMany:async()=>[]},
 trainingMoveRequest:{findMany:async()=>[{sessionId:'staff',id:'m1',originalStart:start,originalEnd:start,targetStart:start,targetEnd:new Date(start.getTime()+(opts.minutes??90)*60000),sessionVersion:new Date(opts.stale?1:0),requestedAt:new Date(0),requesterId:'another'}]},
 task:{findMany:async query=>{
  opts.queries?.push(query);
  return ['allowed','outside'].filter(id=>!query.where.id||query.where.id===id).map(id=>({status:opts.taskStatus||'OPEN',tenantId:'club',assignees:opts.unassigned?[]:[{userId:'actor'}],id,title:id,orgUnitId:id==='allowed'?'unitB':'unitC',updatedAt:new Date(0)}))
 }}
 };
 const mocks={prisma,auth:async()=>opts.signedOut?null:{user},buildTaskServiceContextForActor:async()=>ctx,
 coordinator:async()=>!!opts.review,assertActorCanRespondForPerson:async()=>{if(opts.block)throw Error();return {source:'PARENT'}},
 toParticipationEventRef:x=>x,respondToParticipation:async(t,u,v)=>writes.push(v),
 updateTrainingSessionParticipationRequestConfig:async(t,id)=>writes.push(id),decideMove:async(t,u,id,action)=>writes.push(action),
 buildTaskReadWhere:()=>({tenantId:'club'}),canReadTask:()=>!opts.denyTask,
 completeTask:async(ctx,id)=>writes.push(id),createTaskComment:async(ctx,id,body)=>writes.push(body)};
 const {GET,POST}=new Function(...Object.keys(mocks),route+';return {GET,POST}')( ...Object.values(mocks));
 return {writes,GET,POST,items:async()=>{const res=await GET();assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);return (await res.json()).items},
 submit:(item,action,more={})=>POST(new Request('https://stage.sportclubevo.com/api/mobile/work',{method:'POST',headers:{'content-type':'application/json','x-sce-mobile':'1'},body:JSON.stringify({...item,action,tenantId:'club',userId:'actor',membership:'member',...more})}))};
}
const dual={parent:true,trainer:true,permissions:['trainings.manage']};
test('signed out',async()=>assert.equal((await setup({signedOut:true}).GET()).status,401));
test('inactive membership',async()=>assert.equal((await setup({revoked:true}).GET()).status,403));
test('impersonation',async()=>assert.equal((await setup({user:{isImpersonating:true}}).GET()).status,403));
test('parent sees linked child only',async()=>assert.deepEqual((await setup({parent:true}).items()).map(x=>x.label),['Sam · A']));
test('safeguarding restriction',async()=>assert.deepEqual(await setup({parent:true,block:true}).items(),[]));
test('trainer only gets allocated team',async()=>assert.deepEqual((await setup({...dual,parent:false}).items()).map(x=>x.title),['staff']));
test('permission alone is insufficient',async()=>assert.deepEqual(await setup({permissions:dual.permissions}).items(),[]));
test('parent and trainer capabilities never combine',async()=>{
 const app=setup(dual),items=await app.items();assert.equal(items.length,2);
 const a=items.find(x=>x.title==='family'),b=items.find(x=>x.title==='staff');
 assert.equal((await app.submit(a,'REQUEST')).status,403);
 assert.equal((await app.submit(b,'YES')).status,403);
 assert.equal((await app.submit({...b,id:'coach:TRAINING:other'},'REQUEST')).status,403);
 assert.deepEqual(app.writes,[]);
 assert.equal((await app.submit(a,'YES',{personId:'someone'})).status,200);
 assert.equal(app.writes[0].personId,'child');
 assert.equal((await app.submit(b,'REQUEST')).status,200);assert.equal(app.writes[1],'staff')
});
test('removed guardian cannot use old card',async()=>{
 const [item]=await setup({parent:true}).items(),fresh=setup();
 assert.equal((await fresh.submit(item,'YES')).status,403);assert.equal(fresh.writes.length,0)
});
test('stale or switched session cannot write',async()=>{
 const app=setup({parent:true}),[item]=await app.items();
 assert.equal((await app.submit(item,'NO',{version:'old'})).status,409);
 assert.equal((await app.submit(item,'NO',{membership:'other'})).status,403);
 assert.deepEqual(app.writes,[])
});
test('coordinator needs permission, assignment and org; no calendar inheritance',async()=>{
 const opts={review:true,org:true,permissions:['planning.allocations.manage']};
 for(const del of ['org','review','permissions'])assert.deepEqual(await setup({...opts,[del]:undefined}).items(),[]);
 const app=setup(opts),items=await app.items();assert.deepEqual(items.map(x=>x.id),['move:m1']);
 assert.equal((await app.submit(items[0],'APPROVED')).status,200);assert.deepEqual(app.writes,['APPROVED'])
});
test('equipment work only for linked unit',async()=>{
 const app=setup({permissions:['tasks.view'],org:true}),items=await app.items();
 assert.deepEqual(items.map(x=>x.id),['task:allowed']);
 assert.equal((await app.submit(items[0],'COMMENT',{note:'  Received  '})).status,200);
 assert.equal((await app.submit(items[0],'DONE')).status,200);
 assert.deepEqual(app.writes,['Received','allowed'])
});
test('venue overrides match allocation group and exclude changing rooms',async()=>{
 const v=(name,type)=>({facilityResource:{name,type,facility:{name:'Sportzentrum'}}});
 const app=setup({parent:true,session:[v('B','HALF_PITCH')],series:[v('A','FULL_PITCH'),v('Private','DRESSING_ROOM'),v('Halle','OTHER')]});
 const [item]=await app.items();assert.equal(item.location,'Sportzentrum · B, Sportzentrum · Halle')
});

test('stale move cannot be approved',async()=>{
 const app=setup({review:true,org:true,permissions:['planning.allocations.manage'],stale:true});
 const [item]=await app.items();assert.deepEqual(item.actions,['REJECTED']);
 assert.equal((await app.submit(item,'APPROVED')).status,403);
 assert.deepEqual(app.writes,[]);
});
test('changed end time requires fresh confirmation',async()=>{
 const opts={start:Date.now()+86400000,review:true,org:true,permissions:['planning.allocations.manage']};
 const [item]=await setup(opts).items();
 const changed=setup({...opts,minutes:120});
 assert.equal((await changed.submit(item,'APPROVED')).status,409);
 assert.deepEqual(changed.writes,[]);
});
test('completed equipment task no longer actionable',async()=>{
 const opts={permissions:['tasks.view'],org:true};
 const [item]=await setup(opts).items();
 const changed=setup({...opts,taskStatus:'DONE'});
 assert.equal((await changed.submit(item,'COMMENT',{note:'test'})).status,403);assert.deepEqual(changed.writes,[]);
});
test('same given name in one team adds the surname only as needed',async()=>{
 const app=setup({parent:true,twin:'Roth'}),items=await app.items();
 assert.deepEqual(items.map(x=>x.label),['Sam Meier · A','Sam Roth · A']);
 assert.equal((await app.submit(items[1],'YES')).status,200);
 assert.equal(app.writes[0].personId,'child2')
});
test('indistinguishable names block response on the server',async()=>{
 const app=setup({parent:true,twin:' MEIER '}),items=await app.items();
 assert.ok(items.every(x=>x.ambiguous&&!x.actions.length));
 assert.equal((await app.submit(items[0],'YES')).status,403);
 assert.equal(app.writes.length,0);
});
test('one scoped task query, no schedule read on task commands',async()=>{
 const queries=[],app=setup({permissions:['tasks.view'],org:true,queries});
 const [task]=await app.items();assert.equal(queries.length,2);queries.length=0;
 assert.equal((await app.submit(task,'DONE')).status,200);
 assert.equal(queries.length,1);
 const [request]=queries;
 assert.equal(request.where.id,'allowed');
 assert.deepEqual(request.where.AND,[{tenantId:'club'}]);
 assert.deepEqual(request.select.assignees.where,{tenantId:'club',userId:'actor'});
 assert.equal(request.select.description,undefined);
});
test('task access rejects removed assignee or visibility denial',async()=>{
 for(const key of ['unassigned','denyTask'])assert.deepEqual(await setup({permissions:['tasks.view'],org:true,[key]:true}).items(),[]);
});
test('membership removed during read withholds the entire response',async()=>{
 const res=await setup({...dual,revokedDuring:true}).GET();
 assert.equal(res.status,403);assert.equal(await res.text(),'')
});
test('membership removed during a pending action prevents write',async()=>{
 const [item]=await setup({parent:true}).items();
 const revoked=setup({parent:true,revokedDuring:true});
 assert.equal((await revoked.submit(item,'YES')).status,403);assert.deepEqual(revoked.writes,[])
});
test('service context must match active member and tenant',async()=>{
 for(const change of [{contextClub:'other'},{contextUser:'other'}]){
  const res=await setup({...dual,...change}).GET();assert.equal(res.status,403)
 }
});
test('wrong tenant in a command is never used to select data',async()=>{
 const app=setup({parent:true}),[item]=await app.items();
 assert.equal((await app.submit(item,'YES',{tenantId:'other'})).status,403);
 assert.deepEqual(app.writes,[])
});
test('web routes and installed client agree on club, agenda, responses and staff writes',async()=>{
 const club={id:'club',key:'demo',name:'Test',primaryColor:'#006633',secondaryColor:'#abcdef',logoUrl:'/logo.png'};
 const user={id:'actor',activeTenantId:club.id,activeMembershipId:'member',availableTenants:[club]};
 const clubSource=stripTypeScriptTypes(source('club')).replace(/import .*?from .*?;/g,'').replaceAll('export async','async');
 const branding=new Function('auth','prisma',clubSource+';return GET')(async()=>({user}),{tenantMembership:{findFirst:async()=>({tenant:club})}});
 const work=setup({...dual,org:true,permissions:['trainings.manage','tasks.view']});
 const api=require('../client').client(async(url,options)=>{
  switch(new URL(url).pathname){
   case '/api/auth/session':return Response.json({user});
   case '/api/mobile/club':return branding();
   case '/api/mobile/work':return options.method==='POST'?work.POST(new Request(url,options)):work.GET();
   default:throw Error('Unexpected route')
  }
 });
 const view=await api.load();
 assert.equal(view.theme.bg,club.primaryColor);
 assert.equal(view.events.length,2);
 const family=view.events.find(e=>e.label==='Sam · A');
 assert.ok(view.inbox.some(i=>i.id===family.id));
 await api.act(view.user,family,'YES');
 const equipment=view.inbox.find(i=>i.id==='task:allowed');
 await api.act(view.user,equipment,'COMMENT','Handed over');
 assert.equal(work.writes[0].personId,'child');
 assert.equal(work.writes[0].status,'YES');
 assert.equal(work.writes[1],'Handed over');
});
