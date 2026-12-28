import { notifyMeetingChange } from "@/lib/calendar/event-invitations";
import type { InvitationChoice } from "@/lib/calendar/invitation-choices";
import { invitationDestination } from "@/lib/calendar/invitation-choices";
import { invitationContext, proposalTime, recordInvitationReply as recordWithScope } from "@/lib/calendar/invitation-reply";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/dashboard/event-invitations/route";
import { eventInvitationEmail } from "@/lib/email/templates/event-invitation";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";

const mocks = vi.hoisted(() => ({
  membership:vi.fn(), event:vi.fn(), clubReply:vi.fn(), cancelled:vi.fn(), open: vi.fn(), receipt: vi.fn(), save: vi.fn(), respond: vi.fn(), sender: vi.fn(), access: vi.fn(), guard: vi.fn(), participants: vi.fn(), sent: vi.fn(), record: vi.fn(),
  programme: vi.fn(), mail: vi.fn(), recipients: vi.fn(), users: vi.fn(), sports: vi.fn(),
  permissions: vi.fn(), preferences: vi.fn(),
}));
vi.mock("@/lib/participation/participation-service",()=>({respondToParticipation:mocks.respond}));
vi.mock("@/lib/meetings/queries",()=>({getMeetingById:mocks.cancelled}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ resolveLiveTenantActor:async()=>({userId:"a"}), requireStrategicApiContext: mocks.access }));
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
vi.mock("@/lib/participation/authorization", () => ({ assertActorCanRespondForPerson: async()=>({source:"PARENT"}), getUserIdsAuthorizedToRespondForPerson: async () => ["a"] }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenantMembership: {findFirst:mocks.membership},
  meetingParticipant: {findFirst:mocks.open,findMany:async()=>[{id:"m",name:"Lisa Keller"}], updateMany:mocks.save},
  participationResponse:{findFirst:async()=>({note:"Existing"}),upsert:mocks.clubReply},
  meeting: { findFirst: mocks.participants },
  tenant: { findUniqueOrThrow: async () => ({ name: "SCE Club", timezone: "Europe/Zurich" }) },
  user: { findFirst:async()=>({id:"a"}), findMany: mocks.users, findUnique: async () => ({ firstName: "FC Test", lastName: "Admin" }) }, person: { findFirst: mocks.sender, findMany: async ({where}:{where:{id:{in:string[]}}}) => where.id.in.map(id=>({id,firstName:"Lisa",lastName:"Keller"})) },
  auditLog: { findFirst:mocks.receipt, findMany: mocks.sent, upsert: mocks.record },
  event: { findFirst: mocks.event },
} }));

const accountScope = (tenantId: string, userId: string) => ({ tenantId, userId, membershipId: "membership" });
const recordInvitationReply = (tenantId:string, userId:string, receipt:string, subject:string, choice:InvitationChoice, local:string) =>
  recordWithScope(tenantId,userId,receipt,subject,choice,local,accountScope(tenantId,userId));
const start = new Date("2099-01-14T18:00:00Z");
const meeting = { id: "meeting:vl", sourceType: "MEETING", startsAt: start, status: "scheduled",
  title: "VL-Sitzung", deepLink: "/vereinsleitung/meetings/vl", venue: "Internal meeting code" };
function action(version?: string, resourceKey = "meeting:vl", reminder = false) {
  return POST(new Request("https://example.test/api/dashboard/event-invitations", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ reminder, action: version ? "send" : "preview", version, resourceKey, email: "untrusted@example.test" }),
  }));
}
describe("SCE event invitations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.membership.mockResolvedValue({ id: "membership" });
    mocks.event.mockResolvedValue({ type: "MATCH", teamId: "team", teamSeasonId: "season", startAt: start });
    mocks.access.mockResolvedValue({ ok: true, context: { actor: {}, tenantId: "club", actorUserId: "manager" } });
    mocks.sender.mockResolvedValue({ firstName: "Lisa", lastName: "Keller", imageUrl: "https://demo.public.blob.vercel-storage.com/person-photos/club/p.png" });
    mocks.guard.mockResolvedValue({ ok: true });
    mocks.permissions.mockResolvedValue({ ok: true, session: { user: { id: "manager", activeTenantId: "club" } } });
    mocks.participants.mockResolvedValue({ meetingDate: start, participants: [{ id:"m",userId: "a" }, { id:"two",userId: "a" }] });
    mocks.users.mockResolvedValue([{ id: "a", email: "a@example.test" }]);
    mocks.preferences.mockResolvedValue(new Map([["a", { emailEnabled: true }]]));
    mocks.programme.mockResolvedValue({ items: [meeting] });
    mocks.mail.mockResolvedValue({ providerMessageId: "message" });
    mocks.sent.mockResolvedValue([]);
  });
  it("only carries known invitation actions through login to a fixed internal path", () => {
    const id = "invite_" + "a".repeat(64);
    expect(invitationDestination("YES",id)).toBe("/dashboard/mein-programm?antwort=YES&einladung="+id);
    expect(invitationDestination("//example.com",id)).toBeNull();
    expect(invitationDestination("NO",id+"&next=/other")).toBeNull();
  });
  async function invite() {
    const {version} = await (await action()).json();
    await action(version);
    const sent = mocks.record.mock.calls[0]![0].create;
    mocks.receipt.mockResolvedValue(sent);
    return sent.id;
  }
  it("sends a reschedule only to prior recipients and invalidates the old receipt",async()=>{
    const id=await invite();
    const moved=new Date(+start+3600000);
    mocks.sent.mockResolvedValue([{id,metadataJson:{subjectIds:["m"]}}]);
    mocks.participants.mockResolvedValue({meetingDate:moved,calendarRevision:1,participants:[{id:"m",userId:"a"}]});
    mocks.programme.mockResolvedValue({items:[{...meeting,startsAt:moved}]});
    const result=await notifyMeetingChange("club","vl","manager",{previous:start,previousRevision:0,sequence:1,cancelled:false});
    expect(result.sent).toBe(1);
    const mail=mocks.mail.mock.lastCall![0];
    expect(mail.subject).toContain("Aktualisiert");
    expect(mail.text).toContain("Bisheriger Beginn");
    expect(mail.idempotencyKey).not.toBe(id);
    expect(await invitationContext("club","a",id)).toBeNull();
    mocks.sent.mockResolvedValue([]);
    expect((await notifyMeetingChange("club","vl","manager",{previous:start,previousRevision:0,sequence:1,cancelled:false})).sent).toBe(0);
  });
  it("sends a cancellation with no stale reply or add links and checks visibility", async()=>{
    const id=await invite();
    mocks.sent.mockResolvedValue([{id,metadataJson:{subjectIds:["m"]}}]);
    mocks.participants.mockResolvedValue({meetingDate:start,calendarRevision:1,participants:[{id:"m",userId:"a"}]});
    const change={previous:start,previousRevision:0,sequence:1,cancelled:true};
    mocks.cancelled.mockResolvedValueOnce(null);
    expect((await notifyMeetingChange("club","vl","manager",change)).sent).toBe(0);
    mocks.cancelled.mockResolvedValue({meetingDate:start,status:"CANCELLED",title:meeting.title});
    expect((await notifyMeetingChange("club","vl","manager",change)).sent).toBe(1);
    const mail=mocks.mail.mock.lastCall![0];
    expect(mail.subject).toContain("Abgesagt");
    expect(mail.html+mail.text).not.toMatch(/antwort=|kalender=|Zum Kalender hinzufügen/);
    expect(mocks.record.mock.lastCall![0].create.action).toBe("MEETING_CANCELLATION_SENT");
  });
  it("reminds only originally invited, unanswered subjects and reuses the original reply receipt once", async () => {
    const id = await invite();
    const original = {id,metadataJson:{subjectIds:["m"]}};
    mocks.sent.mockImplementation(async ({where})=>where.action==="EVENT_INVITATION_SENT" ? [original] : []);
    const preview = await (await action(undefined,"meeting:vl",true)).json();
    expect(preview.count).toBe(1);
    expect(mocks.mail).toHaveBeenCalledTimes(1);
    mocks.open.mockResolvedValueOnce(null);
    expect(await (await action(preview.version,"meeting:vl",true)).json()).toMatchObject({sent:0,skipped:1});
    mocks.open.mockResolvedValue({id:"m"});
    expect(await (await action(preview.version,"meeting:vl",true)).json()).toMatchObject({sent:1});
    const mail = mocks.mail.mock.calls[1]![0];
    expect(mail.subject).toContain("Erinnerung");
    expect(mail.html).toContain("einladung="+id);
    expect(mail.idempotencyKey).toMatch(/^remind_/);
    expect(mocks.record.mock.lastCall![0].create.action).toBe("EVENT_INVITATION_REMINDER_SENT");
    mocks.sent.mockResolvedValueOnce([original]).mockResolvedValueOnce([{id:mail.idempotencyKey}]);
    expect(await (await action(undefined,"meeting:vl",true)).json()).toMatchObject({count:0,alreadySent:1});
  });
  it("rejects changed reminder audiences, missing receipts and unsupported resources",async()=>{
    expect((await action(undefined,"event:match",true)).status).toBe(400);
    expect(await (await action(undefined,"meeting:vl",true)).json()).toMatchObject({count:0});
    const id = await invite();
    mocks.sent.mockResolvedValueOnce([{id,metadataJson:{subjectIds:["m"]}}]);
    const preview = await (await action(undefined,"meeting:vl",true)).json();
    expect((await action(preview.version,"meeting:vl",true)).status).toBe(409);
    expect(mocks.mail).toHaveBeenCalledTimes(1);
  });
  it("opens without writing and rechecks account, subject, access and occurrence before saving", async () => {
    const receipt = await invite();
    const mail = mocks.mail.mock.calls[0]![0];
    for (const key of ["YES","MAYBE","NO","PROPOSE"]) {
      expect(mail.html).toContain("/login?antwort="+key+"&amp;einladung="+receipt);
      expect(mail.text).toContain("antwort="+key+"&einladung="+receipt);
    }
    expect((await invitationContext("club","a",receipt))?.view.people[0]?.name).toBe("Lisa Keller");
    expect(mocks.save).not.toHaveBeenCalled();
    for (const [club,user,person] of [["other","a","m"],["club","b","m"],["club","a","wrong"]] as const) {
      expect(await recordInvitationReply(club,user,receipt,person,"YES","")).toBe(false);
    }
    mocks.programme.mockResolvedValueOnce({items:[]});
    expect(await recordInvitationReply("club","a",receipt,"m","YES","")).toBe(false);
    mocks.participants.mockResolvedValueOnce({meetingDate:new Date(+start+3600000),participants:[{id:"m",userId:"a"}]});
    expect(await recordInvitationReply("club","a",receipt,"m","YES","")).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("does not write a meeting response after the exact membership is revoked", async () => {
    const receipt = await invite();
    mocks.membership.mockResolvedValueOnce({ id: "membership" }).mockResolvedValueOnce(null);
    expect(await recordInvitationReply("club","a",receipt,"m","YES","")).toBe(false);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("keeps attendance intact, records a tentative proposal and clears it on revision", async () => {
    const receipt = await invite();
    mocks.save.mockResolvedValue({count:1});
    expect(await recordInvitationReply("club","a",receipt,"m","PROPOSE","2099-01-14T20:00")).toBe(true);
    expect(mocks.save.mock.calls[0]![0].data).toEqual({
      invitationReply:"MAYBE",invitationStartsAt:start,invitationRepliedAt:expect.any(Date),proposedStartAt:new Date("2099-01-14T19:00:00Z"),
    });
    for (const choice of ["YES","NO","MAYBE"] as const) {
      expect(await recordInvitationReply("club","a",receipt,"m",choice,"")).toBe(true);
      expect(mocks.save.mock.lastCall![0].data).toMatchObject({invitationReply:choice,proposedStartAt:null});
    }
  });
  it("rejects malformed, past, unchanged, nonexistent and ambiguous Zurich times", () => {
    for (const local of ["x","2020-01-01T14:00","2099-01-14T19:00","2030-03-31T02:30","2030-10-27T02:30","2099-02-31T11:00"]) {
      expect(proposalTime(local,"Europe/Zurich",start)).toBeNull();
    }
  });
  it("routes a match reply to the canonical service for the original person only", async () => {
    mocks.recipients.mockResolvedValue(["child"]);
    mocks.programme.mockResolvedValue({items:[{...meeting,id:"event:game",sourceType:"EVENT"}]});
    const preview = await (await action(undefined,"event:game")).json();
    await action(preview.version,"event:game");
    const sent = mocks.record.mock.calls[0]![0].create;
    mocks.receipt.mockResolvedValue(sent);
    mocks.recipients.mockResolvedValue(["child","sibling"]);
    expect(await recordInvitationReply("club","a",sent.id,"sibling","YES","")).toBe(false);
    expect(await recordInvitationReply("club","a",sent.id,"child","NO","")).toBe(true);
    expect(mocks.respond).toHaveBeenCalledWith("club","a",expect.objectContaining({
      event:{eventKind:"MATCH",eventId:"game"},status:"NO",personId:"child",note:"Existing",responseSource:"PARENT",
    }), accountScope("club","a"));
  });
  it("rechecks the current club-event audience before saving a prior invitation", async () => {
    mocks.event.mockResolvedValue({ type: "OTHER", teamId: null, teamSeasonId: null, startAt: start });
    mocks.recipients.mockResolvedValue(["child"]);
    mocks.programme.mockResolvedValue({items:[{...meeting,id:"event:club-event",sourceType:"EVENT"}]});
    const preview = await (await action(undefined,"event:club-event")).json();
    await action(preview.version,"event:club-event");
    const sent = mocks.record.mock.calls[0]![0].create;
    mocks.receipt.mockResolvedValue(sent);
    mocks.recipients.mockResolvedValueOnce(["child"]).mockResolvedValueOnce([]);
    expect(await recordInvitationReply("club","a",sent.id,"child","NO","")).toBe(false);
    expect(mocks.clubReply).not.toHaveBeenCalled();
    expect(await recordInvitationReply("club","a",sent.id,"child","NO","")).toBe(true);
    expect(mocks.clubReply).toHaveBeenCalledTimes(1);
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
