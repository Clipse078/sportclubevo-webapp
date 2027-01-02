import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { familyVerificationDatabase, type FamilyVerificationDb } from "./family-verification-db";
import { readFamilyOfferContext } from "../family-offer-context";
import { parseFamilyOfferDraft, initialFamilyOfferControls } from "../family-offer-policy-draft";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { reviewFamilyOffer, reviewFamilyOfferWithPayerCandidates, type FamilyOfferStaffReview } from "../household-offer-review-service";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("../pdf", () => ({ renderClubInvoice: () => { throw Error("Payer proposal must not render or issue an invoice"); } }));

let fixture: FamilyVerificationDb;
const id = (key: string) => "cw01-payer-" + key;
const tenant = id("a"), foreign = id("b");
const staff = id("staff"), denied = id("denied"), parentAccount = id("parent-account"), foreignStaff = id("foreign-staff");
const parent = id("parent"), offline = id("offline"), other = id("foreign-parent"), inactive = id("inactive");
const child1 = id("child-1"), child2 = id("child-2");
const canonical = id("canonical"), manual = id("manual"), foreignParty = id("foreign-party"), archived = id("archived"), supplier = id("supplier");
const keys = [PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_ADMIN, PERMISSIONS.PEOPLE_VIEW];
const ctx = (userId = staff, tenantId = tenant) => ({ userId, tenantId, permissionKeys: new Set<string>(keys) });
let season: string, tariffVersion: string, parentVersion: string, offlineVersion: string, inactiveVersion: string, foreignVersion: string;
const rule = { name: "Juniors", amountMinor: 40000, kind: "Grundbeitrag", cycle: "Saison", category: "ACTIVE_MEMBER", team: "", discount: 0, min: null, max: null };

beforeAll(async () => {
  fixture = await familyVerificationDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [tenant, foreign].map(id => ({ id, key: id, name: "Synthetic payer review club", timezone: "Europe/Zurich" })) });
  await db.user.createMany({ data: [staff, denied, parentAccount, foreignStaff].map(id => ({
    id, email: id + "@test.invalid", firstName: "Synthetic", lastName: "Fixture", passwordHash: "fixture",
  })) });
  await db.tenantMembership.createMany({ data: [
    { tenantId: tenant, userId: staff }, { tenantId: tenant, userId: denied },
    { tenantId: tenant, userId: parentAccount }, { tenantId: foreign, userId: foreignStaff },
  ] });
  const permissions = await Promise.all(keys.map(key => db.permission.upsert({ where: { key }, update: {},
    create: { key, name: key, module: key === PERMISSIONS.PEOPLE_VIEW ? "PEOPLE" : "FINANCE", scope: "TENANT", grantableByAdmin: true } })));
  for (const tenantId of [tenant, foreign]) {
    const role = await db.role.create({ data: { key: tenantId + "-role", name: "Synthetic finance role", scope: "TENANT", tenantId } });
    await db.rolePermission.createMany({ data: permissions.map(permission => ({ roleId: role.id, permissionId: permission.id })) });
    await db.userRole.createMany({ data: (tenantId === tenant ? [staff, denied] : [foreignStaff]).map(userId => ({ userId, roleId: role.id, tenantId })) });
    await db.clubInvoiceProfile.create({ data: { tenantId, issuer: { fixture: true }, tariffs: [rule, { ...rule, name: "Limit", amountMinor: 60_000_000 }], updatedBy: "fixture" } });
  }
  await db.userPermissionOverride.create({ data: { tenantId: tenant, userId: denied, permissionId: permissions.find(p => p.key === PERMISSIONS.FINANCE_ADMIN)!.id, effect: "DENY" } });
  const active = await db.season.findFirst({ where: { isActive: true }, select: { key: true } });
  season = (active ?? await db.season.create({ data: { id: id("season"), key: id("season"), name: "Synthetic season", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"), isActive: true } })).key;
  const profile = await db.clubInvoiceProfile.findUniqueOrThrow({ where: { tenantId: tenant }, select: { updatedAt: true } });
  tariffVersion = profile.updatedAt.toISOString();
  await db.person.createMany({ data: [
    { id: parent, tenantId: tenant, userId: parentAccount, firstName: "Synthetic", lastName: "Parent", email: "parent@test.invalid" },
    { id: offline, tenantId: tenant, firstName: "Synthetic", lastName: "Offline", email: "offline@test.invalid" },
    { id: inactive, tenantId: tenant, firstName: "Inactive", lastName: "Person", isActive: false },
    { id: other, tenantId: foreign, firstName: "Foreign", lastName: "Parent" },
    { id: child1, tenantId: tenant, firstName: "One", lastName: "Child", email: "child@test.invalid" },
    { id: child2, tenantId: tenant, firstName: "Two", lastName: "Child" },
  ] });
  await db.personMembership.createMany({ data: [child1, child2, parent].map(personId => ({
    tenantId: tenant, personId, startsAt: new Date("2020-01-01"), status: "ACTIVE", membershipType: "ACTIVE_MEMBER",
  })) });
  // Guardian relationship alone never grants a payer anything.
  await db.guardianRelationship.create({ data: { tenantId: tenant, childPersonId: child1, guardianPersonId: parent } });
  const party = (id: string, tenantId: string, source: string | null, customer = true, archived = false) => ({
    id, tenantId, source, identity: source ?? "custom:" + id, name: "Synthetic debtor", email: "debtor@test.invalid",
    address: { street: "Private fixture", postalCode: "4000" }, customer, supplier: !customer, archived, updatedBy: "fixture",
  });
  await db.clubFinanceParty.createMany({ data: [
    party(canonical, tenant, "member:" + parent), party(manual, tenant, null),
    party(archived, tenant, null, true, true), party(supplier, tenant, null, false),
    party(foreignParty, foreign, "member:" + other),
    // Same composite party ID in a different club must not select its contents.
    party(canonical, foreign, null),
  ] });
  const getVersion = async (id: string) => (await db.person.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })).updatedAt.toISOString();
  [parentVersion, offlineVersion, inactiveVersion, foreignVersion] = await Promise.all([parent, offline, inactive, other].map(getVersion));
}, 120_000);
afterAll(async () => { await fixture?.close(); }, 120_000);

const review = (split = false): FamilyOfferStaffReview => ({
  selection: { season, members: [child1, child2].map(id => ({ key: "member:" + id, tariff: "Juniors", role: "discount" })) },
  expectedTariffUpdatedAt: tariffVersion,
  proposedPolicy: { season, revision: "synthetic-v1", steps: [
    { id: "siblings", alternatives: [{ id: "percent", kind: "ranked", tiers: [{ fromRank: 2, kind: "percent", percent: 25 }] }] },
    { id: "cap", alternatives: [{ id: "cap", kind: "cap", amountMinor: 65000 }] },
  ] },
  groups: split
    ? [{ key: "a", memberKeys: ["member:" + child1] }, { key: "b", memberKeys: ["member:" + child2] }]
    : [{ key: "a", memberKeys: ["member:" + child1, "member:" + child2] }],
});
const proposal = (groupKey = "a", payerPersonId = parent, partyId = canonical, expectedPayerUpdatedAt = parentVersion, expectedPartyVersion = 1) =>
  ({ groupKey, payerPersonId, partyId, expectedPayerUpdatedAt, expectedPartyVersion });

describe("CW01 live staff-only payer candidate reconciliation", () => {
  it("binds a consolidated quote to the current exact tenant debtor, without any payer grant", async () => {
    const result = await reviewFamilyOfferWithPayerCandidates(fixture.db, ctx(), tenant, review(), [proposal()]);
    expect(result.quote).toMatchObject({ grossMinor: 80000, savingsMinor: 15000, totalMinor: 65000 });
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].items.map(row => row.key).sort()).toEqual(["member:" + child1, "member:" + child2].sort());
    expect(result.payerCandidates).toEqual([{
      groupKey: "a", payerPersonId: parent, partyId: canonical, partyVersion: 1, payerUpdatedAt: parentVersion,
      partyLink: "CANONICAL_MEMBER_SOURCE", accountState: "LINKED_ACTIVE_ACCOUNT",
      status: "PAYER_AUTHORITY_REVIEW_REQUIRED", canIssue: false, canAccessFamilyInvoice: false,
    }]);
    expect(result.canIssue).toBe(false);
    expect(JSON.stringify(result)).not.toContain("@test.invalid");
    expect(JSON.stringify(result)).not.toContain(parentAccount);
    expect(JSON.stringify(result)).not.toContain("Private fixture");
    const original = await reviewFamilyOffer(fixture.db, ctx(), tenant, review());
    expect(original).not.toHaveProperty("payerCandidates");
    expect(original.quote).toEqual(result.quote);
  });

  it("warns only for exact current-club contributions and discloses no prior debtor details", async () => {
    const { db } = fixture;
    const { name } = await db.season.findUniqueOrThrow({ where: { key: season }, select: { name: true } });
    const member = "member:" + child2;
    const billId = id("prior-fixture");
    const snapshot = { terms: { service: name }, debtor: { name: "Private prior debtor" } };
    const bill = {
      id: billId, tenantId: foreign, number: "prior-number", reference: "prior-reference",
      batch: "mitgliederbeitrag separat", target: member, snapshot, amountMinor: 40000,
      issuedOn: "2026-09-01", dueOn: "2026-10-01", pdf: new Uint8Array([1]),
    };
    const check = async (expected: boolean) => {
      const result = await reviewFamilyOffer(db, ctx(), tenant, review());
      expect(result).toMatchObject({ priorContributionFound: expected, canIssue: false, quote: { totalMinor: 65000 } });
      expect(JSON.stringify(result)).not.toMatch(/Private prior debtor|prior-fixture|prior-number|prior-reference/);
    };
    await db.clubInvoice.create({ data: bill });
    const where = { id: billId };
    try {
      await check(false);
      await db.clubInvoice.update({ where, data: { tenantId: tenant, status: "VOID" } });
      await check(false);
      await db.clubInvoice.update({ where, data: { status: "OPEN", batch: "material" } });
      await check(false);
      await db.clubInvoice.update({ where, data: { batch: bill.batch } });
      await check(true);
      await db.clubInvoice.update({ where, data: { target: "party:fixture", status: "PAID", batch: "family",
        snapshot: { ...snapshot, memberKeys: [member + "-other"] } } });
      await check(false);
      await db.clubInvoice.update({ where, data: { snapshot: { terms: { service: "prior-season" }, memberKeys: [member] } } });
      await check(false);
      await db.clubInvoice.update({ where, data: { snapshot: { terms: { service: season }, memberKeys: [member] } } });
      await check(true);
      await db.clubInvoice.update({ where, data: { batch: "mitgliederbeitrag " + season.toLowerCase(), target: member, snapshot: {} } });
      await check(true);
    } finally {
      await db.clubInvoice.delete({ where });
    }
  });

  it("keeps split households disjoint and does not recalculate combined savings per payer", async () => {
    const result = await reviewFamilyOfferWithPayerCandidates(fixture.db, ctx(), tenant, review(true),
      [proposal(), proposal("b", offline, manual, offlineVersion)]);
    expect(result.groups.map(group => group.items.map(item => item.key))).toEqual([["member:" + child1], ["member:" + child2]]);
    expect(result.groups.reduce((sum, group) => sum + group.amountMinor, 0)).toBe(65000);
    expect(result.payerCandidates[1]).toMatchObject({ groupKey: "b", partyLink: "MANUAL_DEBTOR_REVIEW",
      accountState: "NO_ACTIVE_LINKED_ACCOUNT", canAccessFamilyInvoice: false });
  });

  it("uses a fresh staff context for a two-child discount and keeps split and combined sums equal", async () => {
    const { db } = fixture;
    const metadata = await readFamilyOfferContext(db, ctx(), tenant, season);
    expect(metadata).toEqual({ season, tariffUpdatedAt: tariffVersion });
    await expect(readFamilyOfferContext(db, ctx(denied), tenant, season)).rejects.toMatchObject({ status: 403 });
    await expect(readFamilyOfferContext(db, ctx(), tenant, "unknown-season")).rejects.toThrow();
    for (const grouping of ["combined", "separate"]) {
      const draft = parseFamilyOfferDraft({
        season, expectedTariffUpdatedAt: metadata.tariffUpdatedAt,
        members: review().selection.members.map(row => ({ ...row, role: "discount" })),
        controls: { ...initialFamilyOfferControls, percentEnabled: true, fixedEnabled: true, grouping },
      });
      const result = await reviewFamilyOffer(db, ctx(), tenant, draft);
      expect(result.groups).toHaveLength(grouping === "combined" ? 1 : 2);
      expect(result.quote.applied[0].selectedOfferId).toBe("sibling-percent");
      expect(result.quote.savingsMinor).toBe(8000);
      expect(result.groups.reduce((sum, group) => sum + group.amountMinor, 0)).toBe(72000);
      expect(result.canIssue).toBe(false);
    }
  });

  it("keeps a one-day membership through Zurich midnight on the autumn clock change",async()=>{
    const {db}=fixture;
    const where={tenantId:tenant,personId:child2};
    const day=new Date("2027-10-31T00:00:00Z");
    await db.personMembership.updateMany({where,data:{startsAt:day,endsAt:day}});
    vi.useFakeTimers({toFake:["Date"]});
    try{
      for(const stamp of ["2027-10-30T22:00:00Z","2027-10-31T22:59:59Z"]){
        vi.setSystemTime(new Date(stamp));
        expect((await reviewFamilyOffer(db,ctx(),tenant,review())).quote.totalMinor).toBe(65000);
      }
      for(const stamp of ["2027-10-30T21:59:59Z","2027-10-31T23:00:00Z"]){
        vi.setSystemTime(new Date(stamp));
        await expect(reviewFamilyOffer(db,ctx(),tenant,review())).rejects.toMatchObject({status:403});
      }
    }finally{
      vi.useRealTimers();
      await db.personMembership.updateMany({where,data:{startsAt:new Date("2020-01-01"),endsAt:null}});
    }
  });

  it("stops a quote after an active member leaves and never substitutes a foreign person", async () => {
    const { db } = fixture;
    const selected = review();
    const substitute = { ...selected.selection.members[0], key: "member:" + other };
    await expect(reviewFamilyOffer(db, ctx(), tenant, { ...selected,
      selection: { season, members: [substitute, selected.selection.members[1]] },
      groups: [{ key: "a", memberKeys: [substitute.key, "member:" + child2] }],
    })).rejects.toMatchObject({ status: 403 });
    const where = { tenantId: tenant, personId: child2 };
    try {
      await db.personMembership.updateMany({ where, data: { endsAt: new Date("2021-01-01") } });
      await expect(reviewFamilyOffer(db, ctx(), tenant, selected)).rejects.toMatchObject({ status: 403 });
    } finally {
      await db.personMembership.updateMany({ where, data: { endsAt: null } });
    }
  });

  it("rejects a foreign debtor or Person, archived/customer-disabled party, inactive payer and inconsistent source", async () => {
    for (const row of [
      proposal("a", parent, foreignParty), proposal("a", other, canonical, foreignVersion),
      proposal("a", other, foreignParty, foreignVersion), proposal("a", inactive, manual, inactiveVersion),
      proposal("a", parent, archived), proposal("a", parent, supplier),
      proposal("a", offline, canonical, offlineVersion),
    ]) await expect(reviewFamilyOfferWithPayerCandidates(fixture.db, ctx(), tenant, review(), [row])).rejects.toThrow();
  });

  it("rejects foreign/ordinary guardian/explicitly denied staff before disclosing payer candidates", async () => {
    for (const [actor, tenantKey] of [[ctx(foreignStaff), tenant], [ctx(parentAccount), tenant], [ctx(denied), tenant],
      [ctx(), foreign], [ctx(staff, foreign), foreign]] as const) {
      await expect(reviewFamilyOfferWithPayerCandidates(fixture.db, actor, tenantKey, review(), [proposal()])).rejects.toMatchObject({ status: 403 });
    }
  });

  it("rejects missing, repeated, injected and unknown groups or inconsistent payer links before opening a transaction", async () => {
    const transaction = vi.fn();
    const db = { $transaction: transaction } as unknown as Parameters<typeof reviewFamilyOfferWithPayerCandidates>[0];
    const second = proposal("b", offline, manual, offlineVersion);
    for (const rows of [[], [proposal()], [proposal(), proposal("a")],
      [proposal(), { ...proposal("b"), expectedPartyVersion: 2 }],
      [proposal(), { ...proposal("b"), expectedPayerUpdatedAt: "2027-01-01T00:00:00.000Z" }],
      [proposal(), { ...second, partyId: canonical }],
      [proposal(), { ...second, payerPersonId: parent }], [proposal(), { ...second, groupKey: "unknown" }],
      [proposal(), { ...second, userId: parentAccount }], [proposal(), { ...second, totalMinor: 1 }],
      [proposal(), { ...second, expectedPartyVersion: 0 }], [proposal(), { ...second, expectedPayerUpdatedAt: "2027-01-01" }]]) {
      await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, review(true), rows)).rejects.toThrow();
    }
    expect(transaction).not.toHaveBeenCalled();
  });

  it("retains one discount calculation when six payable lines require two groups for one payer", async () => {
    const { db } = fixture;
    const extra = [3, 4, 5, 6, 7].map(n => id("child-" + n));
    await db.person.createMany({ data: extra.map(id => ({ id, tenantId: tenant, firstName: "Fixture", lastName: id })) });
    await db.personMembership.createMany({ data: extra.map(personId => ({
      tenantId: tenant, personId, startsAt: new Date("2020-01-01"), status: "ACTIVE", membershipType: "ACTIVE_MEMBER",
    })) });
    const keys = [child1, child2, ...extra].map(person => "member:" + person);
    const build = (sizes: number[]): FamilyOfferStaffReview => {
      const draft = review();
      let offset = 0;
      const groups = sizes.map((size, index) => ({
        key: String(index), memberKeys: Array.from({ length: size }, () => keys[offset++]),
      }));
      return { ...draft, groups,
        selection: { season, members: keys.slice(0, offset).map(key => ({ key, tariff: "Juniors", role: "discount" })) },
        proposedPolicy: { ...draft.proposedPolicy, steps: draft.proposedPolicy.steps.slice(0, 1) },
      };
    };
    const baseline = await reviewFamilyOffer(db, ctx(), tenant, build([6]));
    expect(baseline.groups[0]).toMatchObject({ blocked: true, positiveLineCount: 6 });
    const rows = [proposal("1"), proposal("0")];
    const result = await reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, build([5, 1]), rows);
    expect(result.quote).toEqual(baseline.quote);
    expect(result.groups.map(g => g.amountMinor)).toEqual([160000, 30000]);
    expect(result.payerCandidates.map(c => c.groupKey).sort()).toEqual(["0", "1"]);
    for (const candidate of result.payerCandidates) expect(candidate).toMatchObject({
      partyId: canonical, status: "PAYER_AUTHORITY_REVIEW_REQUIRED", canIssue: false, canAccessFamilyInvoice: false,
    });
    for (const sizes of [[4, 1], [6, 1], [4, 1, 1]]) {
      await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, build(sizes),
        sizes.map((_, n) => proposal(String(n))))).rejects.toThrow();
    }
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(denied), tenant, build([5, 1]), rows))
      .rejects.toMatchObject({ status: 403 });
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, build([5, 1]),
      rows.map(row => ({ ...row, partyId: foreignParty })))).rejects.toThrow();
  });

  it("evaluates a repeated payer against the discounted amount, never the gross amount", async () => {
    const { db } = fixture;
    const draft = review(true);
    const selection = { season, members: draft.selection.members.map(row => ({ ...row, tariff: "Limit" })) };
    const input = { ...draft, selection,
      proposedPolicy: { ...draft.proposedPolicy, steps: draft.proposedPolicy.steps.slice(0, 1) } };
    const rows = [proposal(), proposal("b")];
    const result = await reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, input, rows);
    expect(result.groups.map(g => g.amountMinor)).toEqual([60_000_000, 45_000_000]);
    expect(result.canIssue).toBe(false);
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, { ...draft, selection }, rows)).rejects.toThrow();
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, input,
      rows.map(row => ({ ...row, expectedPartyVersion: 2 })))).rejects.toThrow();
  });

  it("withholds a stale party version or changed selected Person and stale tariff context", async () => {
    const { db } = fixture;
    await db.clubFinanceParty.update({ where: { tenantId_id: { tenantId: tenant, id: canonical } }, data: { version: { increment: 1 } } });
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, review(), [proposal()])).rejects.toThrow();
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, { ...review(), expectedTariffUpdatedAt: "2026-01-01T00:00:00.000Z" },
      [proposal("a", parent, canonical, parentVersion, 2)])).rejects.toThrow();
    const changed = await db.person.update({ where: { id: parent }, data: { updatedAt: new Date(Date.parse(parentVersion) + 1000) }, select: { updatedAt: true } });
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, review(), [proposal("a", parent, canonical, parentVersion, 2)])).rejects.toThrow();
    parentVersion = changed.updatedAt.toISOString();
    expect((await reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, review(), [proposal("a", parent, canonical, parentVersion, 2)])).payerCandidates[0].partyVersion).toBe(2);
  });

  it("does not present a revoked payer account as linked-active and never writes an invoice, audit or grant", async () => {
    const { db } = fixture;
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenant, userId: parentAccount } }, data: { isActive: false } });
    const result = await reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, review(), [proposal("a", parent, canonical, parentVersion, 2)]);
    expect(result.payerCandidates[0]).toMatchObject({ accountState: "NO_ACTIVE_LINKED_ACCOUNT", canIssue: false, canAccessFamilyInvoice: false });
    expect(await db.clubInvoice.count({ where: { tenantId: tenant } })).toBe(0);
    expect(await db.auditLog.count({ where: { tenantId: tenant, moduleKey: "finance" } })).toBe(0);
    expect(await db.userRole.count({ where: { tenantId: tenant, userId: parentAccount } })).toBe(0);
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenant, userId: staff } }, data: { isActive: false } });
    await expect(reviewFamilyOfferWithPayerCandidates(db, ctx(), tenant, review(), [proposal("a", parent, canonical, parentVersion, 2)])).rejects.toMatchObject({ status: 403 });
  });
});
