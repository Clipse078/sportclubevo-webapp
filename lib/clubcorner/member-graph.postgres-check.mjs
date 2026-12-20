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
test('member graph atomicity, concurrent replay, private defaults and stale target review',async t=>{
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
  const {recoverClubcornerCommittedImport}=await import('./import-recovery.ts');
  const {inspectClubcornerUpload}=await import('./upload-preview.ts');
  const {memberHeaders,playerHeaders}=await import('./parse-exports.ts');
  const encode=(headers,values)=>new TextEncoder().encode(headers.join(';')+'\n'+(values?headers.map((_,i)=>'"'+(values[i]??'').replaceAll('"','""')+'"').join(';')+'\n':''));
  const pipelineInput=(suffix,fail=false)=>{
   const external='pipeline'+suffix,target='draft:'+JSON.stringify([external,2]);
   return {members:encode(memberHeaders,{0:'PipelineChild'+suffix,2:'Synthetic',4:external,5:'Example Road 12A',6:'Flat 3',7:'0012 AB',8:'Example',9:'Region',10:'Netherlands',11:'source@example.invalid',12:'work@example.invalid',15:'+31 20 000',23:'Unparsed source guardian',24:'2000-01-01',30:fail?'x':'',31:fail?'Committee':'',47:'x',48:'Supporter',49:'2020-08-01'}),players:encode(playerHeaders),
    detailChoices:{membershipTypes:[{source:'Supporter',target:'PASSIVE_MEMBER'}],membershipStarts:[],newGuardians:[{personId:external,slot:2,firstName:'Explicit',lastName:'PipelineGuardian'+suffix,email:'pipeline'+suffix+'@example.invalid'}],guardians:[{personId:external,slot:2,guardianPersonId:target}]},
    roleChoices:fail?[{kind:'functionary',source:'Committee',orgUnitId:prefix,functionKey:'PRAESIDENT'}]:[]};
  };
  const pipelineDeps={authorize:async()=>({tenantId:prefix,actorUserId:prefix,today:ctx.today}),policy:()=>({enabled:true,clubNumber:ctx.clubNumber}),inspect:inspectClubcornerUpload,
   loadSnapshot:async()=>{
    const [persons,memberships,guardianLinks]=await Promise.all([db.person.findMany({where:{tenantId:prefix}}),db.personMembership.findMany({where:{tenantId:prefix}}),db.guardianRelationship.findMany({where:{tenantId:prefix}})]);
    return {tenantId:prefix,apiSeasonId:2027,teams:[],mappings:[],orgUnits:[{id:prefix,name:'Synthetic Board'}],people:persons.map(p=>({id:p.id,firstName:p.firstName,lastName:p.lastName,birthDate:p.dateOfBirth?.toISOString().slice(0,10)??'',imageUrl:null})),memberships:memberships.map(m=>({...m,startsAt:m.startsAt.toISOString().slice(0,10)})),guardianLinks};
   },persist:(context,graph,digest)=>run(db,context,graph,digest),recover:(context,fingerprint,digest)=>recoverClubcornerCommittedImport(db,context,fingerprint,digest)};
  const pipelineFiles=pipelineInput('-success'),pipelineBefore=await db.person.count({where:{tenantId:prefix}});
  const pipelineReview=await reviewClubcornerExecution(prefix,async()=>pipelineFiles,'',pipelineDeps);
  assert.equal(pipelineReview.issueCount,0);assert.equal(pipelineReview.committed,false);assert.equal(await db.person.count({where:{tenantId:prefix}}),pipelineBefore);
  const pipelineDone=await reviewClubcornerExecution(prefix,async()=>pipelineFiles,pipelineReview.digest,pipelineDeps);assert.equal(pipelineDone.committed,true);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),pipelineBefore+2);
  const pipelineChild=await db.person.findFirstOrThrow({where:{tenantId:prefix,lastName:'PipelineChild-success'}});
  assert.equal(pipelineChild.email,'source@example.invalid');assert.equal(pipelineChild.phone,'+31 20 000');assert.equal(pipelineChild.postalCode,'0012 AB');assert.equal(pipelineChild.country,'Netherlands');assert.equal(pipelineChild.houseNumber,null);
  const contactSource=await db.personImportContactSnapshot.findFirstOrThrow({where:{tenantId:prefix,personId:pipelineChild.id}});
  assert.equal(contactSource.contactJson.address.additional,'Flat 3');assert.equal(contactSource.contactJson.emails.business,'work@example.invalid');
  const pipelineReplay=await reviewClubcornerExecution(prefix,async()=>pipelineFiles,pipelineReview.digest,pipelineDeps);assert.equal(pipelineReplay.replayed,true);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),pipelineBefore+2);
  await assert.rejects(reviewClubcornerExecution(prefix,async()=>pipelineFiles,pipelineReview.digest,{...pipelineDeps,authorize:async()=>null}),/denied/);
  const pipelineFailure=pipelineInput('-failure',true),beforeFailure=await db.person.count({where:{tenantId:prefix}}),snapshotsBeforeFailure=await db.personImportContactSnapshot.count({where:{tenantId:prefix}});
  const pipelineFailureReview=await reviewClubcornerExecution(prefix,async()=>pipelineFailure,'',pipelineDeps);assert.equal(pipelineFailureReview.issueCount,0);
  await assert.rejects(reviewClubcornerExecution(prefix,async()=>pipelineFailure,pipelineFailureReview.digest,pipelineDeps));
  assert.equal(await db.person.count({where:{tenantId:prefix}}),beforeFailure);
  assert.equal(await db.person.count({where:{tenantId:prefix,email:'pipeline-failure@example.invalid'}}),0);
  assert.equal(await db.personImportContactSnapshot.count({where:{tenantId:prefix}}),snapshotsBeforeFailure);
  const existingGuardian=await db.person.findFirstOrThrow({where:{tenantId:prefix,email:'pipeline-success@example.invalid'}});
  await db.person.update({where:{id:pipelineChild.id},data:{email:'manual@example.invalid',phone:null,street:null,postalCode:null,city:null,country:null}});
  const fillFiles=pipelineInput('-success');
  fillFiles.detailChoices.newGuardians=[];fillFiles.detailChoices.guardians=[{personId:'pipeline-success',slot:2,guardianPersonId:existingGuardian.id}];
  fillFiles.contactMode='fill-empty';
  fillFiles.members=encode(memberHeaders,{0:'PipelineChild-success',2:'Synthetic',4:'pipeline-success',5:'New Road 77',6:'New flat',7:'0099 ZZ',8:'New Example',9:'Other Region',10:'Netherlands',11:'source-new@example.invalid',12:'new-work@example.invalid',15:'+31 20 999',23:'Unparsed source guardian',24:'2000-01-01',47:'x',48:'Supporter',49:'2020-08-01'});
  const fillReview=await reviewClubcornerExecution(prefix,async()=>fillFiles,'',pipelineDeps);assert.equal(fillReview.issueCount,0);assert.equal(fillReview.counts.contactFields,5);
  await reviewClubcornerExecution(prefix,async()=>fillFiles,fillReview.digest,pipelineDeps);
  const filledChild=await db.person.findUniqueOrThrow({where:{id:pipelineChild.id}});
  assert.equal(filledChild.email,'manual@example.invalid');assert.equal(filledChild.phone,'+31 20 999');assert.equal(filledChild.postalCode,'0099 ZZ');assert.equal(filledChild.city,'New Example');
  assert.equal(await db.personImportContactSnapshot.count({where:{tenantId:prefix,personId:pipelineChild.id}}),2);
  const graphRun=await db.clubcornerImportRun.findFirstOrThrow({where:{tenantId:prefix,source:{endsWith:':GRAPH'},summaryJson:{path:['contactFields'],equals:5}}});assert.equal(graphRun.summaryJson.contactFields,5);
  await db.tenant.create({data:{id:prefix+'-foreign',key:prefix+'-foreign',name:'Synthetic foreign contact FK'}});
  await assert.rejects(db.personImportContactSnapshot.create({data:{tenantId:prefix+'-foreign',personId:pipelineChild.id,source:'SYNTHETIC',externalPersonId:'foreign',fingerprint:'f'.repeat(64),contactJson:{}}}));

  const holdFiles={...pipelineInput('-held-slice'),holdUnresolved:true};
  const heldId='held-only-source',heldRow=encode(memberHeaders,{0:'HeldSource',2:'Synthetic',4:heldId,24:'2000-01-01'});
  holdFiles.members=new TextEncoder().encode(new TextDecoder().decode(holdFiles.members)+'\n'+new TextDecoder().decode(heldRow).split('\n')[1]+'\n');
  const holdReview=await reviewClubcornerExecution(prefix,async()=>holdFiles,'',pipelineDeps);
  assert.equal(holdReview.issueCount,0);assert.equal(holdReview.counts.people,1);assert.equal(holdReview.counts.heldPeople,1);
  const holdChanged={...holdFiles,members:new TextEncoder().encode(new TextDecoder().decode(holdFiles.members).replace('HeldSource','ChangedHeldSource'))};
  await assert.rejects(reviewClubcornerExecution(prefix,async()=>holdChanged,holdReview.digest,pipelineDeps),/Stale/);
  assert.equal((await reviewClubcornerExecution(prefix,async()=>holdFiles,holdReview.digest,pipelineDeps)).committed,true);
  assert.equal(await db.personExternalIdentity.count({where:{tenantId:prefix,externalPersonId:heldId}}),0);
  assert.equal(await db.person.count({where:{tenantId:prefix,lastName:'HeldSource'}}),0);
  const holdRun=await db.clubcornerImportRun.findFirstOrThrow({where:{tenantId:prefix,source:{endsWith:':GRAPH'},summaryJson:{path:['sourceReview','sourcePeople'],equals:2}}});
  assert.deepEqual(holdRun.summaryJson.sourceReview.heldPeople,[{personId:heldId,reasons:['missing-contact']}]);
  assert.match(holdRun.summaryJson.sourceReview.membersSha256,/^[a-f0-9]{64}$/);
  const beforeHoldReplay=await db.person.count({where:{tenantId:prefix}}),runsBeforeHoldReplay=await db.clubcornerImportRun.count({where:{tenantId:prefix}});
  const heldReplay=await reviewClubcornerExecution(prefix,async()=>holdFiles,holdReview.digest,pipelineDeps);
  assert.equal(heldReplay.replayed,true);assert.equal(heldReplay.counts.heldPeople,1);
  assert.equal(await db.person.count({where:{tenantId:prefix}}),beforeHoldReplay);assert.equal(await db.clubcornerImportRun.count({where:{tenantId:prefix}}),runsBeforeHoldReplay);

  // A coach who also plays must retain both assignments on a lost-response retry.
  const dualFiles={
   members:encode(memberHeaders,{0:'DualRole',2:'Synthetic',4:'dual-source',11:'dual@example.invalid',24:'2000-01-01',25:'x',27:'Synthetic Team',33:'x',34:'Synthetic Team'}),
   players:encode(playerHeaders,{0:'DualRole',2:'Synthetic',23:'2000-01-01',24:'dual-pass',40:'Synthetic Team'}),
   roleChoices:[{kind:'trainer',source:'',role:'TRAINER'}],
  };
  dualFiles.holdUnresolved=true;
  dualFiles.selection='staff';
  const inactive=encode(memberHeaders,{0:'InactiveOnly',2:'Synthetic',4:'inactive-only',11:'inactive@example.invalid',24:'2001-01-01'});
  dualFiles.members=new TextEncoder().encode(new TextDecoder().decode(dualFiles.members)+new TextDecoder().decode(inactive).split('\n')[1]+'\n');
  const dualDeps={...pipelineDeps,loadSnapshot:async()=>({...await pipelineDeps.loadSnapshot(),teams:[
   {id:prefix,teamId:prefix,tenantId:prefix,displayName:'Synthetic Team',name:'Synthetic Team',shortName:null,seasonName:'Synthetic Season'},
  ]})};
  const reviewDual=(digest='')=>reviewClubcornerExecution(prefix,async()=>dualFiles,digest,dualDeps);
  const dualPreview=await reviewDual();
  assert.equal(dualPreview.issueCount,0);
  assert.equal(dualPreview.counts.people,1);
  assert.equal(dualPreview.counts.heldPeople,1);
  assert.equal(dualPreview.counts.players,1);
  assert.equal(dualPreview.counts.staff,1);
  await assert.rejects(reviewClubcornerExecution(prefix,async()=>({...dualFiles,selection:'all'}),dualPreview.digest,dualDeps),/Stale/);
  assert.equal((await reviewDual(dualPreview.digest)).committed,true);
  assert.equal((await reviewDual(dualPreview.digest)).replayed,true);
  assert.equal(await db.person.count({where:{tenantId:prefix,lastName:'InactiveOnly'}}),0);
  assert.equal(await db.personExternalIdentity.count({where:{tenantId:prefix,externalPersonId:'inactive-only'}}),0);
  const dualPeople=await db.person.findMany({where:{tenantId:prefix,lastName:'DualRole'}});
  assert.equal(dualPeople.length,1);
  const dual=dualPeople[0];
  assert.equal(dual.userId,null);
  assert.equal(dual.isPlayer,true);assert.equal(dual.isTrainer,true);
  const dualWhere={personId:dual.id,teamSeasonId:prefix};
  const dualSquad=await db.playerSquadMember.findMany({where:dualWhere});
  const dualStaff=await db.teamStaffAssignment.findMany({where:dualWhere});
  assert.equal(dualSquad.length,1);assert.equal(dualStaff.length,1);
  assert.equal(dualSquad[0].isWebsiteVisible,false);assert.equal(dualSquad[0].showInMatchPlan,false);
  assert.equal(dualStaff[0].role,'TRAINER');assert.equal(dualStaff[0].readDocuments,false);
  assert.equal(dualStaff[0].recordAttendance,false);
  await t.test('separate player and staff confirmations use SCE teams without federation configuration and replay without duplicates',async()=>{
   const {loadClubcornerUploadSnapshot}=await import('./upload-snapshot.ts');
   const teamChoice={kind:'player',source:'901',teamSeasonId:prefix};
   const csv=(headers,rows)=>new TextEncoder().encode([headers,...rows.map(row=>headers.map((_,i)=>row[i]??''))].map(row=>row.join(';')).join('\n'));
   const participant=(key,fields)=>({0:key,2:'Synthetic',4:'split-'+key,11:key+'@example.invalid',24:'2000-01-01',...fields});
   const playerRow=key=>({0:key,2:'Synthetic',23:'2000-01-01',24:'pass-'+key,39:'901',40:'External squad',45:'aktiv'});
   const coaching={33:'x',34:'External coaches'};
   const exportsPair={
    members:csv(memberHeaders,[
     participant('OnlyPlayer',{25:'x'}),participant('BothRoles',{25:'x',...coaching}),
     participant('OnlyCoach',coaching),participant('NoRole',{}),
    ]),
    players:csv(playerHeaders,[playerRow('OnlyPlayer'),playerRow('BothRoles'),playerRow('Unmatched')]),
    holdUnresolved:true,
   };
   const first={...exportsPair,selection:'active',teamChoices:[teamChoice]};
   const second={...exportsPair,selection:'staff',teamChoices:[teamChoice,{kind:'trainer',source:'External coaches',teamSeasonId:prefix}],
    roleChoices:[
     {kind:'trainer',source:'',role:'ASSISTANT',personId:'split-BothRoles'},
     {kind:'trainer',source:'',role:'TRAINER',personId:'split-OnlyCoach'},
    ]};
   const splitDeps={...pipelineDeps,loadSnapshot:id=>loadClubcornerUploadSnapshot(db,id)};
   const batch=(files,digest='')=>reviewClubcornerExecution(prefix,async()=>files,digest,splitDeps);
   const splitPeople=()=>db.personExternalIdentity.findMany({where:{tenantId:prefix,externalPersonId:{startsWith:'split-'}}});
   const checkBatch=(result,people,players,staff,held)=>{
    assert.equal(result.issueCount,0);
    const c=result.counts;
    assert.deepEqual([c.people,c.newPeople,c.players,c.staff,c.heldPeople,c.heldPlayers],[people,people,players,staff,held,1]);
   };
   const firstPlan=await batch(first);
   checkBatch(firstPlan,1,1,0,3);
   await assert.rejects(batch(second,firstPlan.digest),/Stale graph review/);
   assert.equal((await splitPeople()).length,0);
   assert.equal((await batch(first,firstPlan.digest)).committed,true);
   assert.deepEqual((await splitPeople()).map(p=>p.externalPersonId),['split-OnlyPlayer']);
   const staffPlan=await batch(second);
   checkBatch(staffPlan,2,1,2,2);
   // Removing the reviewed SCE team choice invalidates confirmation, including for dual-role staff.
   await assert.rejects(batch({...second,teamChoices:second.teamChoices.slice(1)},staffPlan.digest),/Stale graph review/);
   assert.equal((await splitPeople()).length,1);
   const refreshed=await batch(second);
   checkBatch(refreshed,2,1,2,2);
   assert.equal((await batch(second,refreshed.digest)).committed,true);
   for(const [files,plan] of [[first,firstPlan],[second,refreshed]]){
    const replay=await batch(files,plan.digest);
    assert.equal(replay.replayed,true);
    assert.equal(replay.counts.people,plan.counts.people);
    assert.equal(replay.counts.heldPeople,plan.counts.heldPeople);
   }
   const imported=await splitPeople();
   assert.deepEqual(imported.map(p=>p.externalPersonId).sort(),['split-BothRoles','split-OnlyCoach','split-OnlyPlayer']);
   const personIds=imported.map(p=>p.personId);
   assert.equal(new Set(personIds).size,3);
   const forBatch={personId:{in:personIds},teamSeasonId:prefix};
   const squads=await db.playerSquadMember.findMany({where:forBatch});
   const coaches=await db.teamStaffAssignment.findMany({where:forBatch});
   const bothId=imported.find(p=>p.externalPersonId==='split-BothRoles').personId;
   assert.equal(squads.length,2);assert.equal(coaches.length,2);
   assert.ok(squads.some(s=>s.personId===bothId)&&coaches.some(s=>s.personId===bothId));
   assert.ok(squads.every(s=>!s.isWebsiteVisible&&!s.showInMatchPlan));
   const onlyCoachId=imported.find(p=>p.externalPersonId==='split-OnlyCoach').personId;
   assert.equal(coaches.find(s=>s.personId===bothId)?.role,'ASSISTANT');
   assert.equal(coaches.find(s=>s.personId===onlyCoachId)?.role,'TRAINER');
   assert.ok(coaches.every(s=>!s.readDocuments&&!s.recordAttendance));
   assert.equal(await db.person.count({where:{tenantId:prefix,id:{in:personIds},userId:{not:null}}}),0);
   const combined=await batch({...second,selection:'active'});
   assert.equal(combined.issueCount,0);
   assert.equal(combined.counts.existingPeople,3);
   assert.equal(combined.counts.newPeople,0);
   assert.equal(combined.counts.contactSnapshots,0);
   const directory={
    holdUnresolved:true,selection:'contacts',
    members:csv(memberHeaders,[participant('Directory',{12:'work@example.invalid',13:'parent@example.invalid',25:'x',33:'x',47:'x'})]),
    players:csv(playerHeaders,[{...playerRow('Directory'),10:'alternate@example.invalid'}]),
   };
   const plan=await batch(directory);
   assert.equal(plan.issueCount,0);
   assert.equal(plan.counts.contactSnapshots,2);
   assert.equal((await batch(directory,plan.digest)).committed,true);
   assert.equal((await batch(directory,plan.digest)).replayed,true);
   const {personId}=await db.personExternalIdentity.findFirstOrThrow({where:{tenantId:prefix,externalPersonId:'split-Directory'}});
   const snapshots=await db.personImportContactSnapshot.findMany({where:{tenantId:prefix,personId}});
   const archived=snapshots.find(s=>s.sourceRecordKind==='MEMBER_DIRECTORY').contactJson;
   assert.equal(archived.emails.business,'work@example.invalid');
   assert.equal(archived.guardians[0].email,'parent@example.invalid');
   assert.equal(snapshots.find(s=>s.sourceRecordKind==='PLAYER_REGISTER').contactJson.emails.private,'alternate@example.invalid');
   assert.equal(await db.guardianRelationship.count({where:{tenantId:prefix,childPersonId:personId}}),0);
   assert.equal(await db.personMembership.count({where:{tenantId:prefix,personId}}),0);
   assert.equal(await db.playerSquadMember.count({where:{personId}}),0);
   assert.equal(await db.teamStaffAssignment.count({where:{personId}}),0);
  });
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
  await db.tenant.deleteMany({where:{id:{in:[prefix,prefix+"-foreign"]}}});await db.season.deleteMany({where:{id:prefix}});await db.user.deleteMany({where:{id:prefix}});
  await db.$disconnect();await pool.end();
 }
});


test("current contacts-only provenance binds reused snapshots, held subjects and replay without assigning authority",async()=>{
 const {clubcornerContactSnapshot}=await import("./contact-snapshot.ts");
 const {readCurrentClubcornerContactCoverage,createCurrentContactReviewManifest,checkCurrentClubcornerSourceMailbox}=await import("./current-contact-coverage.ts");
 const tenantId="current-contacts-"+crypto.randomUUID(),foreign=tenantId+"-foreign";
 const context={...ctx,tenantId,actorUserId:tenantId};
 const pool=new pg.Pool({connectionString:raw}),db=new PrismaClient({adapter:new PrismaPg(pool)});
 const entry=(id,lastName,fields={},contactSources=[])=>({member:member(id,lastName,{membership:{active:false,type:"",since:""},...fields}),players:[],staff:[],functions:[],guardianResolutions:[],contactSources});
 const manifest={version:1,membersSha256:"a".repeat(64),playersSha256:"b".repeat(64),sourcePeople:4,heldPeople:[{personId:"904",reasons:["identity:review"]}],heldPlayers:[]};
 const shared={sourceSlot:1,name:"",email:"shared@example.invalid",phone:""};
 const reused=clubcornerContactSnapshot(member("901","Current-A",{email:"player@example.invalid",guardians:[shared]}));
 const a=entry("901","Current-A",{email:"old@example.invalid"},[reused]),b=entry("902","Current-B",{email:"sibling@example.invalid"}),c=entry("903","Current-C");
 const legacy={entries:[a,b,c],membershipTypes:[],sourceReview:manifest,requestFingerprint:"1".repeat(64)};
 const candidate={contactReviewOnly:true,entries:[
  {...entry("901","Current-A",{email:"current@example.invalid",businessEmail:"work@example.invalid"},[reused]),archivedGuardians:[shared]},
  {...entry("902","Current-B",{email:"sibling@example.invalid"}),archivedGuardians:[shared]},c
 ],membershipTypes:[],sourceReview:manifest,requestFingerprint:"2".repeat(64)};
 const commit=async input=>{const preview=await run(db,context,input);assert.deepEqual(preview.issues,[]);return run(db,context,input,preview.digest);};
 const checkMailbox=(subjectPersonId,email,expectedReview,scopeTenant=tenantId)=>db.$transaction(tx=>checkCurrentClubcornerSourceMailbox(tx,{tenantId:scopeTenant,subjectPersonId,email,expectedReview}),{isolationLevel:"RepeatableRead"});
 try{
  await db.tenant.createMany({data:[{id:tenantId,key:tenantId,name:"Synthetic Current Contacts"},{id:foreign,key:foreign,name:"Synthetic Foreign"}]});
  await db.user.create({data:{id:tenantId,email:tenantId+"@example.invalid",passwordHash:"DISABLED-CI-ONLY",firstName:"Synthetic",lastName:"Actor",isActive:false}});
  assert.equal((await commit(legacy)).committed,true);
  const mappings=await db.personExternalIdentity.findMany({where:{tenantId},select:{externalPersonId:true,personId:true}});
  const ids=new Map(mappings.map(m=>[m.externalPersonId,m.personId]));const personIds=["901","902","903"].map(id=>ids.get(id));
  const ready=[{subjectPersonId:ids.get("901"),email:"shared@example.invalid"}];
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db,tenantId,personIds,ready),{state:"UNAVAILABLE"});
  assert.deepEqual(await checkMailbox(ids.get("901"),"old@example.invalid"),{state:"UNAVAILABLE"});
  // Existing exact replay does not manufacture provenance from history.
  assert.equal((await commit({...legacy,contactReviewOnly:true})).replayed,true);
  assert.equal(await db.clubcornerContactReviewSnapshot.count({where:{tenantId}}),0);
  await assert.rejects(run(db,context,{...candidate,entries:[{...candidate.entries[0],guardianResolutions:[{slot:1,guardianPersonId:ids.get("902")}]},...candidate.entries.slice(1)]}),/Invalid contacts-only graph/);
  const malformed={...candidate,entries:[{...candidate.entries[0],archivedGuardians:[{...shared,email:"invalid@example..invalid"}]},...candidate.entries.slice(1)]};
  const refused=await run(db,context,malformed);assert.ok(refused.issues.some(i=>i.reason==="invalid-email"));assert.equal(refused.committed,false);
  const priorRuns=await db.clubcornerImportRun.count({where:{tenantId}});
  const changed="e\u0301@example.invalid";
  for(const changedEntry of [
   {...candidate.entries[0],member:{...candidate.entries[0].member,email:changed}},
   {...candidate.entries[0],archivedGuardians:[{...shared,email:changed}]},
   {...candidate.entries[0],contactSources:[{...reused,emails:{...reused.emails,private:changed}}]},
  ])await assert.rejects(run(db,context,{...candidate,entries:[changedEntry,...candidate.entries.slice(1)]}),/Invalid contacts-only mailbox archive/);
  assert.equal(await db.clubcornerImportRun.count({where:{tenantId}}),priorRuns);
  assert.equal(await db.clubcornerContactReviewSnapshot.count({where:{tenantId}}),0);
  const preview=await run(db,context,candidate);assert.deepEqual(preview.issues,[]);
  assert.equal(await db.clubcornerContactReviewSnapshot.count({where:{tenantId}}),0);
  assert.equal((await run(db,context,candidate,preview.digest)).committed,true);
  const currentRun=await db.clubcornerImportRun.findFirstOrThrow({where:{tenantId,source:{endsWith:":GRAPH"}},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  assert.equal(currentRun.summaryJson.contactReview.version,2);
  assert.equal(currentRun.summaryJson.contactSnapshots,2); // reused player and empty member snapshots do not duplicate archives
  const bindings=await db.clubcornerContactReviewSnapshot.findMany({where:{tenantId,importRunId:currentRun.id},include:{snapshot:true}});
  assert.equal(bindings.length,4);
  assert.deepEqual(currentRun.summaryJson.contactReview,createCurrentContactReviewManifest(tenantId,currentRun.source,3,bindings.map(link=>({personId:link.personId,snapshotId:link.snapshotId,fingerprint:link.snapshot.fingerprint}))));
  assert.doesNotMatch(JSON.stringify(currentRun.summaryJson.contactReview),/@example\.invalid/);
  assert.ok(bindings.some(link=>link.snapshot.contactJson.emails.private==="player@example.invalid"));
  assert.ok(!bindings.some(link=>link.snapshot.contactJson.emails.private==="old@example.invalid"));
  assert.ok(!bindings.some(link=>link.snapshot.externalPersonId==="904"));
  const result=await readCurrentClubcornerContactCoverage(db,tenantId,personIds,ready);
  assert.equal(result.state,"REVIEWED");assert.equal(result.known,6);assert.equal(result.covered,1);assert.equal(result.unverified,5);
  assert.deepEqual(result.subjects.map(row=>[row.known,row.covered,row.unverified]),[[4,1,3],[2,0,2],[0,0,0]]);
  assert.doesNotMatch(JSON.stringify(result),/@example\.invalid/);
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db,foreign,personIds,ready),{state:"UNAVAILABLE"});
  const proof=await checkMailbox(ids.get("901"),"work@EXAMPLE.invalid");
  assert.equal(proof.state,"CURRENT_SOURCE");assert.equal(proof.review.reviewRunId,currentRun.id);
  assert.deepEqual(await checkMailbox(ids.get("901"),"work@example.invalid",proof.review),proof);
  assert.deepEqual(await checkMailbox(ids.get("901"),"player@example.invalid"),proof);
  assert.deepEqual(await checkMailbox(ids.get("901"),"old@example.invalid"),{state:"NOT_IN_SOURCE"});
  assert.deepEqual(await checkMailbox(ids.get("902"),"work@example.invalid"),{state:"NOT_IN_SOURCE"});
  const sibling=await checkMailbox(ids.get("902"),"shared@example.invalid");
  assert.equal(sibling.state,"CURRENT_SOURCE");assert.notDeepEqual(sibling.review,proof.review);
  assert.deepEqual(await checkMailbox(ids.get("902"),"shared@example.invalid",proof.review),{state:"STALE_REVIEW"});
  assert.deepEqual(await checkMailbox(ids.get("903"),"shared@example.invalid"),{state:"NOT_IN_SOURCE"});
  assert.deepEqual(await checkMailbox(ids.get("901"),"work@example.invalid",undefined,foreign),{state:"UNAVAILABLE"});
  assert.doesNotMatch(JSON.stringify(proof),/@example\.invalid|responder|authority/i);
  // An archive from the same subject and source can satisfy the FKs and total
  // count but must not silently replace the actual reviewed snapshot.
  const current=bindings.find(link=>link.snapshot.contactJson.emails.private==="current@example.invalid");
  const archives=await db.personImportContactSnapshot.findMany({where:{tenantId,personId:current.personId}});
  const stale=archives.find(snapshot=>snapshot.contactJson.emails.private==="old@example.invalid");
  assert.ok(stale);assert.equal(stale.source,current.snapshot.source);
  const ref={tenantId,importRunId:currentRun.id,personId:current.personId};
  await db.clubcornerContactReviewSnapshot.deleteMany({where:{...ref,snapshotId:current.snapshotId}});
  await db.clubcornerContactReviewSnapshot.create({data:{...ref,snapshotId:stale.id}});
  assert.equal(await db.clubcornerContactReviewSnapshot.count({where:{tenantId,importRunId:currentRun.id}}),4);
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db,tenantId,personIds,ready),{state:"UNAVAILABLE"});
  assert.deepEqual(await checkMailbox(ids.get("901"),"work@example.invalid",proof.review),{state:"UNAVAILABLE"});
  assert.deepEqual(await checkMailbox(ids.get("902"),"shared@example.invalid"),sibling);
  await db.clubcornerContactReviewSnapshot.deleteMany({where:{...ref,snapshotId:stale.id}});
  await db.clubcornerContactReviewSnapshot.create({data:{...ref,snapshotId:current.snapshotId}});
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db,tenantId,personIds,ready),result);
  assert.deepEqual(await checkMailbox(ids.get("901"),"work@example.invalid",proof.review),proof);
  // Composite constraints reject reusing a snapshot under another tenant or subject.
  await assert.rejects(db.clubcornerContactReviewSnapshot.create({data:{tenantId:foreign,importRunId:currentRun.id,personId:bindings[0].personId,snapshotId:bindings[0].snapshotId}}));
  const mismatched=bindings.find(link=>link.personId!==bindings[0].personId);
  await assert.rejects(db.clubcornerContactReviewSnapshot.create({data:{tenantId,importRunId:currentRun.id,personId:mismatched.personId,snapshotId:bindings[0].snapshotId}}));
  assert.equal((await run(db,context,candidate,preview.digest)).replayed,true);
  assert.equal(await db.clubcornerContactReviewSnapshot.count({where:{tenantId}}),4);
  for(const model of [db.personMembership,db.guardianRelationship,db.personAssignment,db.personConsentInvitationLink,db.consentInvitationDelivery]){
   assert.equal(await model.count({where:{tenantId}}),0);
  }
  assert.equal(await db.person.count({where:{tenantId}}),3);
  // A removed archive invalidates the review; never fall back to an old address.
  await db.personImportContactSnapshot.delete({where:{id:bindings[0].snapshotId}});
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db,tenantId,personIds,ready),{state:"UNAVAILABLE"});
  // A subsequent non-contacts graph is deliberately not a current contact review.
  await commit({...legacy,requestFingerprint:"3".repeat(64)});
  assert.deepEqual(await readCurrentClubcornerContactCoverage(db,tenantId,personIds,ready),{state:"UNAVAILABLE"});
  assert.deepEqual(await checkMailbox(ids.get("901"),"work@example.invalid",proof.review),{state:"UNAVAILABLE"});
 }finally{
  await db.tenant.deleteMany({where:{id:{in:[tenantId,foreign]}}});
  await db.user.deleteMany({where:{id:tenantId}});
  await db.$disconnect();await pool.end();
 }
});
