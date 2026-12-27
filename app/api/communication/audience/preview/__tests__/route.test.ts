import { beforeEach, describe, expect, test, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  auth: vi.fn(), tenant: vi.fn(), preview: vi.fn(), direct: vi.fn(), send: vi.fn(), detail: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocked.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocked.tenant }));
vi.mock("@/lib/communication/direct/live-direct-scope", () => ({ resolveLiveDirectMessageScope: mocked.direct }));
vi.mock("@/lib/communication/club/club-communication-authorization", () => ({
  requireClubCommunicationSend: mocked.send, requireClubCommunicationEngagementDetail: mocked.detail,
}));
vi.mock("@/lib/communication/audience/communication-audience-preview-service", () => ({
  previewCommunicationAudience: mocked.preview,
}));

import { POST } from "../route";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

const audienceSpec = { composition: "UNION", components: [{ structural: { teamIds: ["fictional-team"] } }] };
function request(body: unknown) {
  return new Request("https://example.invalid/api/communication/audience/preview", { method: "POST", body: JSON.stringify(body) });
}

describe("communication audience preview", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.auth.mockResolvedValue({ user: { id: "fictional-user" } });
    mocked.tenant.mockResolvedValue({ id: "fictional-club", key: "club" });
    mocked.direct.mockResolvedValue("SCOPED");
    mocked.preview.mockResolvedValue({ candidates: 2, effective: 1, excluded: 1, recipients: [] });
  });

  test.each([
    {}, { audienceSpec: null }, { audienceSpec: { composition: "BOGUS" } },
    { audienceSpec, context: "SPONSOR" }, { audienceSpec, context: null },
    { audienceSpec, kind: "UNKNOWN" }, { audienceSpec, includeRecipientDetail: "yes" },
  ])("rejects malformed or unspecified rules before resolving recipients", async body => {
    expect((await POST(request(body))).status).toBe(400);
    expect(mocked.preview).not.toHaveBeenCalled();
  });

  test("uses the active tenant and actor and keeps aggregate results uncached", async () => {
    const response = await POST(request({ tenantId: "different-club", audienceSpec, kind: "ANNOUNCEMENT" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocked.preview).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: "fictional-club", senderUserId: "fictional-user", audience: audienceSpec,
      category: "CLUB_INFORMATION",
    }));
    expect(mocked.detail).not.toHaveBeenCalled();
  });

  test("checks the effective actor rather than the original session user and denies a stale direct grant", async () => {
    mocked.auth.mockResolvedValue({user:{id:"platform",effectiveUserId:"limited"}});
    mocked.direct.mockResolvedValue("NONE");
    const result = await POST(request({audienceSpec,context:"DIRECT"}));
    expect(result.status).toBe(403);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(mocked.direct).toHaveBeenCalledWith(expect.objectContaining({tenantId:"fictional-club",userId:"limited"}));
    expect(mocked.preview).not.toHaveBeenCalled();
  });

  test("does not return a completed preview when direct club scope becomes narrower", async () => {
    mocked.direct.mockResolvedValueOnce("CLUB").mockResolvedValueOnce("SCOPED");
    mocked.preview.mockResolvedValue({recipients:[{personId:"private",displayName:"Private"}]});
    const result = await POST(request({audienceSpec,context:"DIRECT",includeRecipientDetail:true}));
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({error:"Kein Zugriff."});
    expect(mocked.preview).toHaveBeenCalledTimes(1);
  });

  test("does not return a club preview when detail access is revoked while resolving", async () => {
    mocked.detail.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new TeamCommunicationForbiddenError("DENIED"));
    const result=await POST(request({audienceSpec,includeRecipientDetail:true}));
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({error:"Kein Zugriff."});
  });

  test("requires engagement access before requesting identity detail", async () => {
    mocked.detail.mockRejectedValue(new TeamCommunicationForbiddenError("DENIED"));
    const response = await POST(request({ audienceSpec, includeRecipientDetail: true }));
    expect(response.status).toBe(403);
    expect(mocked.preview).not.toHaveBeenCalled();
  });

  test("applies club information preferences regardless of the selected message kind", async () => {
    const response = await POST(request({ audienceSpec, kind: "MESSAGE", purpose: "CLUB_INFORMATION" }));
    expect(response.status).toBe(200);
    expect(mocked.preview).toHaveBeenCalledWith(expect.objectContaining({ category: "CLUB_INFORMATION" }));
  });

  test.each([
    { audienceSpec, context: "ORGANISATION", purpose: "PARTNER_ADVERTISING", includeRecipientDetail: true },
    { audienceSpec: { ...audienceSpec, components: [...audienceSpec.components, { sponsor: { sponsorContactIds: ["fictional"] } }] },
      context: "CAMPAIGN", purpose: "CLUB_INFORMATION", includeRecipientDetail: true },
  ])("does not resolve or disclose recipients for a restricted advertising preview", async body => {
    expect((await POST(request(body))).status).toBe(422);
    expect(mocked.preview).not.toHaveBeenCalled();
  });
});
