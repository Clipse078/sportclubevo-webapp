// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(), tenant: vi.fn(), manage: vi.fn(), send: vi.fn(), copy: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.tenant }));
vi.mock("@/lib/communication/templates/platform-template-authorization", () => ({
  requirePlatformTemplateManage: mocks.manage,
}));
vi.mock("@/lib/communication/club/club-communication-authorization", () => ({
  requireClubCommunicationSend: mocks.send,
}));
vi.mock("@/lib/communication/templates/platform-template-service", () => ({
  createTemplateFromCommunication: mocks.copy,
}));
import { POST } from "../route";
const request = (body: unknown) => new Request("http://localhost/api/communication/templates/from-communication", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "fixture-actor" } });
  mocks.tenant.mockResolvedValue({ id: "fixture-tenant", key: "fixture" });
  mocks.manage.mockResolvedValue(undefined);
  mocks.send.mockResolvedValue(undefined);
  mocks.copy.mockResolvedValue({ id: "fixture-template" });
});
describe("Copy communication as tenant template", () => {
  it("denies a template manager without communication management rights", async () => {
    mocks.send.mockRejectedValue(new TeamCommunicationForbiddenError());
    expect((await POST(request({ communicationId: "draft", name: "Test" }))).status).toBe(403);
    expect(mocks.copy).not.toHaveBeenCalled();
  });
  it("denies a communication manager without template rights", async () => {
    mocks.manage.mockRejectedValue(new TeamCommunicationForbiddenError());
    expect((await POST(request({ communicationId: "draft", name: "Test" }))).status).toBe(403);
    expect(mocks.copy).not.toHaveBeenCalled();
  });
  it("rejects invalid source identifiers before copying", async () => {
    expect((await POST(request({ communicationId: { id: "draft" }, name: "Test" }))).status).toBe(400);
    expect(mocks.copy).not.toHaveBeenCalled();
  });
  it("passes only the authenticated actor and active tenant to the copy service", async () => {
    expect((await POST(request({
      communicationId: "draft", name: "Test", tenantId: "other", actorUserId: "other",
    }))).status).toBe(201);
    expect(mocks.copy).toHaveBeenCalledWith({
      communicationId: "draft", name: "Test", tenantId: "fixture-tenant", actorUserId: "fixture-actor",
    });
  });
});
