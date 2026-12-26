import { beforeEach, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const f = vi.hoisted(() => ({ auth: vi.fn(), save: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: f.auth }));
vi.mock("@/lib/admin/people-access/user-permission-overrides", () => ({
  syncUserPermissionOverrides: f.save,
  readOverrideReview: f.read,
  UserPermissionOverrideError: class extends Error {},
  OverrideReviewConflict: class extends Error {},
}));
import { GET, PUT } from "@/app/api/admin/users/[userId]/permission-overrides/route";

const ctx = { params: Promise.resolve({ userId: "member" }) };
const valid = { permissionKey: "teams.view", effect: "DENY" };
const revision = "a".repeat(64);
const put = (data: unknown) => PUT({ json: async () => data } as NextRequest, ctx);

beforeEach(() => {
  vi.clearAllMocks();
  f.auth.mockResolvedValue({ ok: true, session: { user: {
    id: "account", effectiveUserId: "editor", activeTenantId: "club",
  } } });
});

it.each([null, {}, { overrides: [] }, { revision }, { revision, overrides: null },
  { revision, overrides: [valid, null] }, { revision, overrides: [valid, valid] },
  { revision, overrides: [{ ...valid, permissionKey: " " }] },
  { revision, overrides: [{ ...valid, effect: "BOTH" }] },
])("never interprets a partial request as a reset (%#)", async data => {
  expect((await put(data)).status).toBe(400);
  expect(f.save).not.toHaveBeenCalled();
});

it("binds an explicit reset to the reviewed revision, tenant and effective actor", async () => {
  f.save.mockResolvedValueOnce({ revision: "b".repeat(64) });
  const response = await put({ revision, overrides: [], tenantId: "other", source: "invitation" });
  expect(response.status).toBe(200);
  expect(f.save).toHaveBeenCalledWith({
    tenantId: "club", userId: "member", actorUserId: "editor", overrides: [], revision,
  });
  expect(await response.json()).toEqual({ success: true, revision: "b".repeat(64) });
});

it("does not serve a cached review or disclose foreign records", async () => {
  f.read.mockResolvedValueOnce(null);
  const response = await GET({} as NextRequest, ctx);
  expect(response.status).toBe(404);
  expect(f.read).toHaveBeenCalledWith("club", "member");
  f.read.mockResolvedValueOnce({ revision, overrides: [valid] });
  const next = await GET({} as NextRequest, ctx);
  expect(next.headers.get("cache-control")).toContain("no-store");
  expect(await next.json()).toEqual({ revision, overrides: [valid] });
});

it("stops denied reads and writes before fetching a review", async () => {
  f.auth.mockResolvedValue({ ok: false, status: 403, error: "Forbidden" });
  expect((await GET({} as NextRequest, ctx)).status).toBe(403);
  expect((await put({ revision, overrides: [] })).status).toBe(403);
  expect(f.read).not.toHaveBeenCalled();
  expect(f.save).not.toHaveBeenCalled();
});
