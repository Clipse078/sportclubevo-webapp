import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { GET as download } from "@/app/api/teams/[teamId]/documents/[documentId]/download/route";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { requireApiTeamDocumentAccess, requireTeamDocumentAccess } from "../team-document-auth";

const holder = vi.hoisted(() => ({
  db: null as PrismaClient | null,
  auth: vi.fn(),
  download: vi.fn(),
  tenant: vi.fn(),
}));
vi.mock("@/lib/teams/team-document-service", () => ({
  downloadTeamDocument: holder.download,
  TeamDocumentServiceError: class extends Error {},
}));
vi.mock("@/auth", () => ({ auth: holder.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: holder.tenant }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not found"); },
  redirect: () => { throw new Error("sign in"); },
}));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Missing test fixture");
    return holder.db;
  },
}));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const signIn = (id: string, activeMembershipId: string | null = "membership-" + id) => {
  holder.auth.mockResolvedValue({ user: { id, activeTenantId: "club", activeMembershipId } });
};

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  holder.db = db;
  const users = ["player", "trainer", "staff", "former", "parent"];
  await db.tenant.createMany({ data: ["club", "other"].map(id => ({ id, key: id, name: id })) });
  await db.user.createMany({ data: users.map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Test", lastName: id, passwordHash: "fixture",
  })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({
    id: "membership-" + userId, tenantId: "club", userId,
  })) });
  await db.person.createMany({ data: users.map(id => ({
    id, userId: id, tenantId: "club", firstName: "Test", lastName: id,
    isPlayer: id === "player", isTrainer: id === "trainer",
  })) });
  await db.guardianRelationship.create({ data: {
    tenantId: "club", guardianPersonId: "parent", childPersonId: "player",
  } });
  await db.season.create({ data: {
    id: "season", key: "current", name: "Current", isActive: true,
    startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"),
  } });
  for (const id of ["home", "sibling", "foreign"]) {
    await db.team.create({ data: {
      id, slug: id, name: id, tenantId: id === "foreign" ? "other" : "club", category: "JUNIOREN",
    } });
    await db.teamSeason.create({ data: {
      id, displayName: id, teamId: id, seasonId: "season", status: "ACTIVE",
    } });
  }
  await db.playerSquadMember.createMany({ data: ["player", "former"].map(personId => ({
    personId, teamSeasonId: "home", status: "INJURED",
  })) });
  await db.trainerTeamMember.create({ data: { personId: "trainer", teamSeasonId: "home", status: "ACTIVE" } });
  await db.teamStaffAssignment.create({ data: {
    personId: "staff", teamSeasonId: "home", readDocuments: true, updatedBy: "trainer", role: "CARE",
  } });
}, 60_000);
beforeEach(() => {
  holder.tenant.mockResolvedValue({ id: "club", key: "club" });
  signIn("trainer");
});
afterAll(async () => { if (fixture) await fixture.close(); });

it.each(["player", "trainer", "staff"])("binds %s to one team on both entry points", async user => {
  signIn(user);
  const canManageDocuments = user === "trainer";
  const access = { canViewDocuments: true, canManageDocuments };
  await expect(requireTeamDocumentAccess("home")).resolves.toMatchObject(access);
  await expect(requireApiTeamDocumentAccess("home")).resolves.toMatchObject({ ok: true, access });
  await expect(requireApiTeamDocumentAccess("home", { requireManage: true })).resolves.toMatchObject(
    canManageDocuments ? { ok: true } : { ok: false, status: 403 },
  );
  for (const id of ["sibling", "foreign"]) {
    await expect(requireApiTeamDocumentAccess(id)).resolves.toMatchObject({ ok: false, status: 404 });
  }
});

it.each(["trainer", "staff", "player"])("prevents %s from adopting another membership in an old session", async user => {
  for (const id of [null, "", "deleted-id", "membership-parent"]) {
    signIn(user, id);
    await expect(requireApiTeamDocumentAccess("home")).resolves.toMatchObject({ ok: false, status: 404 });
    await expect(requireTeamDocumentAccess("home")).rejects.toThrow("not found");
  }
});

it.each(["former", "parent"])("does not infer access from a stale player status or guardian link for %s", async user => {
  signIn(user);
  await expect(requireApiTeamDocumentAccess("home")).resolves.toMatchObject({ ok: false, status: 404 });
});

it.each(["membership", "season", "profile"] as const)("denies trainer when %s changes during resolution", async boundary => {
  const db = fixture.db;
  const setActive = (isActive: boolean) => {
    if (boundary === "membership") return db.tenantMembership.update({ where: {id:"membership-trainer"}, data:{ isActive } });
    if (boundary === "season") return db.season.update({ where: {id:"season"}, data:{ isActive } });
    return db.person.update({ where: {id:"trainer"}, data:{ isActive } });
  };
  let changed = false;
  holder.db = db.$extends({ query: { teamSeason: {
    async findFirst({args, query}) {
      const row = await query(args);
      if (!changed) { await setActive(false); changed = true; }
      return row;
    },
  } } }) as unknown as PrismaClient;
  try {
    const result = await requireApiTeamDocumentAccess("home", { requireManage: true });
    expect(changed).toBe(true);
    expect(result).toMatchObject({ ok: false, status: 404 });
  } finally {
    holder.db = db;
    if (changed) await setActive(true);
  }
});

it("checks the session again on download and never reads storage after replacement", async () => {
  const request = () => download(new Request("https://fixture.invalid/download"), {
    params: Promise.resolve({ teamId: "home", documentId: "document" }),
  });
  holder.download.mockResolvedValue({
    stream: "ok", contentType: "text/plain", sizeBytes: 2, filename: "fixture.txt",
  });
  const allowed = await request();
  expect(allowed.status).toBe(200);
  expect(allowed.headers.get("Cache-Control")).toBe("private, no-store");
  expect(holder.download).toHaveBeenCalledWith({ tenantId: "club", teamId: "home", documentId: "document" });
  const db = fixture.db;
  await db.tenantMembership.update({ where: { id: "membership-trainer" }, data: { id: "replacement" } });
  try {
    expect((await request()).status).toBe(404);
    expect(holder.download).toHaveBeenCalledTimes(1);
    signIn("trainer", "replacement");
    expect((await request()).status).toBe(200);
    expect(holder.download).toHaveBeenCalledTimes(2);
  } finally {
    await db.tenantMembership.update({ where: { id: "replacement" }, data: { id: "membership-trainer" } });
  }
});

it("denies a dashboard context that differs from the active session", async () => {
  holder.tenant.mockResolvedValue({ id: "other", key: "other" });
  await expect(requireTeamDocumentAccess("home")).rejects.toThrow("not found");
});
