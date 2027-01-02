import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { activeTenantMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { readLivePersonalContextIdentity } from "../live-context-identity";
import { resolvePersonalContext, resolvePersonalContextFresh } from "../resolve-personal-context";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw Error("Disposable DB unavailable");
    return holder.db;
  },
}));
let fixture: Pick<Awaited<ReturnType<typeof accessMigratedDatabase>>, "db" | "close">;
const realPostgres = process.env.SCE_PERMISSION_RENDER_REAL_POSTGRES === "1";
const id = (key: string) => "ctx-proof-" + key;
const a = id("a"), b = id("b"), closed = id("closed");
const users = ["linked", "user-only", "inactive-person", "inactive-user", "inactive-member", "foreign-person", "closed-member", "no-member"];
const memberId = (key: string) => id("membership-" + key);
const personId = (key: string) => id("person-" + key);
const input = (key = "linked") => ({ userId: id(key), tenantId: a });
const load = (key = "linked") => resolvePersonalContext(input(key));
const read = (key = "linked", tenantId = a, expected?: string) =>
  readLivePersonalContextIdentity(fixture.db, id(key), tenantId, expected);

beforeAll(async () => {
  if (realPostgres) {
    if (process.env.CI !== "true" || process.env.APP_ENV !== "local") throw Error("CI disposable PostgreSQL only");
    assertVerificationMutationAuthorized();
    const target = assertSafeTestDatabase(), parsed = new URL(target);
    if (target !== process.env.DATABASE_URL_VERIFICATION || parsed.hostname !== "127.0.0.1" ||
        parsed.port !== "5432" || parsed.pathname !== "/sce_ds2_07g_verification") {
      throw Error("Exact disposable loopback verification database required");
    }
    const { prisma, pool } = createSafeTestPrismaClient();
    fixture = { db: prisma, async close() { try { await prisma.$disconnect(); } finally { await pool.end(); } } };
  } else fixture = await accessMigratedDatabase();
  const { db } = fixture;
  holder.db = db;
  await db.tenant.createMany({ data: [
    { id: a, key: a, name: "Context fixture A" },
    { id: b, key: b, name: "Context fixture B" },
    { id: closed, key: closed, name: "Inactive context fixture", status: "INACTIVE" },
  ] });
  await db.user.createMany({ data: users.map(key => ({
    id: id(key), email: id(key) + "@fixture.invalid", firstName: "Synthetic", lastName: key,
    passwordHash: "fixture-not-a-login", isActive: key !== "inactive-user",
  })) });
  await db.tenantMembership.createMany({ data: users.filter(key => key !== "no-member").map(key => ({
    id: memberId(key), tenantId: key === "closed-member" ? closed : a,
    userId: id(key), isActive: key !== "inactive-member",
  })) });
  await db.person.createMany({ data: users.filter(key => !["user-only", "no-member"].includes(key)).map(key => ({
    id: personId(key), tenantId: key === "foreign-person" ? b : key === "closed-member" ? closed : a,
    userId: id(key), firstName: "Synthetic", lastName: key, isActive: key !== "inactive-person",
  })) });
  await db.orgUnit.create({ data: { id: id("unit"), tenantId: a, key: id("unit"), name: "Fixture unit" } });
  await db.orgUnitMembership.createMany({ data: [
    { tenantId: a, orgUnitId: id("unit"), personId: personId("linked") },
    { tenantId: a, orgUnitId: id("unit"), userId: id("inactive-person") },
    { tenantId: a, orgUnitId: id("unit"), userId: id("user-only") },
  ] });
}, 180_000);

afterAll(async () => { holder.db = null; await fixture?.close(); });

// Retain the preceding independent ORM checks as an oracle, not as a second
// authority in application code.
async function separateIdentity(userId: string, tenantId: string, expected?: string) {
  const membership = await fixture.db.tenantMembership.findFirst({
    where: { ...activeTenantMembershipWhere(userId, tenantId), ...(expected ? { id: expected } : {}) },
    select: { id: true },
  });
  if (!membership) return null;
  const person = await fixture.db.person.findFirst({
    where: { tenantId, userId, isActive: true, user: {
      isActive: true, tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } },
    } }, select: { id: true },
  });
  return { membershipId: membership.id, personId: person?.id ?? null };
}

it("matches all 72 active-account, tenant and optional-person combinations", async () => {
  for (const user of users) for (const tenant of [a, b, closed]) {
    for (const expected of [undefined, memberId(user), id("wrong-membership")]) {
      expect(await read(user, tenant, expected)).toEqual(await separateIdentity(id(user), tenant, expected));
    }
  }
  expect(await read()).toEqual({ membershipId: memberId("linked"), personId: personId("linked") });
  for (const key of ["user-only", "inactive-person", "foreign-person"]) {
    expect(await read(key)).toEqual({ membershipId: memberId(key), personId: null });
  }
  for (const key of ["inactive-user", "inactive-member", "closed-member", "no-member"]) {
    expect(await read(key)).toBeNull();
  }
  expect(await read("closed-member", closed)).toBeNull();
  expect(await read("linked", a + "' OR 1=1 --")).toBeNull();
  expect(await read("linked", a, "'" + memberId("linked") + "' OR 1=1 --")).toBeNull();
});

it("reads revocation and restoration from the database, not a request cache", async () => {
  const { db } = fixture;
  const membership = { id: memberId("linked") }, person = { id: personId("linked") };
  await db.person.update({ where: person, data: { isActive: false } });
  try { expect(await read()).toEqual({ membershipId: membership.id, personId: null }); }
  finally { await db.person.update({ where: person, data: { isActive: true } }); }
  await db.tenantMembership.update({ where: membership, data: { isActive: false } });
  try { expect(await read()).toBeNull(); }
  finally { await db.tenantMembership.update({ where: membership, data: { isActive: true } }); }
  await db.user.update({ where: { id: id("linked") }, data: { isActive: false } });
  try { expect(await read()).toBeNull(); }
  finally { await db.user.update({ where: { id: id("linked") }, data: { isActive: true } }); }
  await db.tenant.update({ where: { id: a }, data: { status: "INACTIVE" } });
  try { expect(await read()).toBeNull(); }
  finally { await db.tenant.update({ where: { id: a }, data: { status: "ACTIVE" } }); }
  expect(await read()).toEqual({ membershipId: membership.id, personId: person.id });
});

it("rejects an active replacement of the initial membership during projection", async () => {
  const { db } = fixture;
  const original = memberId("linked"), replacement = id("replacement");
  let changed = false;
  holder.db = db.$extends({ query: { orgUnitMembership: { async findMany({ args, query }) {
    const rows = await query(args);
    await db.tenantMembership.update({ where: { id: original }, data: { id: replacement } });
    changed = true;
    return rows;
  } } } }) as unknown as PrismaClient;
  try {
    expect(await load()).toMatchObject({ hasActiveTenantMembership: false, personId: null, orgUnits: [], teams: [], assignments: [] });
    expect(changed).toBe(true);
    expect(await read("linked", a, original)).toBeNull();
    expect(await read("linked", a, replacement)).toEqual({ membershipId: replacement, personId: personId("linked") });
  } finally {
    holder.db = db;
    if (changed) await db.tenantMembership.update({ where: { id: replacement }, data: { id: original } });
  }
});

it("withholds ordinary and fresh relationships when a linked person is disabled mid-read", async () => {
  const { db } = fixture;
  const prior = await load();
  expect(prior.orgUnits).toHaveLength(1);
  for (const revalidate of [false, true]) {
    let changed = false;
    holder.db = db.$extends({ query: { orgUnitMembership: { async findMany({ args, query }) {
      const rows = await query(args);
      await db.person.update({ where: { id: personId("linked") }, data: { isActive: false } });
      changed = true;
      return rows;
    } } } }) as unknown as PrismaClient;
    try {
      expect(await (revalidate ? resolvePersonalContextFresh(prior) : load())).toMatchObject({
        hasActiveTenantMembership: !revalidate, hasLinkedPerson: false, personId: null, orgUnits: [], teams: [], assignments: [],
      });
      expect(changed).toBe(true);
    } finally {
      holder.db = db;
      await db.person.update({ where: { id: personId("linked") }, data: { isActive: true } });
    }
  }
});

it("keeps user-only access but denies mixed authority for a newly activated person", async () => {
  const { db } = fixture;
  const prior = await load("inactive-person");
  expect(prior).toMatchObject({ personId: null, hasActiveTenantMembership: true, orgUnits: [{ orgUnitId: id("unit") }] });
  for (const revalidate of [false, true]) {
    holder.db = db.$extends({ query: { orgUnitMembership: { async findMany({ args, query }) {
      const rows = await query(args);
      await db.person.update({ where: { id: personId("inactive-person") }, data: { isActive: true } });
      return rows;
    } } } }) as unknown as PrismaClient;
    try {
      expect(await (revalidate ? resolvePersonalContextFresh(prior) : load("inactive-person"))).toMatchObject({
        hasActiveTenantMembership: !revalidate, personId: null, orgUnits: [], teams: [], assignments: [],
      });
    } finally {
      holder.db = db;
      await db.person.update({ where: { id: personId("inactive-person") }, data: { isActive: false } });
    }
  }
  expect(await load("user-only")).toMatchObject({ hasActiveTenantMembership: true, personId: null, orgUnits: [{ orgUnitId: id("unit") }] });
});

it("bounds identity statements and preserves independently projected org scope", async () => {
  const { db } = fixture;
  let raw = 0, models = 0;
  holder.db = db.$extends({ query: {
    async $queryRaw({ args, query }) { raw++; return query(args); },
    $allModels: { async $allOperations({ args, query }) { models++; return query(args); } },
  } }) as unknown as PrismaClient;
  try {
    const linked = await load();
    expect(linked).toMatchObject({ personId: personId("linked"), orgUnits: [{ orgUnitId: id("unit") }] });
    expect({ raw, models }).toEqual({ raw: 2, models: 4 });
    raw = models = 0;
    expect(await resolvePersonalContextFresh(linked)).toEqual(linked);
    expect({ raw, models }).toEqual({ raw: 1, models: 4 });
    raw = models = 0;
    const userOnly = await load("user-only");
    expect(userOnly).toMatchObject({ personId: null, orgUnits: [{ orgUnitId: id("unit") }] });
    expect({ raw, models }).toEqual({ raw: 2, models: 1 });
    raw = models = 0;
    expect(await resolvePersonalContextFresh(userOnly)).toEqual(userOnly);
    expect({ raw, models }).toEqual({ raw: 1, models: 1 });
  } finally { holder.db = db; }
});

it("measures paired final identity reads on the same synthetic tenant, without a flaky timing assertion", async () => {
  const expected = { membershipId: memberId("linked"), personId: personId("linked") };
  const workloads = {
    previous: () => separateIdentity(id("linked"), a, expected.membershipId),
    candidate: () => read("linked", a, expected.membershipId),
  };
  const times: Record<keyof typeof workloads, number[]> = { previous: [], candidate: [] };
  for (let i = 0; i < 33; i++) {
    const order = i % 2 ? ["candidate", "previous"] as const : ["previous", "candidate"] as const;
    for (const name of order) {
      const start = performance.now();
      const result = await workloads[name]();
      if (i >= 3) times[name].push(performance.now() - start);
      expect(result).toEqual(expected);
    }
  }
  const p75 = (values: number[]) => +[...values].sort((l, r) => l - r)[22].toFixed(3);
  console.info("SCE_CONTEXT_IDENTITY_SCALE", JSON.stringify({
    engine: realPostgres ? "disposable-postgres" : "migrated-pglite", pairs: 30,
    previousOperations: 2, candidateStatements: 1, previousP75Ms: p75(times.previous), candidateP75Ms: p75(times.candidate),
  }));
});
