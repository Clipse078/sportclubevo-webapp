import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), tenant: vi.fn(), permission: vi.fn(), list: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.tenant }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: mocks.permission }));
vi.mock("@/lib/communication/inbox/route-access", () => ({ INBOX_SETTINGS_PERMISSIONS: ["settings"], INBOX_VIEW_PERMISSIONS: ["view"] }));
vi.mock("@/lib/communication/inbox/mailbox-service", () => ({ listCommunicationCenterMailboxes: mocks.list }));
import { GET, POST } from "../route";

describe("Retire mailbox linking without deleting legacy history", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.permission.mockResolvedValue(undefined);
    mocks.tenant.mockResolvedValue({ id: "tenant-a" });
    mocks.auth.mockResolvedValue({ user: { id: "u1" } });
    mocks.list.mockResolvedValue([{ id: "mb1" }]);
  });
  it("rejects creation even for eligible administrators", async () => {
    const response = await POST();
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ code: "MAILBOX_LINKING_RETIRED" });
    expect(mocks.permission).toHaveBeenCalledWith(["settings"]);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("retains tenant-scoped read of prior connections", async () => {
    expect((await GET()).status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith("tenant-a");
  });
  it("refuses unauthenticated requests", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST()).status).toBe(401);
  });
});
