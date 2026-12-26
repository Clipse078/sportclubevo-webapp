import { beforeEach, expect, it, vi } from "vitest";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { POST } from "../route";

const f = vi.hoisted(() => ({
  auth: vi.fn(), tenant: vi.fn(), send: vi.fn(), detail: vi.fn(), preview: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: f.tenant }));
vi.mock("@/lib/communication/campaign/campaign-authorization", () => ({
  requireCampaignSend: f.send, requireCampaignEngagementDetail: f.detail,
}));
vi.mock("@/lib/communication/campaign/campaign-preview-service", () => ({
  previewCampaignAudience: f.preview,
}));

const audienceSpec = { composition: "UNION", components: [{ structural: { teamIds: ["fictional-team"] } }] };

function request(body: unknown) {
  return new Request("https://example.invalid/api/communication/campaign/preview", {
    method: "POST", body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  f.auth.mockResolvedValue({ user: { id: "fictional-editor" } });
  f.tenant.mockResolvedValue({ id: "fictional-club", key: "fictional" });
  f.preview.mockResolvedValue({ candidates: 2, effective: 1, excluded: 1 });
});

it("rejects a missing audience and an undefined purpose value", async () => {
  expect((await POST(request({}))).status).toBe(400);
  expect((await POST(request({ audienceSpec, purpose: "unknown" }))).status).toBe(400);
  expect(f.preview).not.toHaveBeenCalled();
});

it("requires recipient-detail permission and uses authenticated tenant scope", async () => {
  f.detail.mockRejectedValueOnce(new TeamCommunicationForbiddenError());
  const detailRequest = request({ audienceSpec, purpose: "CLUB_INFORMATION", includeRecipientDetail: true });
  expect((await POST(detailRequest)).status).toBe(403);
  expect(f.preview).not.toHaveBeenCalled();

  const response = await POST(request({ tenantId: "foreign", audienceSpec, purpose: "CLUB_INFORMATION" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(f.preview).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "fictional-club", includeRecipientDetail: false }));
});

it("rejects an advertising preview even from an otherwise authorised editor", async () => {
  const response = await POST(request({ audienceSpec, purpose: "PARTNER_ADVERTISING" }));
  expect(response.status).toBe(422);
  expect(f.preview).not.toHaveBeenCalled();
});
