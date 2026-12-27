import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ tenant: vi.fn(), permission: vi.fn(), access: vi.fn(), list: vi.fn(), test: vi.fn(), stage: true }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.tenant }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: mocks.permission }));
vi.mock("@/lib/communication/inbox/route-access", () => ({ INBOX_SETTINGS_PERMISSIONS: ["settings"], INBOX_VIEW_PERMISSIONS: ["view"] }));
vi.mock("@/lib/communication/request-workspace-access", () => ({ getRequestCommunicationWorkspaceAccess: mocks.access }));
vi.mock("@/lib/env", () => ({ getRuntimeEnvironment: () => ({ isAcceptance: mocks.stage }) }));
vi.mock("@/lib/communication/inbox/mailbox-service", () => ({
  listCommunicationCenterMailboxes: mocks.list, testCommunicationCenterMailboxConnection: mocks.test,
}));
import { GET, POST } from "../route";
import { POST as testConnection } from "../[mailboxId]/test-connection/route";

const request = () => testConnection(new Request("https://fixture.example.test/api"), { params: Promise.resolve({ mailboxId: "mb1" }) });
describe("Retire mailbox linking without deleting legacy history", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.stage = true;
    mocks.permission.mockResolvedValue({ user: { id: "u1" } });
    mocks.tenant.mockResolvedValue({ id: "tenant-a", key: "fixture" });
    mocks.access.mockResolvedValue({ mailboxSettings: true });
    mocks.list.mockResolvedValue([{ id: "mb1", displayName: "Fiktiv", emailAddress: "fixture@example.test", status: "ACTIVE",
      hasCredential: true, lastSyncSuccessAt: null, lastSyncErrorMessage: "private provider error",
      imapHost: "private host", imapUsername: "private username", credentialEncrypted: "private credential" }]);
  });
  it("rejects creation even for eligible administrators", async () => {
    const response = await POST();
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ code: "MAILBOX_LINKING_RETIRED" });
    expect(mocks.permission).toHaveBeenCalledWith(["settings"]);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("retains settings-only tenant-scoped read of prior connections without connection details", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.permission).toHaveBeenCalledWith(["settings"]);
    expect(mocks.access).toHaveBeenCalledWith("u1", "tenant-a", "fixture");
    expect(mocks.list).toHaveBeenCalledWith("tenant-a");
    const payload = await response.json();
    expect(payload.mailboxes).toEqual([{ id: "mb1", displayName: "Fiktiv",
      emailAddress: "fixture@example.test", status: "ACTIVE", hasCredential: true,
      lastSyncSuccessAt: null, lastSyncErrorMessage: "Der letzte Postfachabruf war nicht erfolgreich." }]);
    expect(JSON.stringify(payload)).not.toContain("private");
  });
  it("refuses unauthenticated requests", async () => {
    mocks.permission.mockResolvedValue(null);
    expect((await POST()).status).toBe(401);
  });
  it.each([null, { mailboxSettings: false }])("blocks all settings endpoints before data or connector access (%j)", async access => {
    mocks.access.mockResolvedValue(access);
    expect((await GET()).status).toBe(403);
    expect((await POST()).status).toBe(403);
    expect((await request()).status).toBe(403);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.test).not.toHaveBeenCalled();
  });
  it("blocks legacy external connection test on STAGE without reaching the connector", async () => {
    expect((await request()).status).toBe(403);
    expect(mocks.test).not.toHaveBeenCalled();
  });
  it("maps mock connector diagnostics to generic private response", async () => {
    mocks.stage = false;
    mocks.test.mockResolvedValue({ ok: false, code: "PRIVATE", message: "private provider error" });
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: false, code: "CONNECTION_FAILED", message: "Die Verbindung konnte nicht geprüft werden." });
    expect(mocks.test).toHaveBeenCalledWith({ tenantId: "tenant-a", mailboxId: "mb1" });
  });
});
