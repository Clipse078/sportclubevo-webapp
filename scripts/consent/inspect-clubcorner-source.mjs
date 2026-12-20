import {readFileSync, statSync} from "node:fs";
import {registerHooks} from "node:module";
import {pathToFileURL} from "node:url";
import {parseClubcornerMembers, parseClubcornerPlayers} from "../../lib/clubcorner/parse-exports.ts";
import {reconcileClubcorner} from "../../lib/clubcorner/reconcile.ts";
import {resolveExisting,invalidClubcornerIdentityFields} from "../../lib/clubcorner/resolve-existing.ts";
import {validClubcornerHoldText} from "../../lib/clubcorner/review-holds.ts";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if ((context.parentURL?.endsWith("/lib/consent/email-code-core.ts") &&
        specifier === "../admin/people-access/email-normalize") ||
        (context.parentURL?.endsWith("/lib/clubcorner/contact-snapshot.ts") &&
        ["../people/import-contacts", "../consent/email-code-core", "./upload-contract"].includes(specifier))) {
      return next(new URL(specifier + ".ts", context.parentURL).href, context);
    }
    return next(specifier, context);
  },
});
const {normalizedClubcornerSourceMailbox,clubcornerContactSnapshotReview,changesArchivedConsentMailbox} = await import("../../lib/clubcorner/contact-snapshot.ts");
hooks.deregister();

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function group(raw, asOf) {
  const birth = raw.replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (_, d, m, y) =>
    y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0"));
  if (!validDate(birth) || birth > asOf) return "unknown";
  const years = Number(asOf.slice(0, 4)) - Number(birth.slice(0, 4));
  return years - Number(asOf.slice(5) < birth.slice(5)) >= 18 ? "adult" : "minor";
}

function fields(record) {
  return [record.email, record.businessEmail, ...record.guardians.map(g => g.email)];
}

// Version-one contact snapshots NFC-normalize fields. Identify every valid
// exact source mailbox that this would change, even when no alias is present.
function flagArchiveChange(raw, email, affected) {
  const archived = raw.normalize("NFC");
  if (archived !== raw && normalizedClubcornerSourceMailbox(archived) !== email) affected.add(email);
}

function countMailboxes(counts, unique) {
  for (const email of unique) counts.set(email, (counts.get(email) ?? 0) + 1);
}

function summary(counts) {
  const values = [...counts.values()];
  return {personAddressPairs: values.reduce((sum, n) => sum + n, 0),
    distinct: counts.size, shared: values.filter(n => n > 1).length};
}

// Source coverage only. The source cannot establish authority or a verified recipient.
export function inspectSource(members, players, asOf) {
  if (!validDate(asOf) || !members.length) throw Error("Invalid input");
  const reconciled = reconcileClubcorner(members, players);
  const all = new Map(), relevant = new Map(), combined = new Map();
  // Exactly the source-only part of identity review. Existing tenant matches,
  // active permissions and the actual upload envelope are not available here.
  const identityPlans = resolveExisting(members, []);
  const heldMailboxes = new Map(), withoutSourceHoldMailboxes = new Map();
  const holdReasons = {};
  let heldPeople = 0;
  const bucket = () => ({people: 0, missing: 0, multiple: 0});
  const byAge = {minor: bucket(), adult: bucket(), unknown: bucket()};
  const exceptions = {withoutEmail: 0, invalidMemberFields: 0, repeatedMemberFields: 0,
    multipleAddresses: 0, minorsWithOnlyOwnEmail: 0, adultsWithOnlyGuardianEmail: 0,
    caseVariantSubjects: 0, ageRelevantCaseVariantSubjects: 0,
    unicodeVariantSubjects: 0, ageRelevantUnicodeVariantSubjects: 0,
    archiveChangingSubjects: 0, archiveChangingPairs: 0, allPairsOnArchiveChangingSubjects: 0,
    additionalMatchedPlayerPairs: 0, invalidMatchedPlayerFields: 0};
  for (const [i, {member, playerRows}] of reconciled.members.entries()) {
    const reasons = new Set();
    const snapshotReview = clubcornerContactSnapshotReview(member, playerRows);
    if (snapshotReview) reasons.add(snapshotReview);
    const identity = identityPlans[i];
    if (invalidClubcornerIdentityFields(member, playerRows[0]?.passNumber)) reasons.add("identity:invalid-identity");
    else if (identity.action === "review") reasons.add("identity:" + identity.reason);
    const age = group(member.birthDate, asOf);
    const totals = byAge[age];
    totals.people++;
    const addresses = new Set(), candidates = new Set(), archiveChanges = new Set();
    for (const [i, raw] of fields(member).entries()) {
      if (!raw) continue;
      if (changesArchivedConsentMailbox(raw)) reasons.add("contact-data-review");
      // Match consent delivery identity exactly: domain casing is normalized,
      // while the mailbox local part and its Unicode composition are preserved.
      const email = normalizedClubcornerSourceMailbox(raw);
      if (!email) { exceptions.invalidMemberFields++; reasons.add("invalid-email"); continue; }
      flagArchiveChange(raw, email, archiveChanges);
      if (addresses.has(email)) exceptions.repeatedMemberFields++;
      addresses.add(email);
      if ((age === "minor" && i >= 2) || (age === "adult" && i < 2)) candidates.add(email);
    }
    if (!addresses.size) exceptions.withoutEmail++;
    if (addresses.size > 1) exceptions.multipleAddresses++;
    if (candidates.size > 1) totals.multiple++;
    if (!candidates.size) {
      totals.missing++;
      if (addresses.size && age === "minor") exceptions.minorsWithOnlyOwnEmail++;
      if (addresses.size && age === "adult") exceptions.adultsWithOnlyGuardianEmail++;
    }
    countMailboxes(all, addresses);
    countMailboxes(relevant, candidates);
    const extra = new Set();
    for (const player of playerRows) {
      for (const raw of fields(player)) {
        if (!raw) continue;
        if (changesArchivedConsentMailbox(raw)) reasons.add("contact-data-review");
        const email = normalizedClubcornerSourceMailbox(raw);
        if (!email) { exceptions.invalidMatchedPlayerFields++; reasons.add("invalid-email"); }
        else {
          flagArchiveChange(raw, email, archiveChanges);
          if (!addresses.has(email)) extra.add(email);
        }
      }
    }
    exceptions.additionalMatchedPlayerPairs += extra.size;
    const union = new Set([...addresses, ...extra]);
    countMailboxes(combined, union);
    if (reasons.size) {
      heldPeople++;
      countMailboxes(heldMailboxes, union);
      for (const reason of reasons) holdReasons[reason] = (holdReasons[reason] ?? 0) + 1;
    } else countMailboxes(withoutSourceHoldMailboxes, union);
    if (archiveChanges.size) {
      exceptions.archiveChangingSubjects++;
      exceptions.archiveChangingPairs += archiveChanges.size;
      exceptions.allPairsOnArchiveChangingSubjects += union.size;
    }
    // Flag possible aliases for review. Never use a folded local part as a routing key.
    const variants = set => new Set([...set].map(e => e.toLowerCase())).size < set.size;
    const unicodeVariants = set => new Set([...set].map(e => e.normalize("NFC"))).size < set.size;
    if (variants(union)) exceptions.caseVariantSubjects++;
    if (variants(candidates)) exceptions.ageRelevantCaseVariantSubjects++;
    if (unicodeVariants(union)) exceptions.unicodeVariantSubjects++;
    if (unicodeVariants(candidates)) exceptions.ageRelevantUnicodeVariantSubjects++;
  }
  const unresolved = {};
  for (const {reason} of reconciled.unresolved) unresolved[reason] = (unresolved[reason] ?? 0) + 1;
  return {scope: "SOURCE_ONLY", authority: "NOT_VERIFIED", asOf, members: members.length,
    playerRows: players.length, matchedPassNumbers: reconciled.matchedPassNumbers,
    unresolvedPassNumbers: reconciled.unresolved.length, unresolved,
    contactsOnlySourceReview: {status:"TENANT_REVIEW_REQUIRED", heldPeople, withoutSourceHold:members.length-heldPeople,
      rowLimitsMet:members.length<=2000 && players.length<=12000,
      sourceReferencesValid:members.every(m=>validClubcornerHoldText(m.personId)) && players.every(p=>validClubcornerHoldText(p.passNumber)),
      holdReasons, heldMailboxes:summary(heldMailboxes), withoutSourceHoldMailboxes:summary(withoutSourceHoldMailboxes)},
    byAge, allMemberMailboxes: summary(all), combinedSourceMailboxes: summary(combined), ageRelevantMailboxes: summary(relevant), exceptions};
}

function input(path) {
  const info = statSync(path);
  if (!info.isFile() || info.size > 10 * 1024 * 1024) throw Error("Invalid input");
  return readFileSync(path);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [members, players, asOf, ...extra] = process.argv.slice(2);
    if (extra.length || !validDate(asOf)) throw Error("Invalid arguments");
    const report = inspectSource(parseClubcornerMembers(input(members)), parseClubcornerPlayers(input(players)), asOf);
    console.log(JSON.stringify(report, null, 2));
  } catch {
    console.error("Cannot inspect exports. Expected member CSV, player CSV and YYYY-MM-DD.");
    process.exitCode = 1;
  }
}

