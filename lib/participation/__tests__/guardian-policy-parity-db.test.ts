import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import {
  assertActorCanRespondForPerson,
  getAuthorizedPersonIdsForUser,
  getUserIdsAuthorizedToRespondForPerson,
} from "../authorization";
import { ParticipationUnauthorizedError } from "../errors";
import { loadSubjectPersonNotificationContexts, resolveNotificationUserIdsForSubject } from "@/lib/notifications/requirement-recipient-resolution";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable database unavailable");
    return holder.db;
  },
}));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

const subjects = ["minor", "adult", "unknown", "inactive-subject", "foreign-subject"];
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  const users = ["parent", "minor", "adult", "disabled", "revoked", "inactive-profile", "foreign-parent", "inactive-subject", "foreign-subject"];
  await db.user.createMany({ data: users.map(id => ({
    id: id + "-u", email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id,
    passwordHash: "fixture-not-a-login", isActive: id !== "disabled",
  })) });
  await db.tenantMembership.createMany({ data: users.map(id => ({
    tenantId: id.startsWith("foreign-") ? "beta" : "alpha",
    userId: id + "-u", isActive: id !== "revoked",
  })) });
  await db.person.createMany({ data: [...users, "unknown"].map(id => ({
    id, tenantId: id.startsWith("foreign-") ? "beta" : "alpha",
    userId: id === "unknown" ? null : id + "-u",
    firstName: "Synthetic", lastName: id,
    isActive: !["inactive-profile", "inactive-subject"].includes(id),
    dateOfBirth: id === "minor" ? new Date("2020-01-01T00:00:00Z") :
      id === "adult" ? new Date("1990-01-01T00:00:00Z") : null,
  })) });
  await db.guardianRelationship.createMany({ data: [
    ...subjects.map(childPersonId => ({ tenantId: "alpha", guardianPersonId: "parent", childPersonId })),
    ...["disabled", "revoked", "inactive-profile", "foreign-parent"].map(guardianPersonId => ({
      tenantId: "alpha", guardianPersonId, childPersonId: "minor",
    })),
    { tenantId: "beta", guardianPersonId: "adult", childPersonId: "minor" },
  ] });
  await db.tenantCommunicationSafeguardingPolicy.create({ data: {
    tenantId: "alpha", safeguardingEnabled: true, guardianResponseAuthorityEnabled: true,
  } });
}, 45_000);
afterAll(async () => { if (fixture) await fixture.close(); });

async function setPolicy(guardianResponseAuthorityEnabled: boolean, safeguardingEnabled = true) {
  await fixture.db.tenantCommunicationSafeguardingPolicy.update({
    where: { tenantId: "alpha" }, data: { guardianResponseAuthorityEnabled, safeguardingEnabled },
  });
}
async function batchRecipients(ids = subjects) {
  const contexts = await loadSubjectPersonNotificationContexts("alpha", ids);
  return Object.fromEntries([...contexts].map(([id, context]) => [
    id, resolveNotificationUserIdsForSubject(context).sort(),
  ]));
}

it("uses the same live identity and tenant conditions for single and batched recipients", async () => {
  await setPolicy(true);
  const rows = await batchRecipients([...subjects, "minor"]);
  expect(rows).toEqual({ minor: ["minor-u", "parent-u"], adult: ["adult-u", "parent-u"], unknown: ["parent-u"] });
  for (const id of subjects) {
    expect((await getUserIdsAuthorizedToRespondForPerson("alpha", id)).sort()).toEqual(rows[id] ?? []);
  }
  expect((await getAuthorizedPersonIdsForUser("alpha", "parent-u")).sort()).toEqual(["adult", "minor", "parent", "unknown"]);
});

it("does not expose or notify restricted minor and uncertain-age guardian relationships; preserves self and existing adult paths", async () => {
  await setPolicy(false);
  try {
    await expect(assertActorCanRespondForPerson("alpha", "parent-u", "minor")).rejects.toBeInstanceOf(ParticipationUnauthorizedError);
    expect((await getAuthorizedPersonIdsForUser("alpha", "parent-u")).sort()).toEqual(["adult", "parent"]);
    expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "minor")).toEqual(["minor-u"]);
    expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "unknown")).toEqual([]);
    expect(await batchRecipients()).toEqual({ minor: ["minor-u"], adult: ["adult-u", "parent-u"], unknown: [] });
    await expect(assertActorCanRespondForPerson("alpha", "parent-u", "unknown")).rejects.toBeInstanceOf(ParticipationUnauthorizedError);
    expect((await assertActorCanRespondForPerson("alpha", "minor-u", "minor")).source).toBe("PLAYER");
    expect((await assertActorCanRespondForPerson("alpha", "parent-u", "adult")).source).toBe("PARENT");
  } finally { await setPolicy(true); }
});

it("preserves the independently configured safeguarding-disabled behaviour without introducing new grants", async () => {
  await setPolicy(false, false);
  try {
    expect((await getAuthorizedPersonIdsForUser("alpha", "parent-u")).sort()).toEqual(["adult", "minor", "parent", "unknown"]);
    expect((await getUserIdsAuthorizedToRespondForPerson("alpha", "minor")).sort()).toEqual(["minor-u", "parent-u"]);
    expect((await assertActorCanRespondForPerson("alpha", "parent-u", "minor")).source).toBe("PARENT");
  } finally { await setPolicy(true); }
});

it("removes revoked guardian and self memberships from both recipient paths on the next request", async () => {
  const db = fixture.db;
  const revoke = (userId: string, isActive: boolean) => db.tenantMembership.update({
    where: { tenantId_userId: { tenantId: "alpha", userId } }, data: { isActive },
  });
  await revoke("parent-u", false);
  await revoke("minor-u", false);
  try {
    expect(await getAuthorizedPersonIdsForUser("alpha", "parent-u")).toEqual([]);
    expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "minor")).toEqual([]);
    expect(await batchRecipients(["minor", "unknown", "adult"])).toEqual({ minor: [], adult: ["adult-u"], unknown: [] });
    await expect(assertActorCanRespondForPerson("alpha", "parent-u", "minor")).rejects.toBeInstanceOf(ParticipationUnauthorizedError);
  } finally {
    await revoke("parent-u", true);
    await revoke("minor-u", true);
  }
});

it("requires a fresh active tenant for batched recipients, even with matching subject ids", async () => {
  const db = fixture.db;
  await db.tenant.update({ where: { id: "alpha" }, data: { status: "INACTIVE" } });
  try {
    expect(await batchRecipients()).toEqual({});
    expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "minor")).toEqual([]);
    expect(await getAuthorizedPersonIdsForUser("alpha", "parent-u")).toEqual([]);
  } finally { await db.tenant.update({ where: { id: "alpha" }, data: { status: "ACTIVE" } }); }
});

it("keeps two model reads at 250 distinct subjects plus duplicate ids", async () => {
  const ids = Array.from({ length: 250 }, (_, index) => `synthetic-scale-${index}`);
  await fixture.db.person.createMany({ data: ids.map(id => ({
    id, tenantId: "alpha", firstName: "Synthetic", lastName: id,
  })) });
  await fixture.db.guardianRelationship.createMany({ data: ids.map(childPersonId => ({
    tenantId: "alpha", childPersonId, guardianPersonId: "parent",
  })) });
  let operations = 0;
  const measured = fixture.db.$extends({ query: { $allModels: { async $allOperations({ args, query }) {
    operations += 1;
    return query(args);
  } } } });
  holder.db = measured as unknown as PrismaClient;
  try {
    await batchRecipients(["minor"]);
    const single = operations;
    operations = 0;
    const rows = await batchRecipients([...ids, ...ids]);
    expect(Object.keys(rows)).toHaveLength(ids.length);
    expect(Object.values(rows).every(value => value.length === 1 && value[0] === "parent-u")).toBe(true);
    expect(operations).toBe(single);
    expect(operations).toBe(2);
  } finally { holder.db = fixture.db; }
});
