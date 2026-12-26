import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  auth: vi.fn(),
  tenant: vi.fn(),
  scope: vi.fn(),
  render: vi.fn(),
  direct: vi.fn(),
  send: vi.fn(),
  detail: vi.fn(),
  team: vi.fn(),
  eventTeam: vi.fn(),
  sponsor: vi.fn(),
  orgUnit: vi.fn(),
  event: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocked.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocked.tenant }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: mocked.direct }));
vi.mock("@/lib/communication/club/club-communication-authorization", () => ({
  requireClubCommunicationSend: mocked.send,
  requireClubCommunicationEngagementDetail: mocked.detail,
}));
vi.mock("@/lib/communication/personalisation/personalisation-authorization", () => ({
  assertPersonalisationPreviewRecipientAuthorized: mocked.scope,
}));
vi.mock("@/lib/communication/personalisation/personalisation-engine", () => ({
  previewPersonalisationForRecipient: mocked.render,
  validatePersonalisationTemplate: () => ({}),
}));
vi.mock("@/lib/communication/team/team-communication-authorization", () => ({
  requireTeamCommunicationSend: mocked.team,
}));
vi.mock("@/lib/communication/event/event-participation-anchor", () => ({
  resolveTeamIdForEventContextRef: mocked.eventTeam,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: mocked.sponsor },
    orgUnit: { findFirst: mocked.orgUnit },
    event: { findFirst: mocked.event },
  },
}));

import { POST } from "../route";

const input = {
  subjectPersonId: "fictional-person",
  bodyText: "Fiktive Vorschau",
  contextRef: { kind: "ORGANISATION", tenantId: "fictional-club" },
  audience: { composition: "UNION", components: [{ explicit: { includePersonIds: ["fictional-person"] } }] },
};
function request(overrides: Record<string, unknown> = {}) {
  return new NextRequest("https://example.invalid/api/communication/personalisation/preview", {
    method: "POST", body: JSON.stringify({ ...input, ...overrides }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocked.auth.mockResolvedValue({ user: { id: "fictional-sender", activeTenantId: "fictional-club" } });
  mocked.tenant.mockResolvedValue({ id: "fictional-club", key: "club" });
  mocked.render.mockResolvedValue({ renderedBodyText: input.bodyText });
});

it.each([
  { audience: undefined },
  { audience: { composition: "UNION", components: [{}] } },
  { contextRef: { kind: "ORGANISATION", tenantId: "different-club" } },
])("requires a tenant-bound context and a valid audience before rendering", async (overrides) => {
  expect((await POST(request(overrides))).status).toBe(400);
  expect(mocked.scope).not.toHaveBeenCalled();
  expect(mocked.render).not.toHaveBeenCalled();
});

it("rejects a mismatched active tenant", async () => {
  mocked.tenant.mockResolvedValue({ id: "different-club", key: "different" });
  expect((await POST(request())).status).toBe(400);
  expect(mocked.render).not.toHaveBeenCalled();
});

it("requires permission to view organisation recipient details", async () => {
  mocked.detail.mockRejectedValue(new Error("denied"));
  expect((await POST(request())).status).toBe(403);
  expect(mocked.scope).not.toHaveBeenCalled();
  expect(mocked.render).not.toHaveBeenCalled();
});

it("uses the direct-message access rule for direct previews", async () => {
  mocked.direct.mockRejectedValue(new Error("denied"));
  const response = await POST(request({ contextRef: { kind: "DIRECT", tenantId: "fictional-club" } }));
  expect(response.status).toBe(403);
  expect(mocked.direct).toHaveBeenCalledOnce();
  expect(mocked.render).not.toHaveBeenCalled();
});

it("rejects recipients excluded by the canonical scope and preference resolution", async () => {
  mocked.scope.mockRejectedValue(new Error("not eligible"));
  expect((await POST(request())).status).toBe(403);
  expect(mocked.render).not.toHaveBeenCalled();
});

it("uses existing team send scope before resolving a team preview", async () => {
  mocked.team.mockRejectedValue(new Error("denied"));
  expect((await POST(request({ contextRef: { kind: "TEAM", teamId: "fictional-team" } }))).status).toBe(403);
  expect(mocked.team).toHaveBeenCalledWith({
    tenantId: "fictional-club", tenantKey: "club", userId: "fictional-sender", teamId: "fictional-team",
  });
  expect(mocked.scope).not.toHaveBeenCalled();
});

it("checks the owning team's send scope for event previews", async () => {
  mocked.eventTeam.mockResolvedValue("fictional-team");
  const response = await POST(request({ contextRef: { kind: "EVENT", eventId: "fictional-event" } }));
  expect(response.status).toBe(200);
  expect(mocked.eventTeam).toHaveBeenCalledWith({ tenantId: "fictional-club", contextEventId: "fictional-event" });
  expect(mocked.team).toHaveBeenCalledWith(expect.objectContaining({ teamId: "fictional-team" }));
  expect(mocked.scope).toHaveBeenCalledWith(expect.objectContaining({ category: "TEAM_OPERATIONAL" }));
  expect(mocked.detail).not.toHaveBeenCalled();
});

it("never resolves recipients for a sponsor outside the active tenant", async () => {
  mocked.sponsor.mockResolvedValue(null);
  const response = await POST(request({ contextRef: { kind: "SPONSOR", sponsorId: "unavailable-sponsor" } }));
  expect(response.status).toBe(403);
  expect(mocked.sponsor).toHaveBeenCalledWith({
    where: { tenantId: "fictional-club", id: "unavailable-sponsor" }, select: { id: true },
  });
  expect(mocked.scope).not.toHaveBeenCalled();
});

it("uses campaign eligibility and keeps previews private", async () => {
  const response = await POST(request({ communicationKind: "CAMPAIGN" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocked.scope).toHaveBeenCalledWith(expect.objectContaining({
    tenantId: "fictional-club", senderUserId: "fictional-sender", subjectPersonId: "fictional-person",
    category: "SPONSOR_COMMERCIAL",
  }));
});
