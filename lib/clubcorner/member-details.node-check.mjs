import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planClubcornerMemberDetails as plan} from './plan-member-details.ts';
const member=(o={})=>({personId:'001',membership:{active:false,type:'',since:''},player:{active:true},trainer:{active:true},guardians:[],...o});
const options=(o={})=>({today:'2026-12-14',subjectPersonId:'child',membershipTypes:[{source:'Passiv-Mitglied',target:'PASSIVE_MEMBER'}],existingMemberships:[],guardianResolutions:[],tenantGuardianPersonIds:[],existingGuardianLinks:[],...o});
const membership={active:true,type:'Passiv-Mitglied',since:'01.08.2024'};
test('playing and trainer roles do not invent a club membership',()=>{assert.deepEqual(plan(member(),options()).memberships,[]);assert.equal(plan(member(),options()).executionReady,false);});
test('explicit mapped type and real source date produce canonical membership',()=>{
 assert.deepEqual(plan(member({membership}),options()).memberships,[{action:'create',sourceType:'Passiv-Mitglied',membershipType:'PASSIVE_MEMBER',status:'ACTIVE',startsAt:'2024-08-01'}]);
});
test('unknown category missing future or invalid dates require review',()=>{
 for(const m of [{...membership,type:'Unknown'},{...membership,since:''},{...membership,since:'31.02.2020'},{...membership,since:'01.01.2027'}])assert.equal(plan(member({membership:m}),options()).requiresReview,true);
});
test('repeated membership links existing record and preserves manual status',()=>{
 const existing={id:'m',membershipType:'PASSIVE_MEMBER',status:'ACTIVE',startsAt:'2024-08-01'};
 assert.equal(plan(member({membership}),options({existingMemberships:[existing]})).memberships[0].action,'link');
 assert.equal(plan(member({membership}),options({existingMemberships:[{...existing,status:'ENDED'}]})).requiresReview,true);
 assert.equal(plan(member({membership:{...membership,active:false}}),options()).memberships[0].status,'INACTIVE');
});
test('a shared guardian mailbox never automatically matches or creates a person',()=>{
 const m=member({guardians:[{sourceSlot:1,name:'Synthetic Parent',email:'family@example.invalid',phone:''}]});
 assert.equal(plan(m,options()).issues[0].reason,'guardian-person-review-required');
});
test('explicit tenant guardian resolution preserves secondary export slot',()=>{
 const m=member({guardians:[{sourceSlot:2,name:'Parent',email:'',phone:''}]});
 const r=plan(m,options({guardianResolutions:[{slot:2,guardianPersonId:'parent'}],tenantGuardianPersonIds:['parent']}));
 assert.deepEqual(r.guardians,[{action:'create',guardianPersonId:'parent',relationshipType:'LEGAL_GUARDIAN',isPrimary:false,sourceSlot:2}]);
});
test('foreign self and duplicate guardian targets are rejected',()=>{
 const m=member({guardians:[{sourceSlot:1,name:'A'},{sourceSlot:2,name:'B'}]});
 for(const id of ['foreign','child'])assert.ok(plan(m,options({guardianResolutions:[{slot:1,guardianPersonId:id}],tenantGuardianPersonIds:['child']})).requiresReview);
 assert.ok(plan(m,options({guardianResolutions:[{slot:1,guardianPersonId:'parent'},{slot:2,guardianPersonId:'parent'}],tenantGuardianPersonIds:['parent']})).issues.some(i=>i.reason==='duplicate-guardian-target'));
});
test('existing guardian relationship types and primary contacts are not overwritten',()=>{
 const m=member({guardians:[{sourceSlot:1,name:'A'}]});const o=options({guardianResolutions:[{slot:1,guardianPersonId:'parent'}],tenantGuardianPersonIds:['parent'],existingGuardianLinks:[{guardianPersonId:'parent',relationshipType:'OTHER',isPrimary:true}]});
 assert.equal(plan(m,o).issues[0].reason,'existing-guardian-link-needs-review');
 const r=plan(m,{...o,existingGuardianLinks:[{guardianPersonId:'parent',relationshipType:'LEGAL_GUARDIAN',isPrimary:false}]});assert.equal(r.guardians[0].action,'link');assert.equal(r.guardians[0].isPrimary,false);
});

