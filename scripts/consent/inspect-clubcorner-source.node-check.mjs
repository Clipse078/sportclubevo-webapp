import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {inspectSource} from "./inspect-clubcorner-source.mjs";
import {memberHeaders, playerHeaders} from "../../lib/clubcorner/parse-exports.ts";

const date = "2026-12-20";
function member(id, birthDate, email = "", guardianEmails = []) {
  return {personId: id, firstName: "Fictional", lastName: "Person" + id,
    birthDate, email, businessEmail: "", guardians: guardianEmails.map(value => ({email: value}))};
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
