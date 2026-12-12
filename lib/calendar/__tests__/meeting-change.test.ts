import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PUT } from "@/app/api/meetings/[id]/route";
import { meetingCalendarAttachment } from "@/lib/calendar/meeting-attachment";

const m = vi.hoisted(()=>({read:vi.fn(),write:vi.fn(),notify:vi.fn(),guard:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{meeting:{findFirst:m.read, update:m.write}}}));
vi.mock("@/lib/meetings/queries",()=>({getMeetingById:vi.fn()}));
vi.mock("@/lib/calendar/event-invitations",()=>({notifyMeetingChange:m.notify}));
vi.mock("@/lib/permissions/require-strategic-api-context",()=>({requireStrategicApiContext:async()=>({ok:true,context:{tenantId:"t",actor:{userId:"u"}}})}));
vi.mock("@/lib/visibility/visibility-guards",()=>({requireMeetingAccess:m.guard}));
vi.mock("@/lib/audit/audit-log",()=>({logAuditEvent:vi.fn()}));
vi.mock("server-only",()=>({}));

const start = new Date("2099-03-11T17:00:00.000Z");
const next = new Date(+start+3600000);
const proposal = {participantId:"p",previous:start.toISOString(),start:next.toISOString()};
function update(body:unknown) {
  return PUT(new NextRequest("https://example.test/api/meetings/m",{method:"PUT",body:JSON.stringify(body)}),{params:Promise.resolve({id:"m"})});
}

describe("meeting changes",()=>{
  beforeEach(()=>{
    vi.clearAllMocks();
    m.guard.mockResolvedValue({ok:true,entity:{id:"m",visibilityScope:"RESTRICTED"}});
    m.read.mockResolvedValue({meetingDate:start,status:"PLANNED",calendarRevision:5,title:"Meeting",updatedAt:start});
    m.write.mockResolvedValue({id:"m",calendarRevision:6,meetingDate:next});
    m.notify.mockResolvedValue({sent:1,failed:0});
  });
  it("accepts only the reviewed proposal and preserves access rules",async()=>{
    expect((await update({acceptProposal:proposal})).status).toBe(200);
    const {where,data}=m.write.mock.calls[0]![0];
    expect(where.participants.some).toMatchObject({id:"p",invitationStartsAt:start,proposedStartAt:next,invitationReply:"MAYBE"});
    expect(data.meetingDate).toEqual(next);
    expect(data.visibleUserRefs).toBeUndefined();
    expect(data.participants.updateMany.data.invitationReply).toBeNull();
    expect(m.notify).toHaveBeenCalledWith("t","m","u",{previous:start,previousRevision:5,sequence:6,cancelled:false});
  });
  it("does not mail on stale proposals, concurrent edits or unrelated changes",async()=>{
    expect((await update({acceptProposal:{...proposal,previous:"stale"}})).status).toBe(409);
    m.write.mockRejectedValueOnce({code:"P2025"});
    expect((await update({acceptProposal:proposal})).status).toBe(409);
    expect((await update({description:"notes"})).status).toBe(200);
    expect(m.notify).not.toHaveBeenCalled();
  });
  it("blocks unauthorized edits",async()=>{
    m.guard.mockResolvedValueOnce({ok:false,response:new Response(null,{status:403})});
    expect((await update({acceptProposal:proposal})).status).toBe(403);
    expect(m.write).not.toHaveBeenCalled();
  });
  it("distinguishes cancellation from a location update",async()=>{
    await update({status:"CANCELLED"});
    await update({location:"Halle B"});
    expect(m.notify.mock.calls.map(call=>call[3].cancelled)).toEqual([true,false]);
  });
  it("uses a stable private calendar identity, one attendee and increasing sequence",()=>{
    vi.stubEnv("EMAIL_FROM","SportClubEvo <mail@example.test>");
    try {
      const file = (cancelled:boolean) => meetingCalendarAttachment({
        tenantId:"t",resourceKey:"meeting:m",start:cancelled?next:start,recipient:"a@example.test",
        sequence:cancelled?6:5,cancelled,url:"https://example.test/meeting",timeZone:"Europe/Zurich",
      })!.content.toString().replace(/\r\n /g,"");
      const first=file(false), last=file(true);
      expect(first).toContain("METHOD:REQUEST");
      expect(first).toContain("ATTENDEE;RSVP=FALSE:mailto:a@example.test");
      expect(last).toContain("METHOD:CANCEL");
      expect(last).toContain("STATUS:CANCELLED");
      expect(last).toContain("SEQUENCE:6");
      expect(first.match(/UID:.+/)?.[0]).toEqual(last.match(/UID:.+/)?.[0]);
    } finally { vi.unstubAllEnvs(); }
  });
});
