import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordPageRevision, listAuthorizedRecordMessageHistory, RECORD_MESSAGE_PAGE_SIZE } from "@/lib/communication/record-message-history";

const db = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { communicationMessage: db } }));
const scope = { tenantId: "club-a", targetType: "SPONSOR_ORGANISATION" as const, targetId: "sponsor-a" };
const createdAt = new Date("2026-12-23T18:00:00Z");
const row = (id: string) => ({
  id, direction: "INBOUND", status: "RECEIVED", subject: "Antwort", bodyText: "Danke",
  bodyHtml: "<script>unsafe</script>", fromAddress: "contact@example.test",
  toAddresses: ["reply+sce2-secret@example.test"], replyToAddress: "secret", providerEventId: "secret",
  createdAt, sentAt: null, receivedAt: createdAt, attachmentLinks: [],
});

describe("authorized native record message timeline", () => {
  beforeEach(() => vi.resetAllMocks());

  it("selects only exact record and tenant email messages, not drafts or routing secrets", async () => {
    db.findMany.mockResolvedValue([row("m1")]);
    const result = await listAuthorizedRecordMessageHistory(scope);
    const query = db.findMany.mock.calls[0]![0];
    expect(query.where).toEqual({
      tenantId: "club-a", thread: { tenantId: "club-a", targetType: "SPONSOR_ORGANISATION", targetId: "sponsor-a" },
      channel: "EMAIL", status: { not: "DRAFT" },
    });
    expect(query.select.replyToAddress).toBeUndefined();
    expect(query.select.bodyHtml).toBeUndefined();
    expect(query.select.attachmentLinks.where).toEqual({ tenantId: "club-a", attachment: { is: { tenantId: "club-a" } } });
    expect(query.select.attachmentLinks.select.attachment.select.storageKey).toBeUndefined();
    expect(result.messages[0]).toMatchObject({ bodyText: "Danke", bodyHtmlSanitized: null, toAddresses: null, createdAt: createdAt.toISOString() });
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(JSON.stringify(result)).not.toContain("script");
  });

  it("builds the newest-first status revision before reversing rows and never includes bodies or raw file identifiers",async()=>{
    const rows = [{...row("new"),attachments:[{id:"provider-secret",filename:"secret.pdf"}]},row("old")];
    db.findMany.mockResolvedValue(rows);
    const value = (await listAuthorizedRecordMessageHistory(scope)).revision;
    expect(value).toBe(recordPageRevision(rows,true));
    expect(value).toMatch(/^f-[0-9a-f]{64}$/);
    db.findMany.mockResolvedValue([{...rows[0],bodyText:"different",attachments:[{id:"other",filename:"renamed.pdf"}]},rows[1]]);
    expect((await listAuthorizedRecordMessageHistory(scope)).revision).toBe(value);
    db.findMany.mockResolvedValue([row("new"),row("old")]);
    expect((await listAuthorizedRecordMessageHistory(scope)).revision).toBe(recordPageRevision(rows,false));
    expect((await listAuthorizedRecordMessageHistory({...scope,targetType:"REGISTRATION"})).revision).toBeUndefined();
    db.findFirst.mockResolvedValue({id:"before",createdAt});
    expect((await listAuthorizedRecordMessageHistory(scope,"before")).revision).toBeUndefined();
  });

  it("preserves outbound recipient and status, with document availability projected safely", async () => {
    db.findMany.mockResolvedValue([{ ...row("m1"), direction: "OUTBOUND", status: "QUEUED",
      toAddresses: ["company@example.test"], attachmentLinks: [{ attachment: {
        id: "file-a", sanitizedFilename: "contract.pdf", contentType: "application/pdf", sizeBytes: 2048,
        lifecycleStatus: "READY", scanStatus: "QUARANTINED", storageKey: "secret-storage",
      } }] }]);
    const result = await listAuthorizedRecordMessageHistory(scope);
    expect(result.messages[0]).toMatchObject({ direction: "OUTBOUND", status: "QUEUED", toAddresses: ["company@example.test"],
      attachments: [{ id: "file-a", filename: "contract.pdf", downloadAvailable: false, previewAvailable: false }] });
    expect(JSON.stringify(result)).not.toContain("secret-storage");
  });

  it.each(["INBOUND","OUTBOUND"])("requires CLEAN for %s sponsor documents even if READY",async direction=>{
    const attachment = {id:"file",sanitizedFilename:"contract.pdf",contentType:"application/pdf",sizeBytes:20,
      lifecycleStatus:"READY",scanStatus:"PENDING"};
    db.findMany.mockResolvedValue([{...row("m1"),direction,attachmentLinks:[{attachment}]}]);
    expect((await listAuthorizedRecordMessageHistory(scope)).messages[0]?.attachments).toMatchObject([
      {downloadAvailable:false,previewAvailable:false,unavailableReason:"Sicherheitsprüfung ausstehend"},
    ]);
    expect((await listAuthorizedRecordMessageHistory({...scope,targetType:"REGISTRATION"})).messages[0]?.attachments)
      .toMatchObject([{downloadAvailable:true}]);
  });

  it("represents unimported inbound files without exposing provider identifiers or pretending to offer a download", async () => {
    db.findMany.mockResolvedValue([{ ...row("m1"), attachments: [
      {id:"provider-secret",filename:"../../vertrag.pdf",contentType:"application/pdf",contentId:"private-content-id",size:2048},
      {id:"provider-secret",filename:"duplicate.pdf",size:2048},
      {id:"another-secret",filename:"beleg\u202E.pdf",contentType:"text/html",size:null},
      {filename:"missing-id.pdf"}, null,
    ] }]);
    const result = await listAuthorizedRecordMessageHistory(scope);
    expect(result.messages[0]!.attachments).toHaveLength(2);
    expect(result.messages[0]!.attachments).toEqual([
      {id:"metadata:m1:0",filename:"vertrag.pdf",contentType:"application/octet-stream",sizeBytes:2048,downloadAvailable:false,previewAvailable:false,unavailableReason:"Datei noch nicht importiert"},
      {id:"metadata:m1:1",filename:"beleg.pdf",contentType:"application/octet-stream",sizeBytes:null,downloadAvailable:false,previewAvailable:false,unavailableReason:"Datei noch nicht importiert"},
    ]);
    expect(JSON.stringify(result)).not.toContain("provider-secret");
    expect(JSON.stringify(result)).not.toContain("private-content-id");
    expect(JSON.stringify(result)).not.toContain("text/html");
  });

  it("bounds imported metadata projection and never derives downloads from untrusted legacy rows", async () => {
    db.findMany.mockResolvedValue([{...row("m1"), attachments:Array.from({length:100},(_,i)=>({id:"provider-"+i,filename:"x".repeat(600)+".pdf",size:i})) }]);
    const result = await listAuthorizedRecordMessageHistory(scope);
    expect(result.messages[0]!.attachments).toHaveLength(11);
    expect(result.messages[0]!.attachments!.every(item=>!item.downloadAvailable && !item.previewAvailable && item.filename.length<=200)).toBe(true);
    expect(result.messages[0]!.attachments!.at(-1)).toMatchObject({filename:"Weitere Anhangsangaben",sizeBytes:null});
    expect(JSON.stringify(result)).not.toContain("provider-");
  });

  it("bounds sponsor links to ten plus one and withholds a corrupt set instead of presenting partial files",async()=>{
    const links=Array.from({length:11},(_,i)=>({attachment:{id:"private-file-"+i,sanitizedFilename:"private-name-"+i+".pdf",
      contentType:"application/pdf",sizeBytes:100,lifecycleStatus:"READY",scanStatus:"CLEAN"}}));
    db.findMany.mockResolvedValue([{...row("m1"),attachmentLinks:links,attachments:[{id:"raw",filename:"private-meta"}]}]);
    const result=await listAuthorizedRecordMessageHistory(scope);
    expect(db.findMany.mock.calls[0]![0].select.attachmentLinks.take).toBe(11);
    expect(result.messages[0]?.attachments).toEqual([expect.objectContaining({
      downloadAvailable:false,previewAvailable:false,unavailableReason:"Zu viele Anhänge",
    })]);
    expect(JSON.stringify(result)).not.toContain("private-");
    expect(result.revision).toMatch(/^f-/);
    db.findMany.mockResolvedValue([{...row("m1"),attachmentLinks:links.slice(0,10)}]);
    const allowed=await listAuthorizedRecordMessageHistory(scope);
    expect(allowed.messages[0]?.attachments).toHaveLength(10);
    expect(allowed.revision).not.toBe(result.revision);
    await listAuthorizedRecordMessageHistory({...scope,targetType:"REGISTRATION"});
    expect(db.findMany.mock.calls[2]![0].select.attachmentLinks.take).toBeUndefined();
  });

  it("keeps canonical files authoritative and excludes outbound metadata-only rows", async () => {
    const legacy = [{id:"provider-file",filename:"legacy.pdf",size:100}];
    db.findMany.mockResolvedValue([
      {...row("m1"),attachments:legacy,attachmentLinks:[{attachment:{id:"local-file",sanitizedFilename:"local.pdf",contentType:"application/pdf",sizeBytes:100,lifecycleStatus:"READY",scanStatus:"CLEAN"}}]},
      {...row("m2"),direction:"OUTBOUND",attachments:legacy},
    ]);
    const {messages}=await listAuthorizedRecordMessageHistory(scope);
    expect(messages.find(m=>m.id==="m1")!.attachments).toMatchObject([{id:"local-file",downloadAvailable:true}]);
    expect(messages.find(m=>m.id==="m2")!.attachments).toEqual([]);
  });

  it("uses a bounded newest-first database read and displays the page chronologically", async () => {
    db.findMany.mockResolvedValue(Array.from({length: RECORD_MESSAGE_PAGE_SIZE + 1}, (_, i) => row("m" + i)));
    const result = await listAuthorizedRecordMessageHistory(scope);
    expect(db.findMany.mock.calls[0]![0]).toMatchObject({ take: 21, orderBy: [{createdAt: "desc"}, {id: "desc"}] });
    expect(result.messages).toHaveLength(20);
    expect(result.beforeMessageId).toBe("m19");
    expect(result.messages[0]!.id).toBe("m19");
    expect(result.messages.at(-1)!.id).toBe("m0");
  });

  it("rejects an unrelated or unauthorized pagination anchor without querying a broader history", async () => {
    db.findFirst.mockResolvedValue(null);
    const result = await listAuthorizedRecordMessageHistory(scope, "foreign-anchor");
    expect(result).toEqual({ messages: [], beforeMessageId: null, invalidCursor: true });
    expect(db.findFirst.mock.calls[0]![0].where).toMatchObject({ id: "foreign-anchor", tenantId: "club-a", thread: { targetId: "sponsor-a" } });
    expect(db.findMany).not.toHaveBeenCalled();
  });

  it("uses a stable timestamp and id tie-breaker under concurrent new messages", async () => {
    db.findFirst.mockResolvedValue({ id: "m3", createdAt });
    db.findMany.mockResolvedValue([]);
    await listAuthorizedRecordMessageHistory(scope, "m3");
    expect(db.findMany.mock.calls[0]![0].where.OR).toEqual([{createdAt: {lt: createdAt}}, {createdAt, id: {lt: "m3"}}]);
  });
});

it("redacts managed reply routes in quoted text, headers and filenames while retaining normal content",async()=>{
  const token="c".repeat(48);
  const route="reply+sce2-"+token+"@reply.example.com";
  db.findMany.mockResolvedValue([
    {...row("m3"),direction:"OUTBOUND",toAddresses:[route,{address:route},"normal@example.test"],
      subject:encodeURIComponent(encodeURIComponent(route)),bodyText:"sce2-"+token},
    {...row("m1"),bodyText:"Danke!\nReply-To: <"+route+">",subject:"Re: "+encodeURIComponent(route),
      fromAddress:route,attachments:[{id:"provider",filename:route+".txt",size:1}]},
    {...row("m2"),bodyText:"reply+sce2-"+token,attachmentLinks:[{attachment:{id:"file",sanitizedFilename:route+".txt",
      contentType:"text/plain",sizeBytes:20,lifecycleStatus:"READY",scanStatus:"CLEAN"}}]},
  ]);
  const result=await listAuthorizedRecordMessageHistory(scope);
  expect(JSON.stringify(result)).not.toContain(token);
  expect(result.messages.slice(0,2).map(m=>m.attachments?.[0]?.filename)).toEqual(["Anhang.txt","Anhang.txt"]);
  expect(result.messages[2]?.toAddresses).toEqual(["[Antwortadresse]","[Antwortadresse]","normal@example.test"]);
  expect(result.messages[1]!.bodyText).toBe("Danke!\nReply-To: <[Antwortadresse]>");
});

it.each(["reply+", "reply%2B", "reply%252B"])(
  "redacts copied older routing addresses with prefix %s without hiding ordinary aliases", async prefix => {
    const id = "a".repeat(48);
    const legacy = prefix + id + "@reply.example.test";
    const normal = "reply+verein@example.test\n" + id;
    db.findMany.mockResolvedValue([{ ...row("legacy"), bodyText: legacy + "\n" + normal }]);
    const result = await listAuthorizedRecordMessageHistory(scope);
    expect(result.messages[0]?.bodyText).toBe("[Antwortadresse]\n" + normal);
  },
);

it.each(["\u200b", "\u00ad", "\r\n\t", "=\r\n", "%0D%0A%20", "\n> "])(
  "keeps a wrapped reply address out of the timeline (%j)", async (fold) => {
    const half = "a1".repeat(12);
    const route = "reply+sc" + fold + "e2-" + half + fold + half + "@reply.example.test";
    const greeting = "Danke 👩‍💻\n> ";
    db.findMany.mockResolvedValue([{ ...row("folded"), subject: "Re: " + route,
      attachments: [{ id: "provider", filename: route + ".txt", size: 1 }],
      bodyText: greeting + route + "\n> " + route + "\nclub@example.test" }]);
    const result = await listAuthorizedRecordMessageHistory(scope);
    expect(result.messages[0]?.subject).toBe("Re: [Antwortadresse]");
    expect(result.messages[0]?.attachments?.[0]?.filename).toBe("Anhang.txt");
    expect(result.messages[0]?.bodyText).toBe(greeting + "[Antwortadresse]\n> [Antwortadresse]\nclub@example.test");
    expect(JSON.stringify(result)).not.toContain(half);
  },
);
