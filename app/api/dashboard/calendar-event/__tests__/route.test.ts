import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), event: vi.fn(), meeting: vi.fn(), detail: vi.fn(), programme: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocks.session }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => ({ id: "a", timezone: "Europe/Zurich" }) }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: async () => ({ platform: [], tenant: ["events.view"] }),
}));
vi.mock("@/lib/server/public-action-base-url", () => ({ resolvePublicActionBaseUrl: () => new URL("https://example.test") }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  event: { findFirst: mocks.event }, meeting: { findFirst: mocks.meeting },
} }));
vi.mock("@/lib/sporting-activity-detail/load-sporting-activity-detail", () => ({ loadSportingActivityDetail: mocks.detail }));
vi.mock("@/lib/personal-agenda/load-personal-programme", () => ({ loadPersonalProgramme: mocks.programme }));

const start = new Date("2026-12-15T12:00:00Z");
function call(resourceKey: string, provider = "apple") {
  return POST(new Request("https://example.test/api/dashboard/calendar-event", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resourceKey, provider, tenantId: "b", title: "Injected" }),
  }));
}
const detail = {
  resourceKey: "event:1", kind: "MATCH",
  presentation: {
    schedule: { startAt: start.toISOString() }, status: "scheduled",
    identity: { title: "Spiel" }, location: { venueName: "Sportplatz" },
  },
  match: { scePresentation: { fixture: { home: { displayName: "Heim" }, away: { displayName: "Gast" } } } },
  participantInformation: [{ label: "Notes", value: "private" }],
};

describe("calendar event endpoint", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ user: { id: "viewer" } });
    mocks.event.mockResolvedValue({ type: "MATCH", startAt: start });
    mocks.detail.mockResolvedValue({ ok: true, detail });
  });
  it.each(["outlook", "apple", "other"])("serves an authorised private copy to %s", async (provider) => {
    const response = await call("event:1", provider);
    expect(response.headers.get("content-type")).toContain("text/calendar");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const file = await response.text();
    expect(file).toContain("SUMMARY:Heim – Gast");
    expect(file).not.toMatch(/private|Injected/);
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: "a", status: "SCHEDULED", reviewStage: { in: ["APPROVED", "PUBLISHED"] } }),
    }));
    expect(mocks.detail).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "a", userId: "viewer" }));
  });
  it("rechecks access, rejects unavailable or unpublished records and unauthenticated requests", async () => {
    mocks.detail.mockResolvedValueOnce({ ok: false });
    expect((await call("event:1")).status).toBe(404);
    mocks.event.mockResolvedValueOnce(null);
    expect((await call("event:1")).status).toBe(404);
    mocks.session.mockResolvedValueOnce(null);
    expect((await call("event:1")).status).toBe(401);
    expect((await call("task:1")).status).toBe(400);
  });
  it.each(["cancelled", "postponed", "completed"])("does not add %s training", async (status) => {
    mocks.detail.mockResolvedValue({ ok: true, detail: { resourceKey: "training-session:1", presentation: { status } } });
    expect((await call("training-session:1")).status).toBe(404);
  });
  it.each(["training-session:1", "event:1"])("links to a single scheduled training or tournament %s", async (key) => {
    mocks.event.mockResolvedValue({ type: "TOURNAMENT" });
    mocks.detail.mockResolvedValue({ ok: true, detail: { resourceKey: key, presentation: detail.presentation } });
    const { url } = await (await call(key, "google")).json();
    expect(new URL(url).searchParams.get("details")).toContain("/dashboard/activity/" + key.replace(":", "/"));
  });
  it.each(["meeting:1", "event:1"])("rechecks personal programme membership for %s", async (key) => {
    mocks.event.mockResolvedValue({ type: "OTHER", startAt: start });
    mocks.meeting.mockResolvedValue({ meetingDate: start });
    mocks.programme.mockResolvedValueOnce({ items: [] });
    expect((await call(key)).status).toBe(404);
    mocks.programme.mockResolvedValue({ items: [{
      id: key, sourceType: key === "meeting:1" ? "MEETING" : "EVENT", title: "Committee",
      status: "scheduled", startsAt: start, venue: "Boardroom", deepLink: "/vereinsleitung/meetings/board",
    }] });
    const copy = await (await call(key)).text();
    if (key === "meeting:1") expect(copy).not.toMatch(/Committee|Boardroom/);
    else expect(copy).toContain("SUMMARY:Committee");
  });
});
