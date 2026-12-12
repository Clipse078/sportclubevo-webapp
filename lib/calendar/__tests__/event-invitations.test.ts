import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/dashboard/event-invitations/route";
import { eventInvitationEmail } from "@/lib/email/templates/event-invitation";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";

const mocks = vi.hoisted(() => ({
  sender: vi.fn(), access: vi.fn(), guard: vi.fn(), participants: vi.fn(), sent: vi.fn(), record: vi.fn(),
  programme: vi.fn(), mail: vi.fn(), recipients: vi.fn(), users: vi.fn(), sports: vi.fn(),
  permissions: vi.fn(), preferences: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: mocks.access }));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({ requireApiAnyPermission: mocks.permissions }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireMeetingAccess: mocks.guard }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: async () => "/club.png" }));
vi.mock("@/lib/server/public-action-base-url", () => ({ resolvePublicActionBaseUrl: () => new URL("https://example.test") }));
vi.mock("@/lib/email/resolve-transactional-sce-email-logo-url", () => ({
  resolveTransactionalSceEmailLogoAbsoluteUrl: () => "https://example.test/sce.png",
}));
vi.mock("@/lib/email/mailer", () => ({ sendMail: mocks.mail }));
vi.mock("@/lib/personal-agenda/load-personal-programme", () => ({ loadPersonalProgramme: mocks.programme }));
vi.mock("@/lib/notifications/preference-service", () => ({ loadEffectivePreferencesForUsers: mocks.preferences }));
vi.mock("@/lib/communication/event/event-participation-anchor", () => ({ resolveEventParticipationAnchor: mocks.sports }));
vi.mock("@/lib/events/domain-audience/club-event-participation-anchor", () => ({ resolveClubEventParticipationAnchor: mocks.sports }));
vi.mock("@/lib/participation/participation-audience-resolution", () => ({ listParticipationSubjectPersonIds: mocks.recipients }));
vi.mock("@/lib/participation/authorization", () => ({ getUserIdsAuthorizedToRespondForPerson: async () => ["a"] }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  meeting: { findFirst: mocks.participants },
  tenant: { findUniqueOrThrow: async () => ({ name: "SCE Club", timezone: "Europe/Zurich" }) },
  user: { findMany: mocks.users, findUnique: async () => ({ firstName: "FC Test", lastName: "Admin" }) }, person: { findFirst: mocks.sender, findMany: async () => [] },
  auditLog: { findMany: mocks.sent, upsert: mocks.record },
  event: { findFirst: async () => ({ type: "MATCH", teamId: "team", teamSeasonId: "season", startAt: start }) },
} }));

const start = new Date("2099-01-14T18:00:00Z");
const meeting = { id: "meeting:vl", sourceType: "MEETING", startsAt: start, status: "scheduled",
  title: "VL-Sitzung", deepLink: "/vereinsleitung/meetings/vl", venue: "Internal meeting code" };
function action(version?: string, resourceKey = "meeting:vl") {
  return POST(new Request("https://example.test/api/dashboard/event-invitations", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: version ? "send" : "preview", version, resourceKey, email: "untrusted@example.test" }),
  }));
}
describe("SCE event invitations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.access.mockResolvedValue({ ok: true, context: { actor: {}, tenantId: "club", actorUserId: "manager" } });
    mocks.sender.mockResolvedValue({ firstName: "Lisa", lastName: "Keller", imageUrl: "https://demo.public.blob.vercel-storage.com/person-photos/club/p.png" });
    mocks.guard.mockResolvedValue({ ok: true });
    mocks.permissions.mockResolvedValue({ ok: true, session: { user: { id: "manager", activeTenantId: "club" } } });
    mocks.participants.mockResolvedValue({ meetingDate: start, participants: [{ userId: "a" }, { userId: "a" }] });
    mocks.users.mockResolvedValue([{ id: "a", email: "a@example.test" }]);
    mocks.preferences.mockResolvedValue(new Map([["a", { emailEnabled: true }]]));
    mocks.programme.mockResolvedValue({ items: [meeting] });
    mocks.mail.mockResolvedValue({ providerMessageId: "message" });
    mocks.sent.mockResolvedValue([]);
  });
  it("requires meeting write access and a current recipient review", async () => {
    mocks.guard.mockResolvedValueOnce({ ok: false, response: new Response(null, { status: 403 }) });
    expect((await action()).status).toBe(403);
    expect(mocks.participants).not.toHaveBeenCalled();
    const preview = await (await action()).json();
    expect(preview.count).toBe(1);
    mocks.preferences.mockResolvedValue(new Map());
    expect((await action(preview.version)).status).toBe(409);
    expect(mocks.mail).not.toHaveBeenCalled();
  });
  it("sends one branded email with four choices and remembers provider acceptance", async () => {
    const { version } = await (await action()).json();
    expect(mocks.mail).not.toHaveBeenCalled();
    expect(await (await action(version)).json()).toMatchObject({ sent: 1, failed: 0 });
    expect(mocks.mail).toHaveBeenCalledTimes(1);
    const mail = mocks.mail.mock.calls[0]![0];
    expect(mocks.sender).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "club", userId: "manager", isActive: true } }));
    expect(mail.html).toContain("<strong>Lisa Keller</strong> lädt dich ein.");
    expect(mail.html).toContain("person-photos/club/p.png");
    expect(mail.text).toContain("Lisa Keller lädt dich ein.");
    expect(mail.to).toBe("a@example.test");
    expect(mail.html).toContain("https://example.test/sce.png");
    expect(mail.html).toContain("https://example.test/club.png");
    expect(mail.html).not.toContain("Internal meeting code");
    expect(mail.html).not.toMatch(/Export|\.ics/);
    for (const provider of ["google", "apple", "outlook", "other"]) {
      expect(mail.html).toContain("&amp;kalender=" + provider);
      expect(mail.text).toContain("einladung=meeting%3Avl&kalender=" + provider);
    }
    mocks.sent.mockResolvedValue([{ id: mail.idempotencyKey }]);
    expect(await (await action()).json()).toMatchObject({ count: 0, alreadySent: 1 });
  });
  it("skips revoked access and retains failed mail for retry", async () => {
    const { version } = await (await action()).json();
    mocks.programme.mockResolvedValueOnce({ items: [] });
    expect(await (await action(version)).json()).toMatchObject({ sent: 0, skipped: 1 });
    mocks.mail.mockRejectedValueOnce(new Error("unavailable"));
    expect(await (await action(version)).json()).toMatchObject({ sent: 0, failed: 1 });
    expect(mocks.record).not.toHaveBeenCalled();
    expect(await (await action(version)).json()).toMatchObject({ sent: 1 });
  });
  it("uses the outstanding sports audience and excludes past meetings", async () => {
    mocks.recipients.mockResolvedValue(["one", "two"]);
    expect(await (await action(undefined, "event:1")).json()).toMatchObject({ count: 1 });
    expect(mocks.recipients).toHaveBeenCalledWith(expect.objectContaining({ preset: "NOT_RESPONDED" }));
    mocks.participants.mockResolvedValue({ participants: [], meetingDate: new Date(0) });
    expect((await action()).status).toBe(404);
  });
  it("uses initials and plain text when a sender's photo is untrusted", async () => {
    mocks.sender.mockResolvedValue({ firstName: "Anna", lastName: "<Meier>", imageUrl: "https://external.test/track" });
    const { version } = await (await action()).json();
    await action(version);
    const { html, text } = mocks.mail.mock.calls[0]![0];
    expect(html).not.toContain("external.test");
    expect(html).toContain("Anna &lt;Meier&gt;");
    expect(html).toContain(">A&lt;</td>");
    expect(text).toContain("Anna <Meier> lädt dich ein.");
  });
  it("escapes markup and preserves both authoritative crests in home-away order", () => {
    const { html } = eventInvitationEmail({
      tenant: "FC <Club>", base: new URL("https://example.test"), resourceKey: "event:e",
      day: "2099-01-14", when: "19:00", title: "Spiel", href: "/dashboard/activity/event/e",
      fixture: { home: buildClubIdentity({ displayName: "Home", logoUrl: "/home.png" }),
        away: buildClubIdentity({ displayName: "Away", logoUrl: "/away.png" }) },
    });
    expect(html).toContain("FC &lt;Club&gt;");
    expect(html).toMatch(/home\.png[\s\S]+away\.png/);
  });
});
