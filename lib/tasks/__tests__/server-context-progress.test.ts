import { expect, it, vi } from "vitest";
import { buildTaskServiceContextForActor } from "../server-context";

const { lookup, scope, permissions } = vi.hoisted(() => ({
  lookup: vi.fn(async () => ({ publicReferenceShortCode: "TEST" })),
  scope: vi.fn(async () => ({ memberOrgUnitIds: ["unit"] })),
  permissions: vi.fn(async () => ({ platform: [], tenant: ["tasks.view"] })),
}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { tenant: { findUnique: lookup } } }));
vi.mock("../task-authorization", () => ({ loadTaskAuthScope: scope }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: permissions }));

it("skips only the display code for rollups and preserves the default task context", async () => {
  const compact = await buildTaskServiceContextForActor("reader", "club", { includeReferenceCode: false });
  expect(lookup).not.toHaveBeenCalled();
  expect(scope).toHaveBeenCalledWith("reader", "club");
  expect(permissions).toHaveBeenCalledWith("reader", "club");
  expect(compact?.tenantPublicReferenceShortCode).toBeNull();
  const full = await buildTaskServiceContextForActor("reader", "club");
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(full).toEqual({ ...compact, tenantPublicReferenceShortCode: "TEST" });
});
