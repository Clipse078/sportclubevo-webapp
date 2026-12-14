import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyClubcornerTeamChoices as apply} from './review-team-choices.ts';
const entry=(id='001',issues=[{kind:'player',source:'10',reason:'unmapped'}])=>({member:{personId:id,staff:{function:'Assistenz'}},assignments:[],unresolved:issues,playerRows:[{teamId:'10'}]});
const preview=(entries=[entry()])=>({entries,summary:{unresolvedPlayers:0,unresolvedAssignments:entries.reduce((n,e)=>n+e.unresolved.length,0),missingContact:0},executionReady:false,requiresReview:true});
const targets=[{id:'season-a',name:'F2 · Synthetic Season'}];
const choice=(o={})=>({kind:'player',source:'10',teamSeasonId:'season-a',...o});
test('explicit source choice resolves all affected people without modifying input',()=>{
 const source=preview([entry('1'),entry('2')]);const r=apply(source,[choice()],targets);
 assert.equal(r.summary.unresolvedAssignments,0);assert.ok(r.entries.every(e=>e.assignments[0].targetId==='season-a'));
 assert.equal(source.entries[0].assignments.length,0);assert.equal(r.teamReview.sources[0].affectedPeople,2);assert.equal(r.executionReady,false);
});
test('reviewed subteam grouping deduplicates canonical assignment and retains source IDs',()=>{
 const e=entry('1',[{kind:'player',source:'10',reason:'unmapped'},{kind:'player',source:'20',reason:'unmapped'}]);e.playerRows.push({teamId:'20'});
 const r=apply(preview([e]),[choice(),choice({source:'20'})],targets);assert.equal(r.entries[0].assignments.length,1);assert.equal(r.entries[0].playerRows.length,2);
});
test('trainer and staff choices retain independent kinds and staff source role',()=>{
 const e=entry('1',[{kind:'trainer',source:'F2',reason:'ambiguous'},{kind:'staff',source:'F2',reason:'unmapped'}]);
 const r=apply(preview([e]),[choice({kind:'trainer',source:'F2'}),choice({kind:'staff',source:'F2'})],targets);
 assert.deepEqual(r.entries[0].assignments.map(a=>[a.kind,a.sourceRole]),[['trainer',''],['staff','Assistenz']]);
});
test('foreign missing unsupported and duplicate choices are rejected',()=>{
 for(const choices of [[choice({teamSeasonId:'foreign'})],[choice({kind:'functionary'})],[choice({source:''})],[choice(),choice()]])assert.throws(()=>apply(preview(),choices,targets));
});
test('authoritative mappings cannot be overwritten with a stale review choice',()=>{
 const e=entry('1',[]);e.assignments=[{kind:'player',targetId:'canonical',sourceRole:''}];
 assert.throws(()=>apply(preview([e]),[choice()],targets),/Stale/);
});
test('blank source and organisational issues remain unresolved',()=>{
 const e=entry('1',[{kind:'player',source:'',reason:'unmapped'},{kind:'functionary',source:'Board',reason:'unmapped'}]);
 const r=apply(preview([e]),[],targets);assert.equal(r.entries[0].unresolved.length,2);assert.equal(r.teamReview.sources.length,0);
});
test('review catalogue is bounded and identifies remaining source count',()=>{
 const rows=Array.from({length:550},(_,i)=>entry(String(i),[{kind:'player',source:String(i),reason:'unmapped'}]));
 const r=apply(preview(rows),[],targets);assert.equal(r.teamReview.sourceCount,550);assert.equal(r.teamReview.sources.length,500);
});
