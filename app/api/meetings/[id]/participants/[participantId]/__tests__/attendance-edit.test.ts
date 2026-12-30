import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { PATCH } from "../route";
import { accessDatabase } from "../../../../../../../scripts/stage/access-memory.mjs";

const session = vi.hoisted(() => ({ actor: "synthetic-editor", tenant: "attendance-tenant", canManage: true }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: session.actor, activeTenantId: session.tenant } }) }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: async () => ({ userId: session.actor, tenantId: session.tenant }) }));
vi.mock("@/lib/visibility/visibility-guards", () => ({
  requireMeetingAccess: async ({ id }: { id: string }) => {
    if (id !== "attendance-meeting") return { ok: false, response: NextResponse.json({}, { status: 404 }) };
    if (!session.canManage) return { ok: false, response: NextResponse.json({}, { status: 403 }) };
    return { ok: true };
  },
}));
vi.mock("@/lib/audit/audit-log", () => ({ logAuditEvent: vi.fn() }));
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  await db.tenant.create({ data: { id: session.tenant, key: session.tenant, name: "Synthetic club" } });
  await db.meeting.createMany({ data: [
    { id: "attendance-meeting", tenantId: session.tenant, slug: "attendance-local", title: "Synthetic meeting", meetingDate: new Date("2026-12-30") },
    { id: "other-meeting", tenantId: session.tenant, slug: "attendance-other", title: "Other meeting", meetingDate: new Date("2026-12-30") },
  ] });
  await db.meetingParticipant.createMany({ data: [
    { id: "attendance-person", meetingId: "attendance-meeting", name: "Synthetic Chair", role: "Chair", status: "INVITED" },
    { id: "other-person", meetingId: "other-meeting", name: "Synthetic Other", role: "Member", status: "EXCUSED" },
  ] });
}, 45_000);
afterAll(async () => fixture?.close());

function update(body: unknown, participantId = "attendance-person", id = "attendance-meeting") {
  return PATCH(new NextRequest("http://localhost/api/meetings/" + id + "/participants/" + participantId, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ id, participantId }) });
}

it("preserves the role, checks previous attendance and returns the exact participant", async () => {
  const response = await update({ status: "PRESENT", beforeStatus: "INVITED" });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ participant: { id: "attendance-person", status: "PRESENT" } });
  expect((await update({ status: "ABSENT", beforeStatus: "INVITED" })).status).toBe(409);
  expect((await update({ status: "INVALID" })).status).toBe(400);
  expect((await update({ status: "PRESENT" }, "other-person")).status).toBe(404);
  expect((await update({ status: "PRESENT" }, "other-person", "other-meeting")).status).toBe(404);
  session.canManage = false;
  expect((await update({ status: "ABSENT" })).status).toBe(403);
  expect(await fixture.db.meetingParticipant.findUnique({ where: { id: "attendance-person" } })).toMatchObject({
    name: "Synthetic Chair", role: "Chair", status: "PRESENT",
  });
});
