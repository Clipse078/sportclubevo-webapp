import { beforeEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ gate: vi.fn(), redirect: vi.fn((to: string) => { throw new Error(to); }) }));
vi.mock("@/lib/permissions/require-platform-api-permission", () => ({ requirePlatformApiPermission: f.gate }));
vi.mock("next/navigation", () => ({ redirect: f.redirect }));
import { requirePlatformPagePermission } from "../require-platform-page-permission";
beforeEach(() => { vi.clearAllMocks(); });
it.each([[401, "/login"], [403, "/dashboard"]])("redirects denied platform reads (%s)", async (status, path) => {
  f.gate.mockResolvedValue({ ok: false, status });
  await expect(requirePlatformPagePermission("users.manage")).rejects.toThrow(path);
});
it("uses the actor checked by the live platform API guard", async () => {
  const session = { user: { id: "synthetic-admin" } };
  f.gate.mockResolvedValue({ ok: true, session });
  expect(await requirePlatformPagePermission("users.manage")).toBe(session);
  expect(f.gate).toHaveBeenCalledWith("users.manage");
});
