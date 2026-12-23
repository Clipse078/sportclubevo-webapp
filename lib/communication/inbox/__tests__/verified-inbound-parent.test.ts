import { describe, expect, it } from "vitest";
import { matchVerifiedInboundParent, type InboundParentEvidence, type VerifiedOutboundParent } from "@/lib/communication/inbox/verified-inbound-parent";
const inbound:InboundParentEvidence={tenantId:"tenant-a",mailboxId:"mailbox-a",mailboxAddress:"club@example.com",sender:"partner@example.net",authenticatedSender:"partner@example.net",toAddresses:["club@example.com"],internetMessageId:"<reply@example.net>",inReplyTo:"<parent@example.com>",references:[]};
const parent:VerifiedOutboundParent={tenantId:"tenant-a",mailboxId:"mailbox-a",conversationId:"conversation-a",messageId:"outbound",internetMessageId:"<parent@example.com>",fromAddress:"club@example.com",toAddresses:["partner@example.net"],ccAddresses:[]};
const match={kind:"MATCH",conversationId:"conversation-a",messageId:"outbound"};
describe("verified recipient-specific inbound parent matching (not wired to ingestion)",()=>{
  it("matches an independently reconciled parent within the exact tenant and mailbox",()=>{
    expect(matchVerifiedInboundParent(inbound,[parent])).toEqual(match);
  });
  it.each([{...parent,tenantId:"tenant-b"},{...parent,mailboxId:"mailbox-b"},{...parent,internetMessageId:"<different@example.net>"}])("never matches another scope or identity", row=>{
    expect(matchVerifiedInboundParent(inbound,[row])).toEqual({kind:"UNMATCHED"});
  });
  it.each([{...inbound,authenticatedSender:null},{...inbound,authenticatedSender:"spoof@example.net"},{...inbound,toAddresses:["other@example.com"]},{...inbound,internetMessageId:inbound.inReplyTo},{...inbound,inReplyTo:"<a@b.ch> <c@d.ch>"},{...inbound,inReplyTo:"<synthetic@sportclubevo.local>"}])("rejects unverified or conflicting ingress evidence",row=>{
    expect(matchVerifiedInboundParent(row,[parent])).toEqual({kind:"UNVERIFIED"});
  });
  it.each([{...parent,toAddresses:["partner@example.net","other@example.net"]},{...parent,toAddresses:["spoof@example.net"]},{...parent,fromAddress:"other@example.com"},{...parent,ccAddresses:["copy@example.com"]}])("refuses non-recipient-specific parent envelope",row=>{
    expect(matchVerifiedInboundParent(inbound,[row])).toEqual({kind:"AMBIGUOUS"});
  });
  it("does not guess from references if an explicit parent is unknown",()=>{
    expect(matchVerifiedInboundParent({...inbound,inReplyTo:"<unknown@example.net>",references:[parent.internetMessageId]},[parent])).toEqual({kind:"UNMATCHED"});
  });
  it("only uses a uniquely scoped verified reference if no direct parent exists",()=>{
    expect(matchVerifiedInboundParent({...inbound,inReplyTo:null,references:[parent.internetMessageId]},[parent])).toEqual(match);
    expect(matchVerifiedInboundParent({...inbound,inReplyTo:null,references:[]},[parent])).toEqual({kind:"UNMATCHED"});
  });
  it("does not attach across contradictory referenced conversations or duplicate direct parents",()=>{
    const other={...parent,conversationId:"other",messageId:"other",internetMessageId:"<other@example.com>"};
    expect(matchVerifiedInboundParent({...inbound,references:[other.internetMessageId]},[parent,other])).toEqual({kind:"AMBIGUOUS"});
    expect(matchVerifiedInboundParent(inbound,[parent,{...parent,messageId:"duplicate"}])).toEqual({kind:"AMBIGUOUS"});
  });
  it("rejects oversized evidence instead of silently truncating it",()=>{
    expect(matchVerifiedInboundParent({...inbound,references:Array(21).fill(parent.internetMessageId)},[parent])).toEqual({kind:"AMBIGUOUS"});
  });
});
