import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  loadMembershipTariffOptions,
  loadSavedMembershipTariffMappings,
  previewMembershipTariffs,
} from "@/app/(admin)/dashboard/finance/invoices/membership-tariff-actions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { calculateMembershipFamilyReview, calculateMembershipTariffPreview, maxMembershipFamilyLinks, type MembershipTariffOptions } from "../membership-tariff-preview";

const actor = vi.hoisted(() => ({
  tenant: "club-a",
  userId: "synthetic-user",
  people: true,
  contactView: false,
  contactManage: false,
  financeView: true,
  financeAdmin: true,
  denied: new Set<string>(),
  impersonating: false,
  transaction: vi.fn(),
  groupBy: vi.fn(),
  guardianFindMany: vi.fn(),
  guardianOverride: null as { childPersonId: string; guardianPersonId: string }[] | null,
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: actor.transaction } }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({
  getRequestAuthSession: async () => ({ user: {
    id: actor.userId,
    activeTenantId: actor.tenant,
    isImpersonating: actor.impersonating,
  } }),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: async () => ({ id: actor.tenant, key: actor.tenant, timezone: "Europe/Zurich" }),
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: async () => ({
    platform: [],
    tenant: [
      ...(actor.financeView ? [PERMISSIONS.FINANCE_VIEW] : []),
      ...(actor.financeAdmin ? [PERMISSIONS.FINANCE_ADMIN] : []),
      ...(actor.people ? [PERMISSIONS.PEOPLE_VIEW] : []),
      ...(actor.contactView ? [PERMISSIONS.PEOPLE_CONTACT_VIEW] : []),
      ...(actor.contactManage ? [PERMISSIONS.PEOPLE_CONTACT_MANAGE] : []),
    ],
    denied: actor.denied,
  }),
}));

const tenantId = "club-a";
const other = "club-b";
const day = "2026-12-27";
const first = new Date("2026-07-01");
const last = new Date("2027-06-30");
const year = "2026/27";
const tariff = { name: "Kinder", amountMinor: 1000, discount: 0, category: "", min: null, max: null, team: "" } as const;
const tariffs = [
  tariff,
  { ...tariff, name: "Passiv", cycle: "Jahr" },
  { ...tariff, name: "Ausrüstung", kind: "Zusatz", cycle: "Quartal" },
  { ...tariff, name: "Ehrenmitglied", kind: "Befreit", amountMinor: 0 },
];
const mappings = [
  { categoryId: "kids", tariffName: "Kinder" },
  { categoryId: "sports-school", tariffName: "Kinder" },
  { categoryId: "passive", tariffName: "Passiv" },
  { categoryId: "kids", tariffName: "Ausrüstung" },
];
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

async function options() {
  const response = await loadMembershipTariffOptions(tenantId);
  if (!response.ok) throw Error(`Could not load synthetic preview: ${response.reason}`);
  return response.data;
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [
    { id: tenantId, key: tenantId, name: "Synthetic club A" },
    { id: other, key: other, name: "Synthetic club B" },
  ] });
  await db.financeYear.createMany({ data: [
    { id: "fy-a", tenantId, name: year, startDate: first, endDate: last, status: "ACTIVE" },
    { id: "fy-b", tenantId: other, name: "Foreign", startDate: first, endDate: last, status: "ACTIVE" },
  ] });
  await db.financeConfiguration.create({ data: { tenantId, currentFinanceYearId: "fy-a" } });
  await db.clubInvoiceProfile.createMany({ data: [
    { tenantId, issuer: {}, tariffs, updatedBy: "fixture" },
    { tenantId: other, issuer: {}, tariffs: [{ ...tariff, name: "Foreign" }], updatedBy: "fixture" },
  ] });
  const people = ["p1", "p2", "p3", "p-ending", "p-expired", "p-future", "p-inactive", "p-ended", "p-archive", "p-foreign", "g-local", "g-other", "g-two"];
  await db.person.createMany({ data: people.map(id => ({
    id,
    tenantId: id === "p-foreign" ? other : tenantId,
    firstName: "Synthetic",
    lastName: id,
    isActive: id !== "p-inactive",
  })) });
  await db.guardianRelationship.createMany({ data: [
    { childPersonId: "p1", guardianPersonId: "g-local" },
    { childPersonId: "p2", guardianPersonId: "g-local" },
    { childPersonId: "p3", guardianPersonId: "g-other" },
    { childPersonId: "p3", guardianPersonId: "g-two" },
    { childPersonId: "p-ending", guardianPersonId: "p-foreign" },
    { childPersonId: "p-ending", guardianPersonId: "p-inactive" },
    { childPersonId: "p-ending", guardianPersonId: "g-other", tenantId: other },
    { childPersonId: "p-foreign", guardianPersonId: "g-local" },
  ].map(row => ({ tenantId, ...row })) });
  await db.membershipCategory.createMany({ data: [
    { id: "kids", name: "Kinderfussball", tenantId },
    { id: "sports-school", name: "Sportschule", tenantId },
    { id: "passive", name: "Passivmitglied", tenantId },
    { id: "archived", name: "Archiviert", tenantId, archivedAt: first },
    { id: "foreign", name: "Foreign", tenantId: other },
  ].map(row => ({ ...row, normalizedName: row.name.toLowerCase(), colorHex: "#914828", legacyType: "ACTIVE_MEMBER" })) });
  await db.personMembership.createMany({ data: [
    { personId: "p1", categoryId: "kids" },
    { personId: "p1", categoryId: "kids" },
    { personId: "p1", categoryId: "sports-school" },
    { personId: "p1", categoryId: "passive" },
    { personId: "p2", categoryId: "sports-school" },
    { personId: "p3", categoryId: "passive" },
    { personId: "p-ending", categoryId: "kids", endsAt: new Date(day) },
    { personId: "p-expired", categoryId: "kids", endsAt: new Date("2026-12-26T23:59:59Z") },
    { personId: "p-future", categoryId: "kids", startsAt: new Date("2026-12-28") },
    { personId: "p-inactive", categoryId: "kids" },
    { personId: "p-ended", categoryId: "kids", status: "ENDED" as const },
    { personId: "p-archive", categoryId: "archived" },
    { personId: "p-foreign", categoryId: "kids" },
    { personId: "p-foreign", categoryId: "foreign", tenantId: other },
  ].map(row => ({ tenantId, startsAt: first, ...row })) });
}, 45_000);

afterAll(async () => fixture?.close());

beforeEach(() => {
  Object.assign(actor, { tenant: tenantId, userId: "synthetic-user", people: true, contactView: false, contactManage: false, financeView: true, financeAdmin: true, impersonating: false, guardianOverride: null });
  actor.denied.clear();
  actor.transaction.mockReset().mockImplementation((callback, settings) => fixture.db.$transaction(tx => callback({
    financeConfiguration: { findUnique: tx.financeConfiguration.findUnique.bind(tx.financeConfiguration) },
    clubInvoiceProfile: { findUnique: tx.clubInvoiceProfile.findUnique.bind(tx.clubInvoiceProfile) },
    membershipCategory: { findMany: tx.membershipCategory.findMany.bind(tx.membershipCategory) },
    membershipTariffLink: { findMany: tx.membershipTariffLink.findMany.bind(tx.membershipTariffLink) },
    guardianRelationship: { findMany: (args: Parameters<typeof tx.guardianRelationship.findMany>[0]) => {
      actor.guardianFindMany(args);
      return actor.guardianOverride ?? tx.guardianRelationship.findMany(args);
    } },
    personMembership: { groupBy: (args: Parameters<typeof tx.personMembership.groupBy>[0]) => {
      actor.groupBy(args);
      return tx.personMembership.groupBy(args);
    } },
  }), settings));
  actor.groupBy.mockClear();
  actor.guardianFindMany.mockClear();
});

it("deduplicates same tariff matches and flags conflicting base choices while leaving add-ons distinct", async () => {
  const available = await options();
  expect(available).toMatchObject({ year, firstDay: "2026-07-01", lastDay: "2027-06-30" });
  expect(available.categories.map(category => category.id)).toEqual(["kids", "passive", "sports-school"]);
  expect(available.tariffs[0]).toEqual({ name: "Kinder", kind: "Grundbeitrag", cycle: "Saison" });
  expect(JSON.stringify(available)).not.toMatch(/Foreign|amountMinor|discount|tenantId/);
  const response = await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings });
  expect(response).toMatchObject({
    ok: true, data: { people: 4, conflicts: 1, multiMembershipPeople: 1, duplicateMatchPeople: 1, rows: [
      { name: "Kinder", matches: 3, conflicts: 1, period: year },
      { name: "Passiv", matches: 2, conflicts: 1, period: "2026" },
      { name: "Ausrüstung", matches: 2, conflicts: 0, period: "2026 Q4" },
    ] },
  });
  expect(JSON.stringify(response)).not.toMatch(/personId|p-ending|p-foreign|p1|amountMinor/);
  expect(actor.transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
  expect(actor.groupBy).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ take: 10_001 }));
  expect(available.canReviewFamily).toBe(false);
  expect(actor.guardianFindMany).not.toHaveBeenCalled();
  expect(response.ok && response.data.familyReview).toBeUndefined();
});

it.each([
  { contactView: true }, { contactManage: true },
])("reads only selected active tenant relationships with %j and returns aggregate counts", async (grant) => {
  Object.assign(actor, grant);
  const available = await options();
  expect(available.canReviewFamily).toBe(true);
  expect(actor.guardianFindMany).not.toHaveBeenCalled();
  const response = await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings, includeFamily: true });
  expect(response).toMatchObject({ ok: true, data: {
    people: 4, multiMembershipPeople: 1, duplicateMatchPeople: 1,
    familyReview: { status: "complete", linkedPeople: 3, multipleContacts: 1, sharedContacts: 1 },
  } });
  expect(actor.guardianFindMany).toHaveBeenCalledExactlyOnceWith({
    where: { tenantId, childPersonId: { in: expect.arrayContaining(["p1", "p2", "p3", "p-ending"]) },
      childPerson: { tenantId, isActive: true }, guardianPerson: { tenantId, isActive: true } },
    select: { childPersonId: true, guardianPersonId: true },
    orderBy: [{ childPersonId: "asc" }, { guardianPersonId: "asc" }],
    take: maxMembershipFamilyLinks + 1,
  });
  expect(JSON.stringify(response)).not.toMatch(/p1|p2|p3|g-local|childPersonId|guardianPersonId|amountMinor|discount/);
  expect(await fixture.db.clubInvoice.count()).toBe(0);
});

it.each([
  {}, { contactManage: true, denied: new Set([PERMISSIONS.PEOPLE_CONTACT_VIEW]) },
])("requires a separate contact grant before any family query with %j", async (grant) => {
  Object.assign(actor, grant);
  const available = await options();
  expect(available.canReviewFamily).toBe(false);
  actor.transaction.mockClear();
  expect(await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings, includeFamily: true })).toEqual({ ok: false, reason: "denied" });
  expect(actor.transaction).not.toHaveBeenCalled();
  expect(actor.guardianFindMany).not.toHaveBeenCalled();
  expect(await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings })).toMatchObject({ ok: true, data: { people: 4 } });
});

it("drops family results on contact revocation during the read", async () => {
  actor.contactView = true;
  const available = await options();
  const transaction = actor.transaction.getMockImplementation()!;
  actor.transaction.mockImplementationOnce(async (...args) => {
    const result = await transaction(...args);
    actor.contactView = false;
    return result;
  });
  expect(await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings, includeFamily: true })).toEqual({ ok: false, reason: "denied" });
  expect(actor.guardianFindMany).toHaveBeenCalledOnce();
});

it("preserves tariff counts but never reports partial family counts when capped", async () => {
  actor.contactView = true;
  const available = await options();
  actor.guardianOverride = Array.from({ length: maxMembershipFamilyLinks + 1 }, (_, i) => ({ childPersonId: "p1", guardianPersonId: "contact-" + i }));
  expect(await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings, includeFamily: true })).toMatchObject({
    ok: true, data: { people: 4, familyReview: { status: "limit" } },
  });
});

it("does not merge overlapping family chains, ignores self links and duplicate edges", () => {
  const selected = new Set(["a", "b", "c", "d", "e"]);
  const links = [
    ["a", "b"], ["a", "b"], ["b", "c"], ["d", "e"], ["d", "other"], ["e", "e"], ["outside", "b"],
  ].map(([childPersonId, guardianPersonId]) => ({ childPersonId, guardianPersonId }));
  expect(calculateMembershipFamilyReview(selected, links)).toEqual({
    status: "complete", linkedPeople: 3, multipleContacts: 1, sharedContacts: 2,
  });
});

it.each([
  { people: false }, { financeView: false }, { financeAdmin: false },
  { impersonating: true }, { tenant: other }, { denied: new Set([PERMISSIONS.PEOPLE_VIEW]) },
])("denies options and preview before any data reads with %j", async (change) => {
  Object.assign(actor, change);
  const blocked = { ok: false, reason: "denied" };
  expect(await loadMembershipTariffOptions(tenantId)).toEqual(blocked);
  expect(await previewMembershipTariffs(tenantId, { revision: "a".repeat(64), day, mappings })).toEqual(blocked);
  expect(actor.transaction).not.toHaveBeenCalled();
});

it("forces reloading a changed saved tariff and blocks forged, archived and out-of-season input", async () => {
  const { revision } = await options();
  const preview = (raw: object) => previewMembershipTariffs(tenantId, { revision, day, mappings, ...raw });
  for (const raw of [
    { day: "2026-02-31" }, { day: "2026-06-30" }, { extra: 1 }, { includeFamily: "true" },
    { mappings: [{ categoryId: "archived", tariffName: "Kinder" }] },
    { mappings: [{ categoryId: "foreign", tariffName: "Kinder" }] },
    { mappings: [{ categoryId: "kids", tariffName: "Foreign" }] },
  ]) expect(await preview(raw)).toEqual({ ok: false, reason: "invalid" });
  await fixture.db.clubInvoiceProfile.update({
    where: { tenantId }, data: { tariffs: [{ ...tariff, amountMinor: 2000 }, ...tariffs.slice(1)] },
  });
  try {
    expect(await preview({})).toEqual({ ok: false, reason: "changed" });
  } finally {
    await fixture.db.clubInvoiceProfile.update({ where: { tenantId }, data: { tariffs } });
  }
  expect(actor.groupBy).not.toHaveBeenCalled();
});

it("rejects a foreign current-year reference without querying memberships", async () => {
  const { revision } = await options();
  await fixture.db.financeConfiguration.update({
    where: { tenantId }, data: { currentFinanceYearId: "fy-b" },
  });
  try {
    expect(await loadMembershipTariffOptions(tenantId)).toEqual({ ok: false, reason: "unavailable" });
    expect(await previewMembershipTariffs(tenantId, { revision, day, mappings })).toEqual({ ok: false, reason: "changed" });
    expect(actor.groupBy).not.toHaveBeenCalled();
  } finally {
    await fixture.db.financeConfiguration.update({
      where: { tenantId }, data: { currentFinanceYearId: "fy-a" },
    });
  }
});

it("treats exemptions as a base choice, ignores duplicate mappings and displays zero-match selections", () => {
  const available: Pick<MembershipTariffOptions, "year" | "tariffs"> = { year, tariffs: [
    { name: "Kinder", cycle: "Saison", kind: "Grundbeitrag" },
    { name: "Ehrenmitglied", cycle: "Einmalig", kind: "Befreit" },
    { name: "Andere", cycle: "Monat", kind: "Zusatz" },
  ] };
  const selections = [
    { categoryId: "kids", tariffName: "Kinder" },
    { categoryId: "kids", tariffName: "Kinder" },
    { categoryId: "honorary", tariffName: "Ehrenmitglied" },
    { categoryId: "unused", tariffName: "Andere" },
  ];
  expect(calculateMembershipTariffPreview([
    { personId: "one", categoryId: "kids" }, { personId: "one", categoryId: "honorary" },
  ], selections, available, day)).toMatchObject({
    people: 1, conflicts: 1, rows: [
      { name: "Kinder", matches: 1, conflicts: 1 },
      { name: "Ehrenmitglied", matches: 1, conflicts: 1, period: "Einmalig" },
      { name: "Andere", matches: 0, conflicts: 0, period: "2026-12" },
    ],
  });
});


it("loads only saved effective tenant links and resolves renamed tariffs by stable ID", async () => {
  const { db } = fixture;
  const id = "c6cc5a2d-e04a-411d-8eb0-536ab1f038b1";
  const foreignId = "6208e7ae-cc00-4faf-8ccb-d42e8c53cb55";
  await db.clubInvoiceProfile.update({ where: { tenantId }, data: { tariffs: [{ ...tariff, id, name: "Kinder neu" }, ...tariffs.slice(1)] } });
  await db.clubInvoiceProfile.update({ where: { tenantId: other }, data: { tariffs: [{ ...tariff, id: foreignId, name: "Foreign" }] } });
  await db.membershipTariffLink.createMany({ data: [
    { tenantId, categoryId: "kids", tariffId: id, startsOn: first, endsOn: new Date(day) },
    { tenantId, categoryId: "passive", tariffId: id, startsOn: new Date("2026-12-28") },
    { tenantId, categoryId: "sports-school", tariffId: id, startsOn: first, endsOn: new Date("2026-12-26") },
    { tenantId, categoryId: "archived", tariffId: id, startsOn: first },
    { tenantId: other, categoryId: "foreign", tariffId: foreignId, startsOn: first },
  ] });
  const available = await options();
  expect(await loadSavedMembershipTariffMappings(tenantId, { revision: available.revision, day })).toEqual({
    ok: true, data: [{ categoryId: "kids", tariffName: "Kinder neu" }],
  });
  expect(await loadSavedMembershipTariffMappings(tenantId, { revision: available.revision, day: "2026-12-28" })).toEqual({
    ok: true, data: [{ categoryId: "passive", tariffName: "Kinder neu" }],
  });
  expect(await loadSavedMembershipTariffMappings(tenantId, { revision: "a".repeat(64), day })).toEqual({ ok: false, reason: "changed" });
  expect(await loadSavedMembershipTariffMappings(tenantId, { revision: available.revision, day: "2027-07-01" })).toEqual({ ok: false, reason: "invalid" });
  expect(actor.groupBy).not.toHaveBeenCalled();
  // A manual preview still uses the explicit selections, not an automatic charge.
  expect(await previewMembershipTariffs(tenantId, { revision: available.revision, day, mappings: [{ categoryId: "kids", tariffName: "Kinder neu" }] }))
    .toMatchObject({ ok: true, data: { people: 2, conflicts: 0 } });
  expect(await db.clubInvoice.count()).toBe(0);
});

it("withholds options, saved mappings and counts when authority or identity changes during a read", async () => {
  const available = await options();
  const { revision } = available;
  const transaction = actor.transaction.getMockImplementation()!;
  actor.transaction.mockImplementationOnce(async (...args) => {
    const response = await transaction(...args);
    actor.people = false;
    return response;
  });
  expect(await loadMembershipTariffOptions(tenantId)).toEqual({ ok: false, reason: "denied" });
  actor.people = true;
  actor.transaction.mockImplementationOnce(async (...args) => {
    const response = await transaction(...args);
    actor.userId = "another-synthetic";
    return response;
  });
  expect(await loadSavedMembershipTariffMappings(tenantId, { revision, day })).toEqual({ ok: false, reason: "denied" });
  actor.userId = "synthetic-user";
  actor.transaction.mockImplementationOnce(async (...args) => {
    const response = await transaction(...args);
    actor.financeAdmin = false;
    return response;
  });
  expect(await previewMembershipTariffs(tenantId, { revision, day, mappings: [{ categoryId: "kids", tariffName: available.tariffs[0].name }] })).toEqual({ ok: false, reason: "denied" });
  expect(actor.groupBy).toHaveBeenCalled();
});
