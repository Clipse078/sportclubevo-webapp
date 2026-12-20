import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAssignmentMapper } from './map-assignments.ts';
import { resolveExisting } from './resolve-existing.ts';
import { reconcileClubcorner } from './reconcile.ts';
const member=(overrides={})=>({personId:'1',firstName:'Test',lastName:'Mueller',birthDate:'01.01.2000',player:{active:true,team:'F2'},trainer:{active:false,team:''},staff:{active:false,team:'',function:''},functionary:{active:false,function:''},...overrides});
const player=(overrides={})=>({firstName:'Test',lastName:'Mueller',birthDate:'2000-01-01',passNumber:'a',teamId:'10',team:'F2a',...overrides});
const teams=[{id:'f2',externalIds:['10','20'],aliases:['F2','F2a','F2b']}];
test('collapses explicitly mapped subteams without losing source rows',()=>{
 const entry={member:member(),playerRows:[player(),player({teamId:'20',team:'F2b'})]};
 const result=createAssignmentMapper(teams,[])(entry);
 assert.deepEqual(result.assignments,[{kind:'player',targetId:'f2',sourceRole:''}]);
 assert.equal(entry.playerRows.length,2);
});
test('unknown external IDs never fall back to a matching name',()=>{
 const result=createAssignmentMapper(teams,[])({member:member(),playerRows:[player({teamId:'unknown'})]});
 assert.equal(result.assignments.length,0); assert.equal(result.unresolved[0].reason,'unmapped');
});
test('ambiguous external and alias mappings require review',()=>{
 const map=createAssignmentMapper([...teams,{id:'other',externalIds:['10'],aliases:['F2']}],[]);
 assert.equal(map({member:member(),playerRows:[player()]}).unresolved[0].reason,'ambiguous');
 assert.equal(map({member:member(),playerRows:[]}).unresolved[0].reason,'ambiguous');
});
test('blank mappings do not assign unnamed staff or functions',()=>{
 const m=member({player:{active:false,team:''},staff:{active:true,team:'',function:''},functionary:{active:true,function:''}});
 const r=createAssignmentMapper([{id:'x',externalIds:[''],aliases:[' ']}],[{id:'y',aliases:['']}])({member:m,playerRows:[]});
 assert.equal(r.assignments.length,0);assert.equal(r.unresolved.length,2);
});
test('keeps independent trainer staff and functionary roles',()=>{
 const m=member({trainer:{active:true,team:'  f2  '},staff:{active:true,team:'F2',function:'Assistant'},functionary:{active:true,function:' Secretary '}});
 const r=createAssignmentMapper(teams,[{id:'secretary',aliases:['secretary']}])({member:m,playerRows:[]});
 assert.deepEqual(r.assignments.map(a=>a.kind),['player','trainer','staff','functionary']);
});
test('existing identity matching tolerates date whitespace',()=>{
 const [r]=resolveExisting([{...member(),birthDate:' 01.01.2000 '}],[{id:'existing',firstName:'Test',lastName:'Mueller',birthDate:'2000-01-01'}]);
 assert.equal(r.action,'match');assert.equal(r.targetId,'existing');
});
test('existing identity conflicts and competing source records cannot auto-merge',()=>{
 assert.equal(resolveExisting([member()],[{id:'x',externalPersonId:'1',firstName:'Other',lastName:'Mueller',birthDate:'2000-01-01'}])[0].action,'review');
 assert.ok(resolveExisting([member(),member({personId:'2'})],[]).every(r=>r.action==='review'));
});
test('reconciliation rejects invalid dates competing passes and ambiguous members',()=>{
 assert.equal(reconcileClubcorner([member()],[player({birthDate:'31.02.2000'})]).unresolved[0].reason,'missing-identity');
 assert.equal(reconcileClubcorner([member()],[player(),player({passNumber:'b'})]).matchedPassNumbers,0);
 assert.equal(reconcileClubcorner([member(),member({personId:'2'})],[player()]).unresolved[0].reason,'ambiguous');
});
test('10,000 members resolve against 1,000 teams with one reusable index',()=>{
 const map=createAssignmentMapper(Array.from({length:1000},(_,i)=>({id:String(i),externalIds:[String(i)],aliases:['Team '+i]})),[]);
 for(let i=0;i<10000;i++) assert.equal(map({member:member(),playerRows:[player({teamId:String(i%1000)})]}).assignments[0].targetId,String(i%1000));
});


test('bounded repeated registrations preserve every contact row and input order without coalescing pass identities',()=>{
 const records=Array.from({length:12000},(_,i)=>player({teamId:String(i%3),email:'fictional-'+i+'@example.invalid'}));
 const m=member();
 const result=reconcileClubcorner([m],records);
 assert.equal(result.matchedPassNumbers,1);assert.deepEqual(result.unresolved,[]);
 assert.equal(result.members[0].member,m);
 assert.equal(result.members[0].playerRows.length,records.length);
 for(let i=0;i<records.length;i++)assert.equal(result.members[0].playerRows[i],records[i]);
 assert.equal(records.length,12000);
 const replay=reconcileClubcorner([m],records);
 assert.deepEqual(replay,result);
});
test('all competing pass references and ambiguous member identity groups remain held at source limits',()=>{
 const records=Array.from({length:12000},(_,i)=>player({passNumber:'pass-'+i}));
 const result=reconcileClubcorner([member()],records);
 assert.equal(result.matchedPassNumbers,0);assert.deepEqual(result.members[0].playerRows,[]);
 assert.deepEqual(result.unresolved,records.map(({passNumber})=>({passNumber,reason:'multiple-pass-numbers'})));
 const identities=Array.from({length:2000},(_,i)=>member({personId:String(i)}));
 const ambiguous=reconcileClubcorner(identities,records);
 assert.equal(ambiguous.matchedPassNumbers,0);
 assert.ok(ambiguous.members.every(entry=>entry.playerRows.length===0));
 assert.deepEqual(ambiguous.unresolved,records.map(({passNumber})=>({passNumber,reason:'ambiguous'})));
});

test('a malformed row still takes precedence over a conflicting identity within the same pass',()=>{
 const a=player(),b=player({firstName:'Other'}),c=player({birthDate:'31.02.2000'});
 assert.deepEqual(reconcileClubcorner([member()],[a,b]).unresolved,[{passNumber:'a',reason:'conflicting-identity'}]);
 for(const rows of [[a,b,c],[c,a,b],[b,c,a]]){
  const result=reconcileClubcorner([member()],rows);
  assert.deepEqual(result.unresolved,[{passNumber:'a',reason:'missing-identity'}]);
  assert.equal(result.members[0].playerRows.length,0);
 }
});
