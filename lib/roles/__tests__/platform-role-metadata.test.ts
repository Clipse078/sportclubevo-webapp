import "dotenv/config";
import { afterAll, beforeAll, expect, it } from "vitest";
import { prisma, createPlatformEditorFixture, createTestUser, uniqueSuffix } from "./test-helpers";
import { createPlatformRole, updatePlatformRole } from "../platform-role-metadata";
import { setPlatformUserRoles } from "../platform-mutations";

let editor: Awaited<ReturnType<typeof createPlatformEditorFixture>>;
let lower: Awaited<ReturnType<typeof createTestUser>>;
const roleIds: string[] = [];
const details = { name: "Synthetic role", description: null, canAccessVereinsleitung: false, canAttendVereinsleitungMeetings: false };
beforeAll(async () => {
  editor = await createPlatformEditorFixture();
  lower = await createTestUser("platform-meta-lower");
  await prisma.userRole.create({ data: { userId: lower.id, roleId: editor.delegateRoleId, tenantId: null } });
});
afterAll(async () => {
  if (lower) {
    await prisma.userRole.deleteMany({ where: { userId: lower.id } });
    await prisma.user.delete({ where: { id: lower.id } });
  }
  await prisma.role.deleteMany({ where: { id: { in: roleIds } } });
  await editor?.cleanup();
});

it("serializes simultaneous reviewed metadata edits on a disposable PostgreSQL database", async () => {
  const role = await createPlatformRole({ key: `synthetic_meta_${uniqueSuffix()}`, actorUserId: editor.actorId, details });
  roleIds.push(role.id);
  const change = { roleId: role.id, actorUserId: editor.actorId, expectedUpdatedAt: role.updatedAt.toISOString() };
  const results = await Promise.allSettled([
    updatePlatformRole({ ...change, details: { ...details, name: "Reviewed A" } }),
    updatePlatformRole({ ...change, details: { ...details, name: "Reviewed B" } }),
  ]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  const failed = results.find(r => r.status === "rejected");
  expect(failed).toMatchObject({ reason: { code: "STALE_REVIEW" } });
  const stored = await prisma.role.findUniqueOrThrow({ where: { id: role.id } });
  expect(["Reviewed A", "Reviewed B"]).toContain(stored.name);
  expect(stored.updatedAt.getTime()).toBeGreaterThan(role.updatedAt.getTime());
});

it("prevents legacy platform editors creating, editing or assigning an unheld Vereinsleitung capability", async () => {
  const privileged = { ...details, canAccessVereinsleitung: true };
  const key = `synthetic_meta_${uniqueSuffix()}`;
  await expect(createPlatformRole({ key, actorUserId: lower.id, details: privileged })).rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
  expect(await prisma.role.findUnique({ where: { key } })).toBeNull();
  const role = await createPlatformRole({ key, actorUserId: editor.actorId, details });
  roleIds.push(role.id);
  const change = { roleId: role.id, expectedUpdatedAt: role.updatedAt.toISOString(), details: privileged };
  await expect(updatePlatformRole({ ...change, actorUserId: lower.id })).rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
  const updated = await updatePlatformRole({ ...change, actorUserId: editor.actorId });
  expect(updated.canAccessVereinsleitung).toBe(true);
  await expect(setPlatformUserRoles({
    userId: lower.id, expectedRoleIds: [editor.delegateRoleId], actorUserId: lower.id,
    roleIds: [editor.delegateRoleId, role.id],
  })).rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
  expect(await prisma.userRole.count({ where: { userId: lower.id, roleId: role.id } })).toBe(0);
});
