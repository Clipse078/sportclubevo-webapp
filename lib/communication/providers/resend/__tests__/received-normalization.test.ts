import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecordReplyEvidenceError } from "../record-reply-evidence";

const mocks = vi.hoisted(() => ({
  receivingGet: vi.fn(),
  resendConstructorArgs: [] as string[],
}));

vi.mock("resend", () => ({
  Resend: class ResendMock {
    emails = {
      receiving: {
        get: mocks.receivingGet,
      },
    };

    constructor(apiKey: string) {
      mocks.resendConstructorArgs.push(apiKey);
    }
  },
}));

import {
  normalizeResendEmailReceivedEvent,
  ResendInboundEmailFetchError,
} from "@/lib/communication/providers/resend/received-normalization";

function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    type: "email.received",
    created_at: "2026-08-21T11:00:00.000Z",
    data: {
      email_id: "56761188-7520-42d8-8898-ff6fc54ce618",
      created_at: "2026-08-21T11:00:00.000Z",
      from: "customer@example.com",
      to: ["reply+token@gaupreniet.resend.app"],
      cc: [],
      bcc: [],
      subject: "Re: TEST3",
      message_id: "<m1@example.com>",
      attachments: [],
      ...overrides,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resendConstructorArgs.length = 0;
  process.env.RESEND_API_KEY = "re_testkey";
  delete process.env.RESEND_RECEIVING_API_KEY;
  delete process.env.VERCEL_TARGET_ENV;
  delete process.env.ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS;
});

describe("normalizeResendEmailReceivedEvent (COMM-02B)", () => {
  it("calls Resend Receiving API using webhook email_id", async () => {
    mocks.receivingGet.mockResolvedValue({
      data: {
        object: "email",
        id: "56761188-7520-42d8-8898-ff6fc54ce618",
        to: ["reply+token@gaupreniet.resend.app"],
        from: "customer@example.com",
        created_at: "2026-08-21T11:00:01.000Z",
        subject: "Re: TEST3",
        bcc: [],
        cc: [],
        reply_to: [],
        received_for: ["reply+token@gaupreniet.resend.app"],
        html: "<p>Thanks</p>",
        text: "Thanks",
        headers: {
          from: "Customer <customer@example.com>",
          "in-reply-to": "<m0@example.com>",
          references: "<m0@example.com> <m1@example.com>",
        },
        message_id: "<m1@example.com>",
        attachments: [],
      },
      error: null,
    });

    const normalized = await normalizeResendEmailReceivedEvent({
      event: makeEvent(),
      providerEventId: "evt_123",
    });

    expect(mocks.receivingGet).toHaveBeenCalledWith("56761188-7520-42d8-8898-ff6fc54ce618");
    expect(normalized).toMatchObject({
      provider: "resend",
      providerEventId: "evt_123",
      providerMessageId: "56761188-7520-42d8-8898-ff6fc54ce618",
      toAddresses: ["reply+token@gaupreniet.resend.app"],
      subject: "Re: TEST3",
      bodyText: "Thanks",
      bodyHtml: "<p>Thanks</p>",
      messageIdHeader: "<m1@example.com>",
    });
  });

  it("prefers RESEND_RECEIVING_API_KEY when set", async () => {
    process.env.RESEND_RECEIVING_API_KEY = "re_receiving_only";
    mocks.receivingGet.mockResolvedValue({ data: null, error: { message: "Not Found", statusCode: 404, name: "not_found" } });

    await expect(
      normalizeResendEmailReceivedEvent({ event: makeEvent(), providerEventId: null }),
    ).rejects.toBeInstanceOf(ResendInboundEmailFetchError);

    expect(mocks.resendConstructorArgs[0]).toBe("re_receiving_only");
  });

  it("throws ResendInboundEmailFetchError with provider metadata on receiving.get failures", async () => {
    mocks.receivingGet.mockResolvedValue({
      data: null,
      error: { message: "Not Found", statusCode: 404, name: "not_found" },
    });

    await expect(
      normalizeResendEmailReceivedEvent({ event: makeEvent(), providerEventId: null }),
    ).rejects.toMatchObject({
      name: "ResendInboundEmailFetchError",
      emailId: "56761188-7520-42d8-8898-ff6fc54ce618",
      statusCode: 404,
      providerErrorName: "not_found",
    });
  });

  it("returns null for unsupported event types without calling Resend", async () => {
    const normalized = await normalizeResendEmailReceivedEvent({
      event: { type: "email.sent", data: {} },
      providerEventId: null,
    });

    expect(normalized).toBeNull();
    expect(mocks.receivingGet).not.toHaveBeenCalled();
  });

  it("throws when API key is missing", async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_RECEIVING_API_KEY;

    await expect(
      normalizeResendEmailReceivedEvent({ event: makeEvent(), providerEventId: null }),
    ).rejects.toMatchObject({
      name: "ResendInboundEmailFetchError",
      emailId: "56761188-7520-42d8-8898-ff6fc54ce618",
    });
    expect(mocks.receivingGet).not.toHaveBeenCalled();
  });

  it("does not fetch inbound email in Acceptance from copied credentials alone", async () => {
    process.env.VERCEL_TARGET_ENV = "acceptance";

    await expect(
      normalizeResendEmailReceivedEvent({
        event: makeEvent(),
        providerEventId: null,
      }),
    ).rejects.toBeInstanceOf(ResendInboundEmailFetchError);
    expect(mocks.receivingGet).not.toHaveBeenCalled();
  });
});


describe("managed record reply normalization", () => {
  const address = "reply+sce2-" + "a".repeat(48) + "@reply.example.com";
  beforeEach(() => vi.stubEnv("EMAIL_INBOUND_DOMAIN", "reply.example.com"));
  afterEach(() => vi.unstubAllEnvs());
  const received = {
    id: "56761188-7520-42d8-8898-ff6fc54ce618",
    from: "customer@example.com", to: [address], headers: {from: "Customer <customer@example.com>"},
    authentication: {spf: "pass", dkim: "pass", dmarc: "pass"}, text: "Thanks",
  };
  it.each([
    { attachments: "unexpected" }, { attachments: [null] }, { attachments: [{id:""}] },
    { attachments: [{id:"56761188-7520-42d8-8898-ff6fc54ce618"},{id:"56761188-7520-42D8-8898-FF6FC54CE618"}] }
  ])("retains evidence of malformed managed manifests instead of dropping entries %#",async change=>{
    mocks.receivingGet.mockResolvedValue({data:{...received,...change},error:null});
    await expect(normalizeResendEmailReceivedEvent({event:makeEvent({to:[address]}),providerEventId:"evt_record"}))
      .rejects.toBeInstanceOf(RecordReplyEvidenceError);
  });
  it("keeps all ten distinct document IDs at the managed limit", async()=>{
    const attachments = Array.from({length:10},(_,i)=>({id:"56761188-7520-42d8-8898-ff6fc54ce61"+i}));
    mocks.receivingGet.mockResolvedValue({data:{...received,attachments},error:null});
    const result=await normalizeResendEmailReceivedEvent({event:makeEvent({to:[address],attachments}),providerEventId:"evt_record"});
    expect(result?.attachments?.map(a=>a.id)).toEqual(attachments.map(a=>a.id));
  });
  it("leaves existing legacy attachment normalization unchanged",async()=>{
    const to=["reply+token@gaupreniet.resend.app"];
    mocks.receivingGet.mockResolvedValue({data:{...received,to,attachments:[{id:""},{id:"legacy-id"}]},error:null});
    const result=await normalizeResendEmailReceivedEvent({event:makeEvent({to}),providerEventId:"evt_legacy"});
    expect(result?.recordReplyEvidence).toBeUndefined();
    expect(result?.attachments?.map(a=>a.id)).toEqual(["legacy-id"]);
  });
  it("adds provenance only from matching provider event and receiving-server evidence", async () => {
    mocks.receivingGet.mockResolvedValue({ data: received, error: null });
    const result = await normalizeResendEmailReceivedEvent({ event: makeEvent({to:[address]}), providerEventId: "evt_record" });
    expect(result).toMatchObject({ recordReplyEvidence: "RESEND_DMARC_BOUND", fromAddress:"customer@example.com", toAddresses:[address] });
  });
  it("cannot use a forged Authentication-Results header to set provenance", async () => {
    mocks.receivingGet.mockResolvedValue({data:{...received, authentication:null,
      headers:{...received.headers,"authentication-results":"dmarc=pass"}},error:null});
    await expect(normalizeResendEmailReceivedEvent({event:makeEvent({to:[address]}),providerEventId:"evt_record"})).rejects.toThrow("Record reply evidence could not be verified");
  });
  it.each([
    {message_id:"<unrelated@example.com>"},
    {headers:{"Message-ID":"<unrelated@example.com>"}},
    {headers:{"message-id":"<m1@example.com>","Message-ID":"<m1@example.com>"}},
    {message_id:"<m1@example.com>\r\nCc: third@example.com"},
  ])("keeps the receipt but disables ambiguous threading %#",async change=>{
    mocks.receivingGet.mockResolvedValue({data:{...received,...change},error:null});
    const result=await normalizeResendEmailReceivedEvent({event:makeEvent({to:[address]}),providerEventId:"evt_record"});
    expect(result).toMatchObject({recordReplyEvidence:"RESEND_DMARC_BOUND",bodyText:"Thanks",messageIdHeader:null});
  });
  it("canonicalizes matching bare, bracketed and case-varied header names",async()=>{
    mocks.receivingGet.mockResolvedValue({data:{...received,message_id:"m1@example.com",
      headers:{"Message-ID":"<m1@example.com>",From:received.from}},error:null});
    const result=await normalizeResendEmailReceivedEvent({event:makeEvent({to:[address]}),providerEventId:"evt_record"});
    expect(result?.messageIdHeader).toBe("<m1@example.com>");
  });
  it.each([
    {headers:{From:"wrong@example.com"}}, {headers:{...received.headers,FROM:"wrong@example.com"}},
    {headers:{from:["customer@example.com"]}}, {headers:{from:""}},
    {to:[address,null]}, {to:[address,"other@example.com"]}, {cc:[null]}, {bcc:"other@example.com"},
  ])("rejects ambiguous retrieved evidence before it can be normalized away %#",async change=>{
    mocks.receivingGet.mockResolvedValue({data:{...received,...change},error:null});
    await expect(normalizeResendEmailReceivedEvent({event:makeEvent({to:[address]}),providerEventId:"evt_record"}))
      .rejects.toThrow("Record reply evidence could not be verified");
  });
  it("does not fall back when the fetched capability differs from signed event", async () => {
    mocks.receivingGet.mockResolvedValue({data:{...received,to:["reply+old@example.com"]},error:null});
    await expect(normalizeResendEmailReceivedEvent({event:makeEvent({to:[address]}),providerEventId:"evt_record"})).rejects.toThrow("Record reply evidence could not be verified");
  });
});
