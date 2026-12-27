import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), tenant: vi.fn(), preview: vi.fn(), confirm: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/tenants/queries", () => ({ getTenantFromSession: mocks.tenant }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/org/target-group-delete-service", () => ({
  getTargetGroupDeletionImpact: mocks.preview,
  deleteTargetGroupPermanently: mocks.confirm,
  TargetGroupDeletionError: class TargetGroupDeletionError extends Error {},
}));
import { DELETE } from "../route";
const params = { params: Promise.resolve({ id: "fictional-group" }) };
const version = "2026-12-27T03:00:00.000Z";
const user = { id: "test-actor", activeTenantId: "tenant-a" };
const req = (query = "") => new NextRequest("http://local.test/api/target-groups/fictional-group/permanent" + query, { method: "DELETE" });

describe("permanent group request boundary (all mutations mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user });
    mocks.tenant.mockResolvedValue({ id: "tenant-a", key: "fictional-club", status: "ACTIVE" });
    mocks.preview.mockResolvedValue({ version });
    mocks.confirm.mockResolvedValue(undefined);
  });
  it.each([null, { ...user, activeTenantId: undefined }, { ...user, isImpersonating: true }, { ...user, effectiveUserId: "foreign" }])(
    "denies unsigned, missing tenant and impersonated sessions", async (actor) => {
      mocks.auth.mockResolvedValue(actor ? { user: actor } : null);
      expect((await DELETE(req(), params)).status).toBe(actor ? 403 : 401);
      expect(mocks.preview).not.toHaveBeenCalled();
      expect(mocks.confirm).not.toHaveBeenCalled();
    },
  );
  it("never substitutes a foreign active tenant", async () => {
    mocks.tenant.mockResolvedValue({ id: "tenant-b", key: "other", status: "ACTIVE" });
    expect((await DELETE(req(), params)).status).toBe(403);
    expect(mocks.preview).not.toHaveBeenCalled();
  });
  it("binds both preview and explicit confirmation to the session tenant/actor", async () => {
    const preview = await DELETE(req(), params);
    expect(preview.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await preview.json()).toEqual({ impact: { version }, requiresConfirmation: true });
    expect(mocks.preview).toHaveBeenCalledWith({ tenantId: "tenant-a", userId: "test-actor", targetGroupId: "fictional-group" });
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect((await DELETE(req("?confirm=true&version=" + encodeURIComponent(version)), params)).status).toBe(200);
    expect(mocks.confirm).toHaveBeenCalledWith({ tenantId: "tenant-a", userId: "test-actor", targetGroupId: "fictional-group", version });
  });
});
