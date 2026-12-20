import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {inspectSource} from "./inspect-clubcorner-source.mjs";
import {memberHeaders, playerHeaders, parseClubcornerMembers, parseClubcornerPlayers} from "../../lib/clubcorner/parse-exports.ts";

const date = "2026-12-20";
function member(id, birthDate, email = "", guardianEmails = []) {
  return {personId: id, firstName: "Fictional", lastName: "Person" + id,
    birthDate, email, businessEmail: "", guardians: guardianEmails.map((value, i) => ({sourceSlot:i+1, email: value, name:"", phone:""}))};
}

test("does not substitute a child's address or an adult's guardian at the boundary", () => {
  const report = inspectSource([
    member("1", "21.12.2008", "own@example.invalid"),
    member("2", "2008-12-20", "", ["other@example.invalid"]),
    member("3", "31.02.2000", "bad@example.invalid"),
    member("4", "2027-01-01", "future@example.invalid"),
  ], [], date);
  assert.equal(report.ageRelevantMailboxes.personAddressPairs, 0);
  assert.equal(report.byAge.unknown.people, 2);
  assert.equal(report.exceptions.minorsWithOnlyOwnEmail, 1);
  assert.equal(report.exceptions.adultsWithOnlyGuardianEmail, 1);
  assert.equal(report.authority, "NOT_VERIFIED");
  assert.throws(() => inspectSource([], [], date));
  assert.throws(() => inspectSource([member("1", date)], [], "2026-02-29"));
});

test("deduplicates within a person, preserves siblings and flags local-part case variants", () => {
  const report = inspectSource([
    member("1", "2018-01-01", "family@EXAMPLE.invalid", ["family@example.invalid", "Family@example.invalid"]),
    member("2", "2019-01-01", "", ["family@example.invalid"]),
    member("3", "2001-01-01", "bad address"),
  ], [], date);
  assert.deepEqual(report.ageRelevantMailboxes, {personAddressPairs: 3, distinct: 2, shared: 1});
  assert.equal(report.exceptions.invalidMemberFields, 1);
  assert.equal(report.exceptions.repeatedMemberFields, 1);
  assert.equal(report.exceptions.withoutEmail, 1);
  assert.equal(report.exceptions.ageRelevantCaseVariantSubjects, 1);
  assert.doesNotMatch(JSON.stringify(report), /Fictional|Person1|family|@|2018-01/i);
});

test("preserves canonically distinct local parts and flags them for source review", () => {
  const composed = "é@example.invalid";
  const decomposed = "e\u0301@example.invalid";
  const report = inspectSource([
    member("1", "2018-01-01", "", [composed, decomposed]),
  ], [], date);
  assert.deepEqual(report.ageRelevantMailboxes, {personAddressPairs: 2, distinct: 2, shared: 0});
  assert.equal(report.byAge.minor.multiple, 1);
  assert.equal(report.exceptions.repeatedMemberFields, 0);
  assert.equal(report.exceptions.unicodeVariantSubjects, 1);
  assert.equal(report.exceptions.ageRelevantUnicodeVariantSubjects, 1);
  assert.doesNotMatch(JSON.stringify(report), /é|e\\u0301|@example/i);
});

test("a matched player-only address is a discrepancy, never a fallback recipient", () => {
  const m = member("8", "01.01.1990");
  const p = {...m, passNumber: "123", email: "player@example.invalid"};
  const report = inspectSource([m], [p, p, {...p, lastName: "Unmatched", passNumber: "124"}], date);
  assert.equal(report.matchedPassNumbers, 1);
  assert.deepEqual(report.unresolved, {unmatched: 1});
  assert.equal(report.exceptions.additionalMatchedPlayerPairs, 1);
  assert.equal(report.combinedSourceMailboxes.distinct, 1);
  assert.equal(report.ageRelevantMailboxes.distinct, 0);
});

test("a canonically different matched player mailbox stays an additional source exception", () => {
  const m = member("9", "01.01.1990", "é@example.invalid");
  const p = {...m, passNumber: "129", email: "e\u0301@example.invalid"};
  const report = inspectSource([m], [p], date);
  assert.equal(report.exceptions.additionalMatchedPlayerPairs, 1);
  assert.deepEqual(report.combinedSourceMailboxes, {personAddressPairs: 2, distinct: 2, shared: 0});
  assert.equal(report.exceptions.unicodeVariantSubjects, 1);
});

test("CLI errors never echo private paths or parser input", () => {
  const path = fileURLToPath(new URL("./inspect-clubcorner-source.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [path, "private-fixture-name", "other", date], {encoding:"utf8"});
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /Cannot inspect exports/);
  assert.doesNotMatch(result.stderr, /private-fixture-name/);
});

test("CLI parses a synthetic export pair and emits counts without addresses", () => {
  const directory = mkdtempSync(join(tmpdir(), "sce-contact-coverage-"));
  try {
    const members = Array(memberHeaders.length).fill("");
    members[0] = "SyntheticSurname"; members[2] = "SyntheticGiven"; members[4] = "person-1";
    members[11] = "private@example.invalid"; members[24] = "01.01.1990";
    const players = Array(playerHeaders.length).fill("");
    players[0] = "SyntheticSurname"; players[2] = "SyntheticGiven"; players[10] = "second@example.invalid";
    players[23] = "01.01.1990"; players[24] = "123456";
    const memberPath = join(directory, "members.csv"), playerPath = join(directory, "players.csv");
    writeFileSync(memberPath, memberHeaders.join(";") + "\n" + members.join(";"));
    writeFileSync(playerPath, playerHeaders.join(";") + "\n" + players.join(";"));
    const script = fileURLToPath(new URL("./inspect-clubcorner-source.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [script, memberPath, playerPath, date], {encoding:"utf8"});
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.members, 1); assert.equal(report.playerRows, 1);
    assert.equal(report.exceptions.additionalMatchedPlayerPairs, 1);
    assert.doesNotMatch(result.stdout, /private@|second@|SyntheticSurname|SyntheticGiven|person-1|123456/i);
  } finally { rmSync(directory, {recursive:true, force:true}); }
});


test("reports every valid archive-changing source mailbox and whole affected subject, including without a second variant", () => {
  const composed = "é@example.invalid", decomposed = "e\u0301@example.invalid";
  const a = member("1", "2018-01-01", "", [decomposed, "same@example.invalid"]);
  const b = member("2", "2000-01-01", "same@example.invalid");
  const c = member("3", "2000-01-01", composed, ["é@EXAMPLE.invalid"]);
  const p = {...b, passNumber: "123", email: decomposed, businessEmail: "e\u0301@EXAMPLE.invalid"};
  const report = inspectSource([a,b,c], [p,p], date);
  assert.deepEqual(report.combinedSourceMailboxes, {personAddressPairs: 5, distinct: 3, shared: 2});
  assert.equal(report.exceptions.unicodeVariantSubjects, 0);
  assert.equal(report.exceptions.archiveChangingSubjects, 2);
  assert.equal(report.exceptions.archiveChangingPairs, 2);
  assert.equal(report.exceptions.allPairsOnArchiveChangingSubjects, 4);
  assert.equal(report.authority, "NOT_VERIFIED");
  assert.doesNotMatch(JSON.stringify(report), /Fictional|Person[123]|é|e\\u0301|@example/i);
});

test("maximum registration count keeps contact coverage per subject and never counts held player identities", () => {
  const first=member("1","2018-01-01","",["family@example.invalid"]);
  const second=member("2","2019-01-01","",["family@EXAMPLE.invalid"]);
  const matched=Array.from({length:11998},(_,index)=>({...first,passNumber:"matched",
    email:index%2?"extra@EXAMPLE.invalid":"extra@example.invalid",
    team:"F2"+["a","b","c"][index%3]}));
  const invalid={...second,passNumber:"held",email:"unknown@example.invalid"};
  const conflicting={...invalid,firstName:"Other"};
  const result=inspectSource([first,second],[...matched,invalid,conflicting],date);
  assert.equal(result.playerRows,12000);
  assert.equal(result.matchedPassNumbers,1);
  assert.deepEqual(result.unresolved,{ "conflicting-identity":1 });
  assert.deepEqual(result.combinedSourceMailboxes,{personAddressPairs:3,distinct:2,shared:1});
  assert.equal(result.exceptions.additionalMatchedPlayerPairs,1);
  assert.equal(result.authority,"NOT_VERIFIED");
  assert.doesNotMatch(JSON.stringify(result),/family@|extra@|unknown@|Fictional|Person[12]/);
});

test("contacts-only offline aggregate distinguishes held source identities, archive and snapshot limits from descriptive coverage", async () => {
  const {registerHooks}=await import("node:module");
  const hooks=registerHooks({resolve(specifier,context,next){
    if(context.parentURL?.includes("/lib/")&&specifier.startsWith(".")&&!/\.(?:mjs|ts|js)$/.test(specifier))
      return next(new URL(specifier+".ts",context.parentURL).href,context);
    return next(specifier,context);
  }});
  let inspectUpload;
  try { ({inspectClubcornerUpload:inspectUpload}=await import("../../lib/clubcorner/upload-preview.ts")); }
  finally {hooks.deregister();}
  const makeMember=(id,lastName,email,{dob="01.01.2000",phone="",guardian=""}={})=>{
    const row=Array(memberHeaders.length).fill("");
    row[0]=lastName;row[2]="Fictional";row[4]=id;row[11]=email;row[13]=guardian;row[15]=phone;row[24]=dob;
    return row;
  };
  const makePlayer=(lastName,pass,email,phone="",team="F2a")=>{
    const row=Array(playerHeaders.length).fill("");
    row[0]=lastName;row[2]="Fictional";row[10]=email;row[14]=phone;row[23]="01.01.2000";row[24]=pass;row[40]=team;
    return row;
  };
  const members=[
    makeMember("one","One","family@EXAMPLE.invalid"),
    makeMember("two","Two","family@example.invalid"),
    makeMember("three","Three","invalid@ example.invalid",{guardian:"other@example.invalid"}),
    makeMember("four","Four","capacity@example.invalid"),
    makeMember("five","Competing","competing1@example.invalid"),
    makeMember("six","Competing","competing2@example.invalid"),
    makeMember("seven","Seven","e\u0301@example.invalid",{phone:"x".repeat(101)}),
    makeMember("eight","Eight",""),
    makeMember("nine","Nine","exact-limit@example.invalid"),
    makeMember("ten","Ten","invalid-birth@example.invalid",{dob:"31.02.2000"}),
  ];
  const players=[
    ...Array.from({length:37},(_,i)=>makePlayer("Two","pass-two","additional@example.invalid","","F2"+["a","b","c"][i%3])),
    ...Array.from({length:37},(_,i)=>makePlayer("Four","pass-four","capacity@example.invalid",String(i))),
    ...Array.from({length:36},(_,i)=>makePlayer("Nine","pass-nine","exact-limit@example.invalid",String(i))),
  ];
  const csv=(header,rows)=>Buffer.from([header,...rows].map(row=>row.join(";")).join("\n"));
  const files={members:csv(memberHeaders,members),players:csv(playerHeaders,players),holdUnresolved:true,selection:"contacts"};
  const result=inspectSource(parseClubcornerMembers(files.members),parseClubcornerPlayers(files.players),date);
  const {preview}=await inspectUpload("synthetic",async()=>files,1,{
    authorize:async()=>({tenantId:"synthetic",today:date}),
    loadSnapshot:async()=>({tenantId:"synthetic",people:[],teams:[]}),
  });
  const review=result.contactsOnlySourceReview;
  assert.equal(review.status,"TENANT_REVIEW_REQUIRED");
  assert.equal(review.heldPeople,6);
  assert.equal(review.withoutSourceHold,4);
  assert.deepEqual(review.holdReasons,{"contact-data-review":2,"invalid-email":1,"contact-source-limit":1,"identity:competing-source-records":2,"identity:invalid-identity":1});
  assert.deepEqual(review.withoutSourceHoldMailboxes,{personAddressPairs:4,distinct:3,shared:1});
  assert.equal(review.heldPeople,preview.holdReview.heldPeople);
  assert.equal(review.withoutSourceHold,preview.holdReview.includedPeople);
  assert.equal(review.withoutSourceHoldMailboxes.personAddressPairs,preview.summary.contactCoverage.personAddresses);
  assert.equal(review.withoutSourceHoldMailboxes.distinct,preview.summary.contactCoverage.distinctAddresses);
  assert.equal(review.withoutSourceHoldMailboxes.shared,preview.summary.contactCoverage.sharedAddresses);
  assert.equal(preview.rows.every(r=>r.guardianCount===0&&r.teams.length===0),true);
  const actualReasons={};
  for(const row of preview.rows)for(const reason of row.reasons)actualReasons[reason]=(actualReasons[reason]??0)+1;
  assert.deepEqual(review.holdReasons,actualReasons);
  assert.equal(result.exceptions.invalidMemberFields,1);
  assert.equal(result.authority,"NOT_VERIFIED");
  assert.doesNotMatch(JSON.stringify(result),/Fictional|family@|capacity@|additional@|invalid@|pass-two|Competing/);
});

test("contacts-only source report keeps source review explicitly bounded without granting tenant readiness",()=>{
 const result=inspectSource([member("1","2000-01-01","valid@example.invalid")],[],date);
 assert.equal(result.contactsOnlySourceReview.status,"TENANT_REVIEW_REQUIRED");
 assert.equal(result.contactsOnlySourceReview.heldPeople,0);
 assert.equal(result.contactsOnlySourceReview.withoutSourceHold,1);
 assert.deepEqual(result.contactsOnlySourceReview.withoutSourceHoldMailboxes,{personAddressPairs:1,distinct:1,shared:0});
 assert.equal(result.authority,"NOT_VERIFIED");
});

test("source checker does not treat inline domain whitespace as a valid source mailbox",()=>{
  const a=member("1","2000-01-01","family@EXAMPLE.invalid");
  a.businessEmail="second@ example.invalid";
  const b=member("2","2001-01-01","family@example.invalid");
  const player={...a,passNumber:"123",email:"third@\u00a0example.invalid",businessEmail:"work@example.invalid"};
  const report=inspectSource([a,b],[player,player],date);
  assert.equal(report.exceptions.invalidMemberFields,1);
  assert.equal(report.exceptions.invalidMatchedPlayerFields,2);
  assert.equal(report.exceptions.additionalMatchedPlayerPairs,1);
  assert.deepEqual(report.allMemberMailboxes,{personAddressPairs:2,distinct:1,shared:1});
  assert.deepEqual(report.combinedSourceMailboxes,{personAddressPairs:3,distinct:2,shared:1});
  assert.equal(report.authority,"NOT_VERIFIED");
  assert.doesNotMatch(JSON.stringify(report),/family@|second@|third@|work@|Fictional/);
});


test("whole-source row and reference rejection stays distinguishable from individual source holds",()=>{
 const members=Array.from({length:2001},(_,i)=>member("person-"+i,"2000-01-01"));
 const tooMany=inspectSource(members,[],date);
 assert.equal(tooMany.contactsOnlySourceReview.rowLimitsMet,false);
 assert.equal(tooMany.contactsOnlySourceReview.status,"TENANT_REVIEW_REQUIRED");
 const valid=member("person","2000-01-01","valid@example.invalid");
 const badRef={...valid,passNumber:"bad\u0000reference"};
 const bad=inspectSource([valid],[badRef],date);
 assert.equal(bad.contactsOnlySourceReview.rowLimitsMet,true);
 assert.equal(bad.contactsOnlySourceReview.sourceReferencesValid,false);
 assert.equal(bad.contactsOnlySourceReview.status,"TENANT_REVIEW_REQUIRED");
 assert.doesNotMatch(JSON.stringify(bad),/bad\\u0000reference|valid@|Fictional/);
});


test("capacity hold never hides a malformed later matched snapshot",()=>{
 const subject=member("one","2000-01-01","one@example.invalid");
 const unique=Array.from({length:37},(_,i)=>({...subject,passNumber:"pass",phones:{private:String(i)}}));
 const invalid={...subject,passNumber:"pass",phones:{private:"x".repeat(101)}};
 const over=inspectSource([subject],unique,date);
 assert.deepEqual(over.contactsOnlySourceReview.holdReasons,{"contact-source-limit":1});
 for(const rows of [[...unique,invalid],[invalid,...unique]]){
  const held=inspectSource([subject],rows,date);
  assert.deepEqual(held.contactsOnlySourceReview.holdReasons,{"contact-data-review":1});
  assert.equal(held.contactsOnlySourceReview.heldPeople,1);
 }
});


test("NFC expansion beyond canonical field capacity holds member and matched player archives before graph construction",async()=>{
 const {registerHooks}=await import("node:module");
 const hooks=registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.includes("/lib/")&&specifier.startsWith(".")&&!/\.(?:mjs|ts|js)$/.test(specifier))
   return next(new URL(specifier+".ts",context.parentURL).href,context);
  return next(specifier,context);
 }});
 let inspectUpload,buildGraph,normalizeSnapshot;
 try{
  ({inspectClubcornerUpload:inspectUpload}=await import("../../lib/clubcorner/upload-preview.ts"));
  ({buildReviewedClubcornerGraph:buildGraph}=await import("../../lib/clubcorner/build-reviewed-graph.ts"));
  ({normalizeImportContactSnapshot:normalizeSnapshot}=await import("../../lib/people/import-contacts.ts"));
 }finally{hooks.deregister();}
 const expanding="\u0344";
 const makeMember=(id,name,street="")=>{
  const row=Array(memberHeaders.length).fill("");
  row[0]=name;row[2]="Synthetic";row[4]=id;row[5]=street;row[11]="shared@example.invalid";row[24]="01.01.2000";
  return row;
 };
 const makePlayer=(name,pass,phone,team)=>{
  const row=Array(playerHeaders.length).fill("");
  row[0]=name;row[2]="Synthetic";row[10]="shared@example.invalid";row[14]=phone;row[23]="01.01.2000";row[24]=pass;row[40]=team;
  return row;
 };
 const members=[
  makeMember("member-expanded","Expanded",expanding.repeat(251)),
  makeMember("player-expanded","Player"),
  makeMember("safe","Safe",expanding.repeat(250)),
 ];
 const players=[
  makePlayer("Player","pass-player","123","F2a"),
  makePlayer("Player","pass-player",expanding.repeat(51),"F2b"),
  makePlayer("Safe","pass-safe",expanding.repeat(50),"F2a"),
  makePlayer("Safe","pass-safe",expanding.repeat(50),"F2b"),
  makePlayer("Safe","pass-safe",expanding.repeat(50),"F2c"),
 ];
 const csv=(headers,rows)=>Buffer.from([headers,...rows].map(r=>r.join(";")).join("\n"));
 const files={members:csv(memberHeaders,members),players:csv(playerHeaders,players),selection:"contacts",holdUnresolved:true};
 const report=inspectSource(parseClubcornerMembers(files.members),parseClubcornerPlayers(files.players),date);
 const {preview,source}=await inspectUpload("synthetic",async()=>files,1,{
  authorize:async()=>({tenantId:"synthetic",today:date}),loadSnapshot:async()=>({tenantId:"synthetic",people:[],teams:[]})
 });
 assert.equal(report.contactsOnlySourceReview.heldPeople,2);
 assert.deepEqual(report.contactsOnlySourceReview.holdReasons,{"contact-data-review":2});
 assert.equal(preview.holdReview.heldPeople,2);assert.equal(preview.holdReview.includedPeople,1);
 assert.deepEqual(preview.rows.map(row=>row.reasons),[["contact-data-review"],["contact-data-review"],[]]);
 assert.deepEqual(report.contactsOnlySourceReview.withoutSourceHoldMailboxes,{personAddressPairs:1,distinct:1,shared:0});
 assert.equal(report.authority,"NOT_VERIFIED");
 assert.doesNotMatch(JSON.stringify(report),/shared@|Synthetic|member-expanded|player-expanded|pass-player/);
 const graph=buildGraph(source);
 assert.equal(graph.contactReviewOnly,true);
 assert.deepEqual(graph.entries.map(e=>e.member.personId),["safe"]);
 assert.equal(graph.entries[0].contactSources.length,1);
 const archived=graph.entries[0].contactSources[0];
 assert.deepEqual(normalizeSnapshot(archived),archived);
 assert.equal(archived.phones.private.length,100);
 assert.deepEqual(graph.entries[0].players,[]);assert.deepEqual(graph.entries[0].guardianResolutions,[]);
 assert.deepEqual(buildGraph(source),graph);
});


test("normalized contact bounds hold the whole subject before graph archival and keep other F2 rows independent",async()=>{
 const {registerHooks}=await import("node:module");
 const hooks=registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.includes("/lib/")&&specifier.startsWith(".")&&!/\.(?:mjs|ts|js)$/.test(specifier))return next(new URL(specifier+".ts",context.parentURL).href,context);
  return next(specifier,context);
 }});
 let inspectUpload,buildGraph,normalize;
 try{
  ({inspectClubcornerUpload:inspectUpload}=await import("../../lib/clubcorner/upload-preview.ts"));
  ({buildReviewedClubcornerGraph:buildGraph}=await import("../../lib/clubcorner/build-reviewed-graph.ts"));
  ({normalizeImportContactSnapshot:normalize}=await import("../../lib/people/import-contacts.ts"));
 }finally{hooks.deregister();}
 const expansion="\u0344";
 const memberRow=(id,last,street,guardian)=>{
  const row=Array(memberHeaders.length).fill("");row[0]=last;row[2]="Fictional";row[4]=id;row[5]=street;row[11]="shared@example.invalid";row[13]=guardian;row[24]="01.01.2000";return row;
 };
 const playerRow=(last,pass,phone,team)=>{
  const row=Array(playerHeaders.length).fill("");row[0]=last;row[2]="Fictional";row[10]="player@example.invalid";row[14]=phone;row[23]="01.01.2000";row[24]=pass;row[40]=team;return row;
 };
 const memberRows=[memberRow("ok","Boundary",expansion.repeat(250),"parent@example.invalid"),memberRow("bad-member","Overflow",expansion.repeat(251),"parent@example.invalid"),memberRow("bad-player","PlayerOverflow","","")];
 const playerRows=[...["F2a","F2b","F2c"].map(team=>playerRow("Boundary","pass-ok",expansion.repeat(50),team)),playerRow("PlayerOverflow","pass-bad",expansion.repeat(51),"F2a")];
 const csv=(header,rows)=>Buffer.from([header,...rows].map(row=>row.join(";")).join("\n"));
 const files={members:csv(memberHeaders,memberRows),players:csv(playerHeaders,playerRows),holdUnresolved:true,selection:"contacts"};
 const report=inspectSource(parseClubcornerMembers(files.members),parseClubcornerPlayers(files.players),date);
 const {preview,source}=await inspectUpload("synthetic",async()=>files,1,{authorize:async()=>({tenantId:"synthetic",today:date}),loadSnapshot:async()=>({tenantId:"synthetic",people:[],teams:[]})});
 assert.equal(report.contactsOnlySourceReview.heldPeople,2);
 assert.deepEqual(report.contactsOnlySourceReview.holdReasons,{"contact-data-review":2});
 assert.deepEqual(report.contactsOnlySourceReview.withoutSourceHoldMailboxes,{personAddressPairs:3,distinct:3,shared:0});
 assert.equal(report.contactsOnlySourceReview.status,"TENANT_REVIEW_REQUIRED");
 assert.equal(report.authority,"NOT_VERIFIED");
 assert.equal(preview.holdReview.heldPeople,2);assert.equal(preview.holdReview.includedPeople,1);
 assert.equal(preview.summary.contactCoverage.personAddresses,3);
 assert.deepEqual(preview.rows.filter(r=>r.reasons.length).map(r=>r.reasons),[["contact-data-review"],["contact-data-review"]]);
 const graph=buildGraph(source);assert.equal(graph.contactReviewOnly,true);assert.equal(graph.entries.length,1);
 const entry=graph.entries[0];assert.equal(entry.member.personId,"ok");assert.deepEqual(entry.guardianResolutions,[]);assert.deepEqual(entry.players,[]);assert.deepEqual(entry.staff,[]);
 assert.equal(entry.contactSources.length,1);assert.deepEqual(normalize(entry.contactSources[0]),entry.contactSources[0]);
 assert.doesNotMatch(JSON.stringify(report),/shared@|player@|parent@|Fictional|pass-ok|bad-member/);
});
