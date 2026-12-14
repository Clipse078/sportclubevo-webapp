import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import pg from 'pg';
registerHooks({resolve(s,c,next){
 if(s.startsWith('@/'))return next(new URL('../../'+s.slice(2)+'.ts',import.meta.url).href,c);
 if(c.parentURL?.startsWith(new URL('../../lib/',import.meta.url).href)&&(s.startsWith('./')||s.startsWith('../'))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+'.ts',c.parentURL).href,c);
 return next(s,c);
}});
const {persistClubcornerMemberGraph:run}=await import('./persist-member-graph.ts');
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error('Explicit disposable database required');
const url=new URL(raw);
if(!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/clubcorner_test')throw Error('Local clubcorner_test only');
const prefix='graph-'+crypto.randomUUID();
const ctx={tenantId:prefix,actorUserId:prefix,clubNumber:'3502',today:'2026-12-14'};
const member=(personId,lastName,extra={})=>({personId,firstName:'Synthetic',lastName,birthDate:'01.01.2000',guardians:[],player:{active:false},trainer:{active:false},staff:{active:false},functionary:{active:false},referee:{active:false},miniReferee:{active:false},membership:{active:true,type:'Passiv-Mitglied',since:'01.08.2024'},...extra});
test('member graph atomicity, concurrent replay, private defaults and stale target review',async()=>{
 const pool=new pg.Pool({connectionString:raw}),db=new PrismaClient({adapter:new PrismaPg(pool)});
 const sql=new pg.Client({connectionString:raw});await sql.connect();let trigger=false;
 try{
  await db.tenant.create({data:{id:prefix,key:prefix,name:'Synthetic Graph CI'}});
  await db.user.create({data:{id:prefix,email:prefix+'@example.invalid',passwordHash:'DISABLED-CI-ONLY',firstName:'Synthetic',lastName:'Actor',isActive:false}});
  await db.person.create({data:{id:prefix+'-parent',tenantId:prefix,firstName:'Synthetic',lastName:'Guardian'}});
  await db.season.create({data:{id:prefix,key:prefix,name:'Synthetic Season',startDate:new Date('2026-07-01'),endDate:new Date('2027-06-30'),isActive:true}});
  await db.team.create({data:{id:prefix,tenantId:prefix,name:'Synthetic Team',slug:prefix,category:'TRAININGSGRUPPE',ageGroup:'TRAININGSGRUPPE'}});
  await db.teamSeason.create({data:{id:prefix,teamId:prefix,seasonId:prefix,displayName:'Synthetic Team'}});
  await db.orgUnit.create({data:{id:prefix,tenantId:prefix,key:prefix,name:'Synthetic Board'}});
  const input=(suffix='',functionKey='VORSTANDSMITGLIED')=>({membershipTypes:[{source:'Passiv-Mitglied',target:'PASSIVE_MEMBER'}],entries:[
   {member:member('001'+suffix,'Player'+suffix,{player:{active:true},guardians:[{sourceSlot:1,name:'Synthetic Guardian',email:'',phone:''}]}),passNumber:'00042'+suffix,players:[prefix],staff:[],functions:[],guardianResolutions:[{slot:1,guardianPersonId:prefix+'-parent'}]},
   {member:member('002'+suffix,'Coach'+suffix,{trainer:{active:true},functionary:{active:true}}),players:[],staff:[{kind:'trainer',teamSeasonId:prefix,role:'TRAINER'}],functions:[{kind:'functionary',orgUnitId:prefix,functionKey}],guardianResolutions:[]},
  ]});
  const preview=await run(db,ctx,input());assert.deepEqual(preview.issues,[]);assert.equal(preview.committed,false);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),1);
  const results=await Promise.all([run(db,ctx,input(),preview.digest),run(db,ctx,input(),preview.digest)]);
  assert.ok(results.every(r=>r.committed));assert.equal(results.filter(r=>r.replayed).length,1);
  assert.equal(await db.personMembership.count({where:{tenantId:prefix}}),2);
  assert.equal(await db.guardianRelationship.count({where:{tenantId:prefix}}),1);
  const squad=await db.playerSquadMember.findFirstOrThrow({where:{teamSeasonId:prefix}});assert.equal(squad.isWebsiteVisible,false);assert.equal(squad.showInMatchPlan,false);
  const staff=await db.teamStaffAssignment.findFirstOrThrow({where:{teamSeasonId:prefix}});assert.equal(staff.readDocuments,false);assert.equal(staff.recordAttendance,false);
  assert.equal(await db.personAssignment.count({where:{tenantId:prefix}}),1);
  assert.equal(await db.userRole.count({where:{userId:prefix}}),0);
  assert.equal(await db.tenantMembership.count({where:{userId:prefix}}),0);
  assert.equal(await db.person.count({where:{tenantId:prefix,userId:{not:null}}}),0);
  const next=input('-late','PRAESIDENT');
  const stale=await run(db,ctx,next);await db.orgUnit.update({where:{id:prefix},data:{name:'Synthetic Board Renamed'}});
  await assert.rejects(run(db,ctx,next,stale.digest),/Stale graph review/);
  const before=await db.person.count({where:{tenantId:prefix}});
  await sql.query("CREATE FUNCTION clubcorner_graph_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic late graph failure'; END; $$");
  await sql.query("CREATE TRIGGER clubcorner_graph_fail BEFORE INSERT ON \"PersonAssignment\" FOR EACH ROW WHEN (NEW.\"functionKey\" = 'PRAESIDENT') EXECUTE FUNCTION clubcorner_graph_fail()");trigger=true;
  const fresh=await run(db,ctx,next);assert.deepEqual(fresh.issues,[]);await assert.rejects(run(db,ctx,next,fresh.digest));
  assert.equal(await db.person.count({where:{tenantId:prefix}}),before);
  assert.equal(await db.personMembership.count({where:{tenantId:prefix}}),2);
  assert.equal(await db.guardianRelationship.count({where:{tenantId:prefix}}),1);
  assert.equal(await db.playerSquadMember.count({where:{teamSeasonId:prefix}}),1);
  assert.equal(await db.teamStaffAssignment.count({where:{teamSeasonId:prefix}}),1);
  assert.equal(await db.personAssignment.count({where:{tenantId:prefix}}),1);
  assert.equal(await db.personExternalIdentity.count({where:{tenantId:prefix}}),2);
  assert.equal(await db.clubcornerImportRun.count({where:{tenantId:prefix}}),2);
  assert.equal(await db.auditLog.count({where:{tenantId:prefix}}),2);
  const guardianInput=(suffix,functionKey='VORSTANDSMITGLIED')=>{
   const value=input(suffix,functionKey),source=value.entries[0].member.personId;
   const target='draft:'+JSON.stringify([source,2]);
   value.entries[0].member.guardians=[{sourceSlot:2,name:'Source guardian',email:'',phone:''}];
   value.entries[1].member.guardians=[{sourceSlot:1,name:'Source guardian',email:'',phone:''}];
   value.entries[0].guardianResolutions=[{slot:2,guardianPersonId:target}];
   value.entries[1].guardianResolutions=[{slot:1,guardianPersonId:target}];
   value.newGuardians=[{personId:source,slot:2,firstName:'Explicit',lastName:'Guardian'+suffix,email:'guardian'+suffix+'@example.invalid'}];
   return value;
  };
  const guardianFailure=guardianInput('-guardian-fail','PRAESIDENT'),beforeGuardians=await db.person.count({where:{tenantId:prefix}});
  const failedReview=await run(db,ctx,guardianFailure);assert.deepEqual(failedReview.issues,[]);
  await assert.rejects(run(db,ctx,guardianFailure,failedReview.digest));
  assert.equal(await db.person.count({where:{tenantId:prefix}}),beforeGuardians);
  assert.equal(await db.person.count({where:{tenantId:prefix,email:'guardian-guardian-fail@example.invalid'}}),0);
  assert.equal(await db.guardianRelationship.count({where:{tenantId:prefix}}),1);
  const guardianSuccess=guardianInput('-guardian-success');
  const draftReview=await run(db,ctx,guardianSuccess);assert.deepEqual(draftReview.issues,[]);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),beforeGuardians);
  const accepted=await run(db,ctx,guardianSuccess,draftReview.digest);assert.equal(accepted.committed,true);
  const guardian=await db.person.findFirstOrThrow({where:{tenantId:prefix,email:'guardian-guardian-success@example.invalid'}});
  assert.equal(guardian.userId,null);assert.equal(guardian.isPlayer,false);assert.equal(guardian.isTrainer,false);
  assert.equal(await db.guardianRelationship.count({where:{tenantId:prefix,guardianPersonId:guardian.id}}),2);
  const afterGuardians=await db.person.count({where:{tenantId:prefix}});
  assert.equal(afterGuardians,beforeGuardians+3);
  assert.equal((await run(db,ctx,guardianSuccess,draftReview.digest)).replayed,true);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),afterGuardians);
  // Exercise the actual CSV -> review -> confirmation -> atomic worker pipeline.
  const {reviewClubcornerExecution}=await import('./review-execution.ts');
  const {inspectClubcornerUpload}=await import('./upload-preview.ts');
  const {memberHeaders,playerHeaders}=await import('./parse-exports.ts');
  const encode=(headers,values)=>new TextEncoder().encode(headers.join(';')+'\n'+(values?headers.map((_,i)=>'"'+(values[i]??'').replaceAll('"','""')+'"').join(';')+'\n':''));
  const pipelineInput=(suffix,fail=false)=>{
   const external='pipeline'+suffix,target='draft:'+JSON.stringify([external,2]);
   return {members:encode(memberHeaders,{0:'PipelineChild'+suffix,2:'Synthetic',4:external,11:'source@example.invalid',23:'Unparsed source guardian',24:'2000-01-01',30:fail?'x':'',31:fail?'Committee':'',47:'x',48:'Supporter',49:'2020-08-01'}),players:encode(playerHeaders),
    detailChoices:{membershipTypes:[{source:'Supporter',target:'PASSIVE_MEMBER'}],membershipStarts:[],newGuardians:[{personId:external,slot:2,firstName:'Explicit',lastName:'PipelineGuardian'+suffix,email:'pipeline'+suffix+'@example.invalid'}],guardians:[{personId:external,slot:2,guardianPersonId:target}]},
    roleChoices:fail?[{kind:'functionary',source:'Committee',orgUnitId:prefix,functionKey:'PRAESIDENT'}]:[]};
  };
  const pipelineDeps={authorize:async()=>({tenantId:prefix,actorUserId:prefix,today:ctx.today}),policy:()=>({enabled:true,clubNumber:ctx.clubNumber}),inspect:inspectClubcornerUpload,
   loadSnapshot:async()=>{
    const [persons,memberships,guardianLinks]=await Promise.all([db.person.findMany({where:{tenantId:prefix}}),db.personMembership.findMany({where:{tenantId:prefix}}),db.guardianRelationship.findMany({where:{tenantId:prefix}})]);
    return {tenantId:prefix,apiSeasonId:2027,teams:[],mappings:[],orgUnits:[{id:prefix,name:'Synthetic Board'}],people:persons.map(p=>({id:p.id,firstName:p.firstName,lastName:p.lastName,birthDate:p.dateOfBirth?.toISOString().slice(0,10)??'',imageUrl:null})),memberships:memberships.map(m=>({...m,startsAt:m.startsAt.toISOString().slice(0,10)})),guardianLinks};
   },persist:(context,graph,digest)=>run(db,context,graph,digest)};
  const pipelineFiles=pipelineInput('-success'),pipelineBefore=await db.person.count({where:{tenantId:prefix}});
  const pipelineReview=await reviewClubcornerExecution(prefix,async()=>pipelineFiles,'',pipelineDeps);
  assert.equal(pipelineReview.issueCount,0);assert.equal(pipelineReview.committed,false);assert.equal(await db.person.count({where:{tenantId:prefix}}),pipelineBefore);
  const pipelineDone=await reviewClubcornerExecution(prefix,async()=>pipelineFiles,pipelineReview.digest,pipelineDeps);assert.equal(pipelineDone.committed,true);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),pipelineBefore+2);
  const pipelineReplay=await reviewClubcornerExecution(prefix,async()=>pipelineFiles,pipelineReview.digest,pipelineDeps);assert.equal(pipelineReplay.replayed,true);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),pipelineBefore+2);
  await assert.rejects(reviewClubcornerExecution(prefix,async()=>pipelineFiles,pipelineReview.digest,{...pipelineDeps,authorize:async()=>null}),/denied/);
  const pipelineFailure=pipelineInput('-failure',true),beforeFailure=await db.person.count({where:{tenantId:prefix}});
  const pipelineFailureReview=await reviewClubcornerExecution(prefix,async()=>pipelineFailure,'',pipelineDeps);assert.equal(pipelineFailureReview.issueCount,0);
  await assert.rejects(reviewClubcornerExecution(prefix,async()=>pipelineFailure,pipelineFailureReview.digest,pipelineDeps));
  assert.equal(await db.person.count({where:{tenantId:prefix}}),beforeFailure);
  assert.equal(await db.person.count({where:{tenantId:prefix,email:'pipeline-failure@example.invalid'}}),0);
  const foreign=input('-foreign');foreign.entries[0].players=['missing-foreign-team'];assert.ok((await run(db,ctx,foreign)).issues.some(i=>i.reason==='invalid-player-team'));
 }finally{
  if(trigger)await sql.query('DROP TRIGGER IF EXISTS clubcorner_graph_fail ON "PersonAssignment"');
  await sql.query('DROP FUNCTION IF EXISTS clubcorner_graph_fail()');await sql.end();
  await db.guardianRelationship.deleteMany({where:{tenantId:prefix}});
  await db.playerSquadMember.deleteMany({where:{teamSeasonId:prefix}});
  await db.teamStaffAssignment.deleteMany({where:{teamSeasonId:prefix}});
  await db.personAssignment.deleteMany({where:{tenantId:prefix}});
  await db.auditLog.deleteMany({where:{tenantId:prefix}});
  await db.team.deleteMany({where:{id:prefix,tenantId:prefix}});
  await db.orgUnit.deleteMany({where:{id:prefix,tenantId:prefix}});
  await db.person.deleteMany({where:{tenantId:prefix}});
  await db.tenant.deleteMany({where:{id:prefix}});await db.season.deleteMany({where:{id:prefix}});await db.user.deleteMany({where:{id:prefix}});
  await db.$disconnect();await pool.end();
 }
});

