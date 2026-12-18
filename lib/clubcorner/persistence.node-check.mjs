import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({resolve(s,c,next){return next(s==='./resolve-existing'?new URL('./resolve-existing.ts',c.parentURL).href:s,c);}});
const {persistClubcornerPersonIdentities:run}=await import('./persist-person-identities.ts');
const ctx={tenantId:'tenant-a',actorUserId:'actor-a',clubNumber:'3502'};
const record=(o={})=>({personId:'001',firstName:'Synthetic',lastName:'Member',birthDate:'01.01.2000',passNumber:'00042',...o});
const person=(o={})=>({id:'existing',tenantId:ctx.tenantId,firstName:'Synthetic',lastName:'Member',dateOfBirth:new Date('2000-01-01'),updatedAt:new Date('2026-01-01'),email:'manual@example.invalid',userId:'keep-account',...o});
function database(seed={}) {
 const db={state:{people:[],identities:[],runs:[],audit:[],...seed},failAudit:false,calls:[]};
 db.$transaction=async(callback,options)=>{
  assert.equal(options.isolationLevel,'Serializable');
  const state=structuredClone(db.state);
  const tx={
   $queryRaw:async(strings,...values)=>{db.calls.push(['lock',strings.join('?'),values]);return [];},
   $executeRaw:async(strings,...values)=>{
    db.calls.push(['batch-pass']);
    for(const patch of JSON.parse(values[0])) {
     const r=state.identities.find(r=>r.tenantId===values[1]&&r.source===values[2]&&r.externalPersonId===patch.externalPersonId);
     if(r&&!r.passNumber)r.passNumber=patch.passNumber;
    }
    return 1;
   },
   person:{
    findMany:async({where})=>state.people.filter(p=>p.tenantId===where.tenantId),
    createMany:async({data})=>{db.calls.push(['people']);state.people.push(...data.map(p=>({...p,updatedAt:new Date('2026-12-14')})));return {count:data.length};},
   },
   personExternalIdentity:{
    findMany:async({where})=>state.identities.filter(p=>p.tenantId===where.tenantId&&p.source===where.source),
    createMany:async({data})=>{db.calls.push(['identities']);state.identities.push(...data);return {count:data.length};},
   },
   clubcornerImportRun:{
    findUnique:async({where:{tenantId_source_fingerprint:q}})=>state.runs.find(r=>r.tenantId===q.tenantId&&r.source===q.source&&r.fingerprint===q.fingerprint)??null,
    create:async({data})=>{const r={id:'run-'+state.runs.length,...data};state.runs.push(r);return r;},
   },
   auditLog:{create:async({data})=>{if(db.failAudit)throw Error('injected failure');state.audit.push(data);return data;}},
  };
  const r=await callback(tx);db.state=state;return r;
 };
 return db;
}
test('preview is read-only; confirmed persistence whitelists private person fields',async()=>{
 const db=database();const review=await run(db,ctx,[record({userId:'bad',isPlayer:true,email:'extra@example.invalid'})]);
 assert.equal(review.created,1);assert.equal(review.committed,false);assert.equal(db.state.people.length,0);
 await run(db,ctx,[record()],review.digest);
 for(const key of ['userId','isPlayer','email'])assert.equal(key in db.state.people[0],false);
 assert.equal(db.state.identities[0].externalPersonId,'001');assert.equal(db.state.audit.length,1);
 assert.equal(JSON.stringify(db.state.audit).includes('Synthetic'),false);
});
test('same source replays without duplicate persons mappings runs or audit',async()=>{
 const db=database();const r=await run(db,ctx,[record()]);await run(db,ctx,[record()],r.digest);
 assert.equal((await run(db,ctx,[record()],r.digest)).replayed,true);
 assert.deepEqual([db.state.people.length,db.state.identities.length,db.state.runs.length,db.state.audit.length],[1,1,1,1]);
 await assert.rejects(run(db,ctx,[record()],'wrong'),/Stale/);
});
test('manual person fields and linked account are preserved; stale review fails',async()=>{
 const p=person(),db=database({people:[p]});const r=await run(db,ctx,[record()]);assert.equal(r.matched,1);
 db.state.people[0].updatedAt=new Date('2026-12-14');
 await assert.rejects(run(db,ctx,[record()],r.digest),/Stale/);
 const fresh=await run(db,ctx,[record()]);const before=structuredClone(db.state.people);
 await run(db,ctx,[record()],fresh.digest);assert.deepEqual(db.state.people,before);
});
test('audit failure rolls back all writes in transaction double',async()=>{
 const db=database(),r=await run(db,ctx,[record()]);db.failAudit=true;
 await assert.rejects(run(db,ctx,[record()],r.digest),/injected/);
 assert.deepEqual([db.state.people.length,db.state.identities.length,db.state.runs.length],[0,0,0]);
});
test('duplicate source identities competing pass numbers and invalid dates block writes',async()=>{
 for(const rows of [[record(),record()],[record(),record({personId:'2',lastName:'Other'})],[record({birthDate:'31.02.2000'})]]){
  const db=database(),r=await run(db,ctx,rows,'confirm');assert.ok(r.issues.length);assert.equal(r.committed,false);assert.equal(db.state.people.length,0);
 }
});
test('same name without existing birth date requires review',async()=>{
 const db=database({people:[person({dateOfBirth:null})]});
 assert.ok((await run(db,ctx,[record()])).issues.some(i=>i.reason==='existing-name-needs-review'));
});
test('pass conflicts are reviewed; missing pass can be filled in one batch',async()=>{
 const mapping={tenantId:ctx.tenantId,source:'CLUBCORNER:3502',personId:'existing',externalPersonId:'001',passNumber:'old'};
 const db=database({people:[person()],identities:[mapping]});
 assert.ok((await run(db,ctx,[record()])).issues.some(i=>i.reason==='pass-number-change'));
 assert.ok((await run(db,ctx,[record({personId:'2',lastName:'Other',passNumber:'old'})])).issues.some(i=>i.reason==='pass-number-conflict'));
 db.state.identities[0].passNumber=null;const r=await run(db,ctx,[record()]);await run(db,ctx,[record()],r.digest);
 assert.equal(db.state.identities[0].passNumber,'00042');assert.equal(db.calls.filter(c=>c[0]==='batch-pass').length,1);
});
test('tenant filters and parameterized lock; invalid club identifiers fail',async()=>{
 const db=database({people:[person({tenantId:'other'})]});assert.equal((await run(db,ctx,[record()])).created,1);
 const lock=db.calls[0];assert.ok(!lock[1].includes(ctx.tenantId));assert.equal(lock[2][0],'tenant-a:CLUBCORNER:3502');
 await assert.rejects(run(db,{...ctx,clubNumber:'3502;DROP TABLE'},[record()]));
});
test('1,000 synthetic persons use a single person batch and identity batch',async()=>{
 const db=database(),rows=Array.from({length:1000},(_,i)=>record({personId:String(i),lastName:'Member '+i,passNumber:String(i)}));
 const r=await run(db,ctx,rows);await run(db,ctx,rows,r.digest);
 assert.equal(db.state.people.length,1000);assert.equal(db.calls.filter(c=>c[0]==='people').length,1);assert.equal(db.calls.filter(c=>c[0]==='identities').length,1);
});
test('P2034 retries use fresh transactions and stop after three attempts',async()=>{
 const db=database(),original=db.$transaction;let attempts=0;
 db.$transaction=async(...args)=>{attempts++;if(attempts===1)throw Object.assign(Error('retry'),{code:'P2034'});return original(...args);};
 assert.equal((await run(db,ctx,[record()])).created,1);assert.equal(attempts,2);
 let failures=0;db.$transaction=async()=>{failures++;throw Object.assign(Error('retry'),{code:'P2034'});};
 await assert.rejects(run(db,ctx,[record()]));assert.equal(failures,3);
});
