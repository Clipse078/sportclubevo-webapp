import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  available: vi.fn(), tenant: vi.fn(), route: vi.fn(), fresh: vi.fn(), upload: vi.fn(),
}));
vi.mock("@/lib/communication/composer-upload-policy", async (original) => ({
  ...await original<typeof import("@/lib/communication/composer-upload-policy")>(),
  composerUploadsAvailable: mocks.available,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.tenant }));
vi.mock("@/lib/permissions/resolve-request-any-permission", () => ({ resolveRequestAnyPermission: mocks.route }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: mocks.fresh }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/communication/attachment-service", () => ({
  createUploadedAttachment: mocks.upload,
  CommunicationAttachmentServiceError: class extends Error { constructor(readonly code: string, message: string) { super(message); } },
}));

import { POST } from "@/app/api/communication/attachments/route";
import { canStageComposerAttachment } from "@/lib/communication/attachment-upload-permissions";

const snapshot = (tenant: string[], denied: string[] = [], legacyDomainAdmin = false) =>
  ({ tenant, denied: new Set(denied), legacyDomainAdmin, platform: [] });
const session = { user: { id: "synthetic-staff" } };
function request(...purposes: string[]) {
  const body = new FormData();
  body.append("file", new File(["%PDF-1.4"], "synthetic.pdf", { type: "application/pdf" }));
  purposes.forEach(purpose => body.append("purpose", purpose));
  return new NextRequest("https://stage.example.test/api/communication/attachments", { method: "POST", body });
}
describe("private composer attachment staging", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.available.mockReturnValue(true);
    mocks.tenant.mockResolvedValue({ id: "club-a", key: "a" });
    mocks.route.mockResolvedValue({ kind: "granted", session });
    mocks.fresh.mockResolvedValue(snapshot([P.COMMUNICATION_INBOX_REPLY]));
    mocks.upload.mockResolvedValue({
      id: "file", sanitizedFilename: "synthetic.pdf", contentType: "application/pdf",
      sizeBytes: 8, lifecycleStatus: "READY", scanStatus: "PENDING", storageKey: "private/object",
    });
  });

  it("blocks paused uploads before reading any file bytes", async () => {
    const actual = await vi.importActual<typeof import("@/lib/communication/composer-upload-policy")>("@/lib/communication/composer-upload-policy");
    expect(actual.composerUploadsAvailable()).toBe(false);
    mocks.available.mockReturnValue(false);
    const input = request("INBOX_REPLY");
    const read = vi.spyOn(input, "formData");
    const response = await POST(input);
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(read).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("stages only for authorized purpose and returns no object locator", async () => {
    const response = await POST(request("INBOX_REPLY"));
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const payload = await response.json();
    expect(payload).toMatchObject({ attachment: { id: "file", scanStatus: "PENDING" } });
    expect(payload.attachment).not.toHaveProperty("storageKey");
    expect(mocks.route).toHaveBeenCalledWith(expect.any(Array), "club-a");
    expect(mocks.fresh).toHaveBeenCalledTimes(2);
    expect(mocks.fresh).toHaveBeenCalledWith(expect.anything(), { tenantId: "club-a", tenantKey: "a", userId: "synthetic-staff" });
    expect(mocks.upload).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "club-a", actorUserId: "synthetic-staff" }));
  });

  it("does not stage an inbox reply using an unrelated or legacy admin grant", async () => {
    mocks.fresh.mockResolvedValue(snapshot([P.COMMUNICATION_CLUB_SEND, P.USERS_MANAGE_MEMBERSHIPS], [P.COMMUNICATION_INBOX_REPLY], true));
    expect((await POST(request("INBOX_REPLY"))).status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect((await POST(request("CLUB_MESSAGE"))).status).toBe(201);
  });

  it("refuses absent exact membership before parsing and never uses platform-only authority", async () => {
    mocks.fresh.mockResolvedValueOnce(null);
    const input = request("INBOX_REPLY");
    const parse = vi.spyOn(input, "formData");
    expect((await POST(input)).status).toBe(403);
    expect(parse).not.toHaveBeenCalled();
    mocks.fresh.mockResolvedValueOnce({ ...snapshot([]), platform:[P.COMMUNICATION_INBOX_REPLY] });
    expect((await POST(request("INBOX_REPLY"))).status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("blocks revocation after parsing, before any storage call", async () => {
    mocks.fresh.mockResolvedValueOnce(snapshot([P.COMMUNICATION_INBOX_REPLY]));
    mocks.fresh.mockResolvedValueOnce(snapshot([], [P.COMMUNICATION_INBOX_REPLY]));
    expect((await POST(request("INBOX_REPLY"))).status).toBe(403);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("preserves a separate registration staging right for older clients only", async () => {
    mocks.fresh.mockResolvedValue(snapshot([P.REGISTRATIONS_EDIT]));
    expect((await POST(request("INBOX_REPLY"))).status).toBe(403);
    expect((await POST(request())).status).toBe(201);
    expect(mocks.upload).toHaveBeenCalledTimes(1);
  });

  it.each([["INBOX_REPLY","DIRECT_MESSAGE"],["unexpected"]])("rejects malformed purposes %j", async (...purposes) => {
    expect((await POST(request(...purposes))).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("keeps campaign and direct send checks separate", () => {
    const scoped = snapshot([P.COMMUNICATION_TEAM_SEND], [P.COMMUNICATION_CLUB_SEND], true);
    expect(canStageComposerAttachment(scoped, "DIRECT_MESSAGE")).toBe(true);
    expect(canStageComposerAttachment(scoped, "CAMPAIGN")).toBe(false);
  });
});
