import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { GET as getStrategy, PATCH as patchStrategy } from "@/app/api/club-development/club-strategy/route";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";

const tenantId = "test-club", foreignTenant = "foreign-test-club", actorId = "synthetic-editor";
const session = vi.hoisted(() => ({ tenantId: "test-club", actorId: "synthetic-editor", allowed: true, impersonating: false }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
vi.mock("@/auth", () => ({ auth: async () => ({ user: {
  id: session.actorId, activeTenantId: session.tenantId, isImpersonating: session.impersonating,
  effectiveUserId: session.actorId,
} }) }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({
  requireStrategicApiContext: async () => session.allowed ? {
    ok: true, context: {
      tenantId: session.tenantId, actorUserId: session.actorId,
      actor: { tenantId: session.tenantId, userId: session.actorId, permissionKeys: [PERMISSIONS.TARGETS_MANAGE],
        roleKeys: [], teamIds: [], orgUnitIds: [], personId: null },
    },
  } : { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) },
}));
function editStrategy(body: unknown) {
  return patchStrategy(new NextRequest("http://localhost/api/club-development/club-strategy", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}
beforeAll(async () => {
  fixture = await accessDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [
    { id: tenantId, key: tenantId, name: "Synthetic club" },
    { id: foreignTenant, key: foreignTenant, name: "Synthetic foreign club" },
  ] });
  await db.user.create({ data: {
    id: actorId, tenantId, firstName: "Synthetic", lastName: "Editor",
    email: "synthetic@example.invalid", passwordHash: "not-a-credential",
  } });
  await db.clubStrategy.create({ data: { id: "foreign-strategy", tenantId: foreignTenant, title: null } });
}, 45_000);
afterAll(async () => fixture?.close());
beforeEach(() => { Object.assign(session, { tenantId, actorId, allowed: true, impersonating: false }); });

it("reads only the exact editable strategy owner and rejects stale, closed, foreign and unauthorized updates", async () => {
  const { db } = fixture;
  const assignmentId = "owner-edit-strategy";
  await db.clubStrategy.create({ data: { id: assignmentId, tenantId, title: "Owner CAS", situationText: "Private narrative" } });
  await db.person.createMany({ data: [
    { id: "owner-person-a", tenantId, firstName: "Synthetic", lastName: "Owner A", dateOfBirth: new Date("1990-01-01") },
    { id: "owner-person-b", tenantId, firstName: "Synthetic", lastName: "Owner B", dateOfBirth: new Date("1990-01-01") },
    { id: "owner-person-foreign", tenantId: foreignTenant, firstName: "Synthetic", lastName: "Foreign", dateOfBirth: new Date("1990-01-01") },
  ] });
  const read = (id = assignmentId) => getStrategy(new NextRequest("http://localhost/api/club-development/club-strategy?view=assignment&clubStrategyId=" + id));
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const { assignment } = await response.json();
  expect(assignment).toMatchObject({ id: assignmentId, responsiblePersonId: null, contentRevision: 1 });
  expect(assignment).not.toHaveProperty("situationText");
  const body = { clubStrategyId: assignmentId, field: "responsiblePersonId", before: assignment.contentRevision, responsiblePersonId: "owner-person-a" };
  const first = await editStrategy(body);
  expect(first.status).toBe(200);
  expect(await first.json()).toMatchObject({ id: assignmentId, responsiblePersonId: "owner-person-a", contentRevision: 2 });
  expect((await editStrategy({ ...body, responsiblePersonId: "owner-person-b" })).status).toBe(409);
  expect((await editStrategy({ ...body, before: 2, responsiblePersonId: "owner-person-foreign" })).status).toBe(404);
  expect((await read("foreign-strategy")).status).toBe(404);
  expect((await editStrategy({ ...body, clubStrategyId: "foreign-strategy" })).status).toBe(404);
  expect((await editStrategy({ ...body, title: "Not an owner field" })).status).toBe(400);
  session.allowed = false;
  expect((await read()).status).toBe(403);
  expect((await editStrategy({ ...body, before: 2, responsiblePersonId: null })).status).toBe(403);
  session.allowed = true;
  session.impersonating = true;
  expect((await read()).status).toBe(403);
  expect((await editStrategy({ ...body, before: 2, responsiblePersonId: null })).status).toBe(403);
  session.impersonating = false;
  await db.clubStrategy.update({ where: { id: assignmentId }, data: { lifecycle: "Abgeschlossen" } });
  expect((await editStrategy({ ...body, before: 2, responsiblePersonId: null })).status).toBe(409);
  await db.clubStrategy.update({ where: { id: assignmentId }, data: { lifecycle: "Aktiv" } });
  const cleared = await editStrategy({ ...body, before: 2, responsiblePersonId: null });
  expect(cleared.status).toBe(200);
  expect(await cleared.json()).toMatchObject({ id: assignmentId, responsiblePersonId: null, contentRevision: 3 });
  expect(await db.clubStrategy.findUnique({ where: { id: assignmentId } })).toMatchObject({
    title: "Owner CAS", situationText: "Private narrative", responsiblePersonId: null, contentRevision: 3,
  });
  expect(await db.auditLog.count({ where: { entityId: assignmentId, tenantId } })).toBe(2);
});
