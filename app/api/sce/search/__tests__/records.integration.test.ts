// Disposable DB only. The session source is stubbed; membership, permissions,
// role/scope hydration, visibility predicates and actual search route are real.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../../../scripts/stage/access-memory.mjs";
const state = vi.hoisted(() => ({ client: undefined as PrismaClient | undefined, auth: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return state.client; }, startPreviewPool: () => { throw new Error("No hosted pool"); } }));
vi.mock("@/auth", () => ({ auth: state.auth }));

import { POST } from "../route";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

describe("Global search source authorization", () => {
  let db: PrismaClient;
  let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
  const prefix = "synthetic-search-" + randomUUID();
  const id = (suffix: string) => prefix + "-" + suffix;
  const a = id("club"), b = id("other");
  const reader = id("reader"), stranger = id("stranger"), taskOnly = id("task-only");
  const role = id("role"), taskRole = id("task-role");
  const person = id("person");
  // Fixed unique fixture ranges are large and reserved only for this disposable run.
  const ref = BigInt(Date.now()) * BigInt(1000) + BigInt(Math.floor(Math.random() * 1000));
  const ids = (rows: { href: string }[]) => rows.map(r => r.href);
  let readPermission: string;
  let peoplePermission: string, teamsPermission: string;
  beforeAll(async () => {
    fixture = await accessMigratedDatabase();
    db = fixture.db;
    state.client = db;
    await db.tenant.createMany({ data: [
      { id: a, key: a, name: "Synthetic club", publicReferenceShortCode: "QATEST01" },
      { id: b, key: b, name: "Synthetic other", publicReferenceShortCode: "QATEST02" },
    ] });
    await db.user.createMany({ data: [reader, stranger, taskOnly].map(userId => ({
      id: userId, email: userId + "@example.invalid", firstName: "Synthetic", lastName: "User", passwordHash: "!",
    })) });
    await db.tenantMembership.createMany({ data: [
      { userId: reader, tenantId: a }, { userId: stranger, tenantId: b }, { userId: taskOnly, tenantId: a },
    ] });
    await db.person.create({ data: { id: person, tenantId: a, userId: reader, firstName: "Synthetic", lastName: "Owner" } });
    const [viewGoal, taskView, taskAll] = await Promise.all([P.TARGETS_VIEW, P.TASKS_VIEW, P.TASKS_VIEW_ALL].map(key =>
      db.permission.upsert({ where: { key }, update: {}, create: { key, name: key, scope: "TENANT",
        module: key === P.TARGETS_VIEW ? "TARGETS" : "TASKS" } })));
    readPermission = viewGoal.id;
    await db.role.createMany({ data: [
      { id: role, key: role, name: "Synthetic board", scope: "TENANT", tenantId: a, canAccessVereinsleitung: true },
      { id: taskRole, key: taskRole, name: "Synthetic tasks", scope: "TENANT", tenantId: a },
    ] });
    await db.rolePermission.createMany({ data: [
      ...[viewGoal, taskView, taskAll].map(p => ({ roleId: role, permissionId: p.id })),
      { roleId: taskRole, permissionId: taskView.id },
    ] });
    await db.userRole.createMany({ data: [
      { userId: reader, tenantId: a, roleId: role }, { userId: taskOnly, tenantId: a, roleId: taskRole },
    ] });
    const [peopleView, teamsView] = await Promise.all([
      db.permission.upsert({ where: { key: P.PEOPLE_VIEW }, update: {}, create: { key: P.PEOPLE_VIEW, name: P.PEOPLE_VIEW, module: "PEOPLE", scope: "TENANT" } }),
      db.permission.upsert({ where: { key: P.TEAMS_VIEW }, update: {}, create: { key: P.TEAMS_VIEW, name: P.TEAMS_VIEW, module: "TEAMS", scope: "TENANT" } }),
    ]);
    peoplePermission = peopleView.id; teamsPermission = teamsView.id;
    await db.rolePermission.createMany({ data: [peopleView, teamsView].map(p => ({ roleId: role, permissionId: p.id })) });
    await db.person.createMany({ data: [
      { id: id("named"), tenantId: a, firstName: "André", lastName: "Müller", email: "hidden-probe@example.invalid" },
      { id: id("named-inactive"), tenantId: a, firstName: "Inactive", lastName: "Müller", isActive: false },
      { id: id("named-foreign"), tenantId: b, firstName: "Foreign", lastName: "Müller" },
    ] });
    await db.season.createMany({ data: [
      { id: id("current"), key: id("current"), name: "Current", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"), isActive: true },
      { id: id("historic"), key: id("historic"), name: "Historic", startDate: new Date("2025-07-01"), endDate: new Date("2026-06-30"), isActive: false },
    ] });
    await db.team.createMany({ data: [
      { id: id("f2"), tenantId: a, slug: id("f2"), name: "Junioren", shortName: "F2", category: "JUNIOREN" },
      { id: id("f20"), tenantId: a, slug: id("f20"), name: "Junioren F20", shortName: "F20", category: "JUNIOREN" },
      { id: id("ff2"), tenantId: a, slug: id("ff2"), name: "FF2", category: "JUNIOREN" },
      { id: id("f2-inactive"), tenantId: a, slug: id("f2-inactive"), name: "Inactive F2", category: "JUNIOREN", isActive: false },
      { id: id("f2-foreign"), tenantId: b, slug: id("f2-foreign"), name: "Foreign F2", category: "JUNIOREN" },
    ] });
    await db.teamSeason.createMany({ data: [
      { teamId: id("f2"), seasonId: id("current"), displayName: "Junioren", shortName: "F2" },
      { teamId: id("f2"), seasonId: id("historic"), displayName: "Legacy T9", shortName: "T9" },
    ] });
    // Real visibility branches: public, creator, explicit PRIVATE user, RESTRICTED role/user,
    // denied role, PRIVATE role-only, hidden tenant, and enough hidden rows to crowd a coarse limit.
    await db.target.createMany({ data: [
      { id: id("goal"), tenantId: a, title: "Unified programme", scePublicNumber: ref, tenantPublicNumber: BigInt(1), responsiblePersonId: person, status: "COMPLETED", description: "DO NOT RETURN CONTENT" },
      { id: id("private"), tenantId: a, title: "Unified private", scePublicNumber: ref + BigInt(1), visibilityScope: "PRIVATE", createdByUserId: stranger },
      { id: id("private-allowed"), tenantId: a, title: "Unified explicit private", scePublicNumber: ref + BigInt(2), visibilityScope: "PRIVATE", visibleUserRefs: [reader] },
      { id: id("restricted"), tenantId: a, title: "Unified restricted", visibilityScope: "RESTRICTED", visibleRoleRefs: [role] },
      { id: id("private-role"), tenantId: a, title: "Unified private role", visibilityScope: "PRIVATE", visibleRoleRefs: [role] },
      { id: id("foreign"), tenantId: b, title: "Unified foreign", scePublicNumber: ref + BigInt(3), tenantPublicNumber: BigInt(1) },
      { id: id("creator"), tenantId: a, title: "Unified creator", createdByUserId: reader, visibilityScope: "RESTRICTED" },
      ...Array.from({ length: 24 }, (_, i) => ({ id: id("hidden" + i), tenantId: a, title: "Unified A secret " + i, visibilityScope: "RESTRICTED" as const, visibleRoleRefs: ["other"] })),
    ] });
    await db.clubStrategy.createMany({ data: [
      { id: id("strategy"), tenantId: a, title: "Unified strategy", scePublicNumber: ref + BigInt(4), lifecycle: "Aktiv", responsiblePersonId: person },
      { id: id("strategy-foreign"), tenantId: b, title: "Unified foreign strategy", scePublicNumber: ref + BigInt(5) },
    ] });
    await db.task.createMany({ data: [
      { id: id("task"), tenantId: a, title: "Unified task", scePublicNumber: ref + BigInt(6), visibilityScope: "CLUB" },
      { id: id("assigned"), tenantId: a, title: "Unified assigned", scePublicNumber: ref + BigInt(7), visibilityScope: "ASSIGNEES_ONLY", status: "WAITING" },
      { id: id("task-private"), tenantId: a, title: "Unified task private", scePublicNumber: ref + BigInt(8), visibilityScope: "ASSIGNEES_ONLY", createdByUserId: stranger },
      { id: id("task-foreign"), tenantId: b, title: "Unified task foreign", scePublicNumber: ref + BigInt(9) },
    ] });
    await db.taskAssignee.createMany({ data: [
      { tenantId: a, taskId: id("assigned"), userId: reader },
      { tenantId: a, taskId: id("assigned"), userId: taskOnly },
    ] });
  }, 120_000);
  afterAll(async () => { await fixture?.close(); });
  function session(userId = reader, tenantId = a, effectiveUserId = userId) {
    state.auth.mockResolvedValue({ user: { id: userId, effectiveUserId, activeTenantId: tenantId,
      roleKeys: [role], permissionKeys: [P.TASKS_VIEW_ALL, P.TARGETS_VIEW] } });
  }
  function request(query: unknown) {
    return POST(new Request("https://example.invalid/api/sce/search?tenantId=" + b, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, tenantId: b }),
    }));
  }
  async function find(query: string) {
    const response = await request(query);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    return (await response.json()).results;
  }
  it("filters private and foreign rows before the bounded result limit", async () => {
    session();
    const rows = await find("Ziele Unified");
    expect(rows).toHaveLength(4);
    expect(ids(rows)).toEqual(expect.arrayContaining(["goal", "private-allowed", "restricted", "creator"].map(s => "/vereinsleitung/targets/" + id(s))));
    expect(JSON.stringify(rows)).not.toMatch(/DO NOT RETURN CONTENT|secret|foreign|private role/);
  });
  it("honors current org-unit and explicit target-group membership before returning a goal", async () => {
    session();
    const unit = await db.orgUnit.create({ data: { tenantId: a, key: id("unit"), name: "Synthetic unit" } });
    const membership = await db.orgUnitMembership.create({ data: { tenantId: a, orgUnitId: unit.id, userId: reader } });
    const group = await db.targetGroup.create({ data: { tenantId: a, key: id("group"), name: "Synthetic group", ruleJson: { type: "userIds", value: [reader] } } });
    await db.target.createMany({ data: [
      { id: id("unit-goal"), tenantId: a, title: "Scoped org goal", visibilityScope: "RESTRICTED", visibleOrgUnitRefs: [unit.id] },
      { id: id("group-goal"), tenantId: a, title: "Scoped group goal", visibilityScope: "RESTRICTED", visibleTargetGroupRefs: [group.id] },
    ] });
    expect(ids(await find("Ziele Scoped"))).toEqual(expect.arrayContaining(["unit-goal", "group-goal"].map(s => "/vereinsleitung/targets/" + id(s))));
    await db.orgUnitMembership.update({ where: { id: membership.id }, data: { status: "INACTIVE" } });
    await db.targetGroup.update({ where: { id: group.id }, data: { status: "ARCHIVED" } });
    expect(await find("Ziele Scoped")).toEqual([]);
  });
  it("resolves exact legacy and tenant references, including closed records", async () => {
    session();
    const expected = "/vereinsleitung/targets/" + id("goal");
    expect(await find("SCE-" + ref)).toEqual([{ kind: "goals", href: expected, title: "Unified programme", reference: "QATEST01-1", status: "Abgeschlossen" }]);
    expect(ids(await find("qatest01-0001"))).toEqual([expected]);
    for (const q of ["QATEST02-1", "SCE-" + (ref+BigInt(1)), "SCE-" + (ref+BigInt(3)), "SCE-0", "SCE-9223372036854775808"]) expect(await find(q)).toEqual([]);
  });
  it("uses canonical task predicate, not the full task table", async () => {
    session(taskOnly);
    expect(ids(await find("Aufgaben Unified"))).toEqual(["/dashboard/aufgaben/" + id("assigned")]);
    expect(await find("SCE-" + (ref+BigInt(6)))).toEqual([]);
    session();
    expect(ids(await find("Aufgaben Unified"))).toEqual(expect.arrayContaining(["task","assigned"].map(s => "/dashboard/aufgaben/" + id(s))));
    expect(await find("SCE-" + (ref+BigInt(8)))).toEqual([]);
  });
  it("supports owner, closed and open filters without leaking names or notes", async () => {
    session();
    expect(ids(await find("Meine Ziele status:abgeschlossen"))).toEqual(["/vereinsleitung/targets/" + id("goal")]);
    expect(ids(await find("Meine Strategien status:aktiv"))).toEqual(["/vereinsleitung/club-entwicklung?strategyId=" + id("strategy")]);
    expect(ids(await find("Meine offenen Aufgaben"))).toEqual(["/dashboard/aufgaben/" + id("assigned")]);
    expect(await find("Team:F2 morgen")).toEqual([]);
  });
  it("does not accept wildcard searches, foreign session identity or stale permissions", async () => {
    session();
    expect(await find("%%")).toEqual([]);
    session(reader, b);
    expect(await find("Unified")).toEqual([]);
    session(reader, a, taskOnly);
    expect(await find("SCE-" + ref)).toEqual([]);
    session();
    await db.rolePermission.deleteMany({ where: { roleId: role, permissionId: readPermission } });
    try { expect(await find("SCE-" + ref)).toEqual([]); }
    finally { await db.rolePermission.create({ data: { roleId: role, permissionId: readPermission } }); }
  });
  it("fails closed on revoked membership or lost board workspace access", async () => {
    session();
    await db.role.update({ where: { id: role }, data: { canAccessVereinsleitung: false } });
    try { expect(await find("SCE-" + ref)).toEqual([]); }
    finally { await db.role.update({ where: { id: role }, data: { canAccessVereinsleitung: true } }); }
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: a, userId: reader } }, data: { isActive: false } });
    try { expect(await find("Unified")).toEqual([]); }
    finally { await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: a, userId: reader } }, data: { isActive: true } }); }
  });
  it("finds only authorized active people by name, never by contact information", async () => {
    session();
    for (const q of ["Personen Müller", "Personen Mueller", "Personen Muller"]) {
      const rows = await find(q);
      expect(rows).toEqual([{ kind: "people", title: "André Müller", href: "/dashboard/persons/" + id("named"), reference: null, status: null }]);
    }
    expect(await find("Personen hidden-probe")).toEqual([]);
    expect(await find("Personen status:aktiv")).toEqual([]);
    session(taskOnly);
    expect(await find("Personen Müller")).toEqual([]);
  });
  it("matches exact numeric team codes and only current seasonal aliases", async () => {
    session();
    const expected = "/dashboard/teams/" + id("f2");
    expect(ids(await find("Team F2"))).toEqual([expected]);
    expect(ids(await find("Team F2 Junioren"))).toEqual([expected]);
    expect(ids(await find("F2"))).toEqual([expected]);
    expect(await find("Team Legacy T9")).toEqual([]);
    expect(await find("Teams status:abgeschlossen")).toEqual([]);
    session(taskOnly);
    expect(await find("Team F2")).toEqual([]);
  });
  it("rechecks revoked directory roles and foreign membership", async () => {
    session();
    await db.rolePermission.deleteMany({ where: { roleId: role, permissionId: { in: [peoplePermission, teamsPermission] } } });
    try {
      expect(await find("Personen Müller")).toEqual([]);
      expect(await find("Team F2")).toEqual([]);
    } finally {
      await db.rolePermission.createMany({ data: [peoplePermission, teamsPermission].map(permissionId => ({ roleId: role, permissionId })) });
    }
    session(reader, b);
    expect(await find("Team F2")).toEqual([]);
  });
  it("searches only active rooted units, with narrow exact membership and immediate revocation", async () => {
    const orgView = await db.permission.upsert({ where: { key: P.ORG_VIEW }, update: {},
      create: { key: P.ORG_VIEW, name: P.ORG_VIEW, module: "ORG", scope: "TENANT" } });
    await db.rolePermission.create({ data: { roleId: role, permissionId: orgView.id } });
    const root = id("org-root"), child = id("org-child"), unrelated = id("org-unrelated");
    const inactive = id("org-inactive"), archived = id("org-archived");
    const data = [
      { id: root, tenantId: a, name: "Finance Example", description: "HIDDEN NOTES" },
      { id: child, tenantId: a, name: "Finance Example Child", parentId: root },
      { id: unrelated, tenantId: a, name: "Finance Example Other" },
      { id: inactive, tenantId: a, name: "Finance Example Inactive", status: "INACTIVE" as const },
      { id: archived, tenantId: a, name: "Finance Example Archived", status: "ARCHIVED" as const, archivedAt: new Date() },
      { id: id("org-foreign"), tenantId: b, name: "Finance Example Foreign" },
      ...Array.from({ length: 24 }, (_, i) => ({ id: id("org-crowd-" + i), tenantId: a, name: "A Finance Example " + i })),
    ].map(unit => ({ ...unit, key: unit.id }));
    await db.orgUnit.createMany({ data });
    await db.orgUnit.create({ data: { id: id("org-hidden-parent"), key: id("org-hidden-parent"),
      tenantId: a, name: "Finance Example Inactive Parent", parentId: inactive } });
    const member = await db.orgUnitMembership.create({ data: { tenantId: a, orgUnitId: root, userId: taskOnly } });
    await db.orgUnitMembership.create({ data: { tenantId: a, orgUnitId: unrelated, userId: taskOnly,
      startsAt: new Date("2099-01-01") } });
    try {
      session();
      const expected = { kind: "orgUnits", title: "Finance Example", href: "/dashboard/org-units/" + root, reference: null, status: null };
      const rows = await find("Organisation Finance Example");
      expect(rows[0]).toEqual(expected);
      expect(rows.length).toBeLessThanOrEqual(8);
      expect(JSON.stringify(rows)).not.toMatch(/HIDDEN NOTES|Inactive|Archived|Foreign/);
      expect(ids(await find("Organisation Finance Example Child"))).toContain("/dashboard/org-units/" + child);
      expect(ids(await find("Finance Example"))).toContain(expected.href);
      for (const suffix of ["Inactive", "Archived", "Foreign", "Inactive Parent"])
        expect(await find("Organisation Finance Example " + suffix)).toEqual([]);
      expect(await find("Organisation HIDDEN NOTES")).toEqual([]);
      expect(await find("Organisation status:aktiv")).toEqual([]);
      // A reader with only Organisation view can use the existing search API.
      const onlyUser = id("org-only-user"), onlyRole = id("org-only-role");
      await db.user.create({ data: { id: onlyUser, email: onlyUser + "@example.invalid", firstName: "Unit", lastName: "Reader", passwordHash: "!" } });
      await db.tenantMembership.create({ data: { userId: onlyUser, tenantId: a } });
      await db.role.create({ data: { id: onlyRole, key: onlyRole, name: "Organisation reader", scope: "TENANT", tenantId: a } });
      await db.rolePermission.create({ data: { roleId: onlyRole, permissionId: orgView.id } });
      await db.userRole.create({ data: { userId: onlyUser, tenantId: a, roleId: onlyRole } });
      session(onlyUser);
      expect(ids(await find("Organisation Finance Example"))).toContain(expected.href);
      expect(await find("Ziele Unified")).toEqual([]);
      session(taskOnly);
      expect(await find("Organisation Finance Example")).toEqual([expected]);
      expect(await find("Organisation Finance Example Child")).toEqual([]);
      expect(await find("Finance Example")).toEqual([]);
      const samples: number[] = [];
      for (let i = 0; i < 12; i++) {
        session(i % 2 ? reader : taskOnly);
        const start = performance.now();
        expect(ids(await find("Organisation Finance Example"))).toContain(expected.href);
        samples.push(performance.now() - start);
      }
      samples.sort((x, y) => x - y);
      console.log("local unit search warm milliseconds", { count: samples.length, p50: samples[5], p95: samples[11], max: samples[11] });
      session(taskOnly);
      await db.orgUnitMembership.update({ where: { id: member.id }, data: { status: "INACTIVE" } });
      expect(await find("Organisation Finance Example")).toEqual([]);
      session();
      await db.rolePermission.deleteMany({ where: { roleId: role, permissionId: orgView.id } });
      expect(await find("Organisation Finance Example")).toEqual([]);
    } finally {
      await db.rolePermission.deleteMany({ where: { roleId: role, permissionId: orgView.id } });
    }
  }, 30_000);
  it("finds only authorised clean current document metadata before the limit and rechecks each request", async () => {
    const permission = await db.permission.upsert({ where: { key: P.WORKSPACE_VIEW }, update: {},
      create: { key: P.WORKSPACE_VIEW, name: P.WORKSPACE_VIEW, module: "WORKSPACE", scope: "TENANT" } });
    await db.rolePermission.create({ data: { roleId: role, permissionId: permission.id } });
    const otherPerson = id("docs-other-person");
    await db.person.create({ data: { id: otherPerson, tenantId: a, firstName: "Other", lastName: "Reader" } });
    const restrictedFolder = id("doc-restricted-folder");
    await db.workspaceFolder.create({ data: { id: restrictedFolder, tenantId: a, name: "Restricted folder", accessInheritanceMode: "EXPLICIT" } });
    await db.workspaceAccessGrant.create({ data: { tenantId: a, folderId: restrictedFolder, resourceType: "FOLDER", subjectType: "PERSON", accessLevel: "VIEW", personId: otherPerson } });
    const names = [
      ["restricted-parent", "A Budget Restricted Parent"], ["valid", "Z Budget Report"], ["private", "A Budget Private"], ["pending", "A Budget Pending"],
      ["no-scan", "A Budget Unscanned"], ["infected", "A Budget Infected"],
      ["superseded", "A Budget Superseded"], ["archived", "A Budget Archived"],
      ["trashed", "A Budget Trashed"], ["foreign", "A Budget Foreign"],
      ["wrong-pointer", "A Budget Wrong Pointer"], ["foreign-pointer", "A Budget Foreign Pointer"],
      ["sibling", "Unrelated Sibling"],
      ...Array.from({ length: 24 }, (_, i) => ["crowd-" + i, "A Budget Secret " + i]),
      ...Array.from({ length: 20 }, (_, i) => ["pending-" + i, "A Budget Pending " + i]),
    ];
    const doc = (key: string) => id("doc-" + key);
    const ver = (key: string) => id("version-" + key);
    await db.workspaceDocument.createMany({ data: names.map(([key, name]) => ({
      id: doc(key), tenantId: key === "foreign" ? b : a, name, accessInheritanceMode: "EXPLICIT",
      ...(key === "restricted-parent" ? { folderId: restrictedFolder } : {}),
      ...(key === "archived" ? { archivedAt: new Date() } : {}),
      ...(key === "trashed" ? { trashedAt: new Date() } : {}),
    })) });
    await db.workspaceAccessGrant.createMany({ data: names.filter(([key]) => key !== "foreign").map(([key]) => ({
      tenantId: a, documentId: doc(key), resourceType: "DOCUMENT", subjectType: "PERSON", accessLevel: "VIEW",
      personId: key === "private" || key.startsWith("crowd-") ? otherPerson : person,
    })) });
    await db.workspaceDocumentVersion.createMany({ data: names.map(([key]) => ({
      id: ver(key), tenantId: key === "foreign" || key === "foreign-pointer" ? b : a,
      documentId: doc(key), versionNumber: 1, status: key === "superseded" ? "SUPERSEDED" : "CURRENT",
      filename: "PRIVATE_FILE_NAME.txt", mimeType: "text/plain", sizeBytes: 1, storageKey: "DO_NOT_RETURN_STORAGE",
    })) });
    await db.workspaceDocumentVersionScan.createMany({ data: names.filter(([key]) => key !== "no-scan").map(([key]) => ({
      tenantId: key === "foreign" || key === "foreign-pointer" ? b : a, workspaceDocumentVersionId: ver(key),
      state: key === "pending" || key.startsWith("pending-") ? "PENDING" : key === "infected" ? "INFECTED" : "CLEAN",
    })) });
    for (const [key] of names) {
      if (key === "sibling") continue;
      await db.workspaceDocument.update({ where: { id: doc(key) }, data: {
        currentVersionId: ver(key === "wrong-pointer" ? "sibling" : key),
      } });
    }
    const expected = { kind: "documents", title: "Z Budget Report", href: "/dashboard/workspace?document=" + doc("valid"), reference: null, status: null };
    try {
      session();
      expect(await find("Dokument Budget")).toEqual([expected]);
      expect(await find("Dokumente Z Budget Report")).toEqual([expected]);
      expect(await find("Budget")).toEqual([]); // explicit document scope only
      expect(await find("Dokument PRIVATE_FILE_NAME")).toEqual([]);
      expect(await find("Dokument DO_NOT_RETURN_STORAGE")).toEqual([]);
      expect(await find("Dokument %%")).toEqual([]);
      expect(await find("Dokument Budget'")).toEqual([]);
      expect(await find("Dokument status:aktiv")).toEqual([]);
      session(taskOnly);
      expect(await find("Dokument Budget")).toEqual([]);
      session(reader, b);
      expect(await find("Dokument Budget")).toEqual([]);
      session();
      const times: number[] = [];
      for (let i = 0; i < 12; i++) {
        const start = performance.now();
        expect(await find("Dokument Budget")).toEqual([expected]);
        times.push(performance.now() - start);
      }
      times.sort((x,y) => x-y);
      console.log("local document search warm milliseconds", { count: times.length, p50: times[5], p95: times[11], max: times[11] });
      await db.workspaceDocumentVersionScan.update({ where: { workspaceDocumentVersionId: ver("valid") }, data: { state: "PENDING" } });
      expect(await find("Dokument Budget")).toEqual([]);
      await db.workspaceDocumentVersionScan.update({ where: { workspaceDocumentVersionId: ver("valid") }, data: { state: "CLEAN" } });
      await db.workspaceAccessGrant.updateMany({ where: { tenantId: a, documentId: doc("valid") }, data: { personId: otherPerson } });
      expect(await find("Dokument Budget")).toEqual([]);
      await db.workspaceAccessGrant.updateMany({ where: { tenantId: a, documentId: doc("valid") }, data: { personId: person } });
      await db.rolePermission.deleteMany({ where: { roleId: role, permissionId: permission.id } });
      expect(await find("Dokument Budget")).toEqual([]);
    } finally {
      await db.rolePermission.deleteMany({ where: { roleId: role, permissionId: permission.id } });
    }
  }, 60_000);
  it("samples warm authorized record search latency with synthetic rows", async () => {
    session();
    const queries = ["Ziele Unified", "SCE-" + ref, "Unified", "Meine offenen Aufgaben", "Personen Müller", "Team F2"];
    for (const q of queries) await find(q);
    const times = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      await find(queries[i % queries.length]);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.log("local search warm milliseconds", { count: times.length, p50: times[9], p95: times[18], max: times[19] });
  }, 30_000);
  it("rejects missing authentication and invalid payload", async () => {
    state.auth.mockResolvedValue(null);
    expect((await request("Unified")).status).toBe(401);
    expect((await request("x".repeat(181))).status).toBe(400);
    expect((await request({ query: "Unified" })).status).toBe(400);
  });
});
