import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {inspectSource} from "./inspect-clubcorner-source.mjs";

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

test("CLI errors never echo private paths or parser input", () => {
  const path = fileURLToPath(new URL("./inspect-clubcorner-source.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [path, "private-fixture-name", "other", date], {encoding:"utf8"});
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /Cannot inspect exports/);
  assert.doesNotMatch(result.stderr, /private-fixture-name/);
});
