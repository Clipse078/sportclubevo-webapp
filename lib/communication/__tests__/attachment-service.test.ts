import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const mocks = vi.hoisted(() => ({
  tenantMembershipFindFirst: vi.fn(),
  attachmentCreate: vi.fn(),
  attachmentFindFirst: vi.fn(),
  attachmentFindMany: vi.fn(),
  messageFindFirst: vi.fn(),
  centerMessageFindFirst: vi.fn(),
  platformCommunicationFindFirst: vi.fn(),
  messageFindMany: vi.fn(),
  linkFindMany: vi.fn(),
  linkCreate: vi.fn(),
  linkCreateMany: vi.fn(),
  versionFindFirst: vi.fn(),
  logAction: vi.fn(),
}));

const tx = {
  communicationMessage: {
    findFirst: mocks.messageFindFirst,
    findMany: mocks.messageFindMany,
  },
  communicationAttachment: {
    findFirst: mocks.attachmentFindFirst,
  },
  communicationMessageAttachment: {
    findMany: mocks.linkFindMany,
    create: mocks.linkCreate,
    createMany: mocks.linkCreateMany,
  },
};

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenantMembership: { findFirst: mocks.tenantMembershipFindFirst },
    communicationAttachment: {
      create: mocks.attachmentCreate,
      findFirst: mocks.attachmentFindFirst,
      findMany: mocks.attachmentFindMany,
    },
    communicationMessage: { findFirst: mocks.messageFindFirst },
    communicationCenterMessage: { findFirst: mocks.centerMessageFindFirst },
    platformCommunication: { findFirst: mocks.platformCommunicationFindFirst },
    communicationMessageAttachment: { findMany: mocks.linkFindMany },
    workspaceDocumentVersion: { findFirst: mocks.versionFindFirst },
    $transaction: vi.fn((callback) => callback(tx)),
  },
}));
vi.mock("@/lib/audit/log-action", () => ({
  logAction: mocks.logAction,
}));

import {
  attachToMessage,
  cloneMessageAttachmentsForRetry,
  createUploadedAttachment,
  loadMessageAttachmentsForDelivery,
  loadCommunicationCenterMessageAttachmentsForDelivery,
  loadPlatformCommunicationAttachmentsForDelivery,
  snapshotWorkspaceDocumentVersion,
  validateOutboundAttachmentSelection,
} from "@/lib/communication/attachment-service";

const pdf = new TextEncoder().encode("%PDF-1.7\nattachment");

function storage() {
  return {
    upload: vi.fn().mockImplementation(async ({ storageKey, buffer }) => ({
      storageKey,
      checksumSha256:
        "0d830bd8610558881ae41896c63f79a818024acf7ac04889db66e88a255fb836",
      sizeBytes: buffer.byteLength,
    })),
    download: vi.fn(),
    delete: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tenantMembershipFindFirst.mockResolvedValue({ id: "membership-a" });
  mocks.logAction.mockResolvedValue(undefined);
});

afterEach(() => vi.useRealTimers());

describe("communication attachment domain service", () => {
  it("persists tenant metadata, checksum, sanitized filename and PENDING scan state", async () => {
    const provider = storage();
    mocks.attachmentCreate.mockImplementation(async ({ data }) => data);

    const result = await createUploadedAttachment({
      tenantId: "tenant-a",
      actorUserId: "user-a",
      filename: "../Contract: Final.pdf",
      declaredContentType: "application/pdf",
      buffer: pdf,
      storage: provider,
    });

    expect(result).toMatchObject({
      tenantId: "tenant-a",
      originalFilename: "../Contract: Final.pdf",
      sanitizedFilename: "Contract- Final.pdf",
      sourceType: "UPLOAD",
      lifecycleStatus: "READY",
      scanStatus: "PENDING",
    });
    expect(result.storageKey).toMatch(
      /^communication\/tenant-a\/[a-f0-9-]+\/Contract- Final\.pdf$/,
    );
    expect(result.checksumSha256).toHaveLength(64);
    expect(result).not.toHaveProperty("storageUrl");
  });

  it.each(["reply+", "reply%252B", ""])("keeps private routes out of upload storage keys (%s)", async prefix => {
    const provider = storage();
    await expect(createUploadedAttachment({
      tenantId: "tenant-a", actorUserId: "user-a", filename: prefix+"sce2-"+"d".repeat(48)+".pdf",
      declaredContentType: "application/pdf", buffer: pdf, storage: provider,
    })).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(provider.upload).not.toHaveBeenCalled();
    expect(mocks.attachmentCreate).not.toHaveBeenCalled();
    expect(mocks.logAction).not.toHaveBeenCalled();
  });

  it("best-effort deletes the private object when metadata persistence fails", async () => {
    const provider = storage();
    mocks.attachmentCreate.mockRejectedValue(new Error("database unavailable"));
    await expect(
      createUploadedAttachment({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        filename: "file.pdf",
        declaredContentType: "application/pdf",
        buffer: pdf,
        storage: provider,
      }),
    ).rejects.toMatchObject({ code: "PERSISTENCE_FAILED" });
    expect(provider.delete).toHaveBeenCalledWith(
      expect.stringMatching(/^communication\/tenant-a\//),
    );
  });

  it("copies immutable Workspace version bytes with source provenance", async () => {
    const provider = storage();
    provider.download.mockResolvedValue({
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(pdf);
          controller.close();
        },
      }),
      contentType: "application/pdf",
      sizeBytes: pdf.byteLength,
    });
    mocks.versionFindFirst.mockResolvedValue({
      id: "version-a",
      tenantId: "tenant-a",
      documentId: "document-a",
      filename: "contract.pdf",
      mimeType: "application/pdf",
      storageKey: "workspace/tenant-a/document-a/v1/contract.pdf",
    });
    mocks.attachmentCreate.mockImplementation(async ({ data }) => data);

    const result = await snapshotWorkspaceDocumentVersion({
      tenantId: "tenant-a",
      actorUserId: "user-a",
      workspaceDocumentVersionId: "version-a",
      storage: provider,
    });
    expect(result).toMatchObject({
      sourceType: "WORKSPACE_DOCUMENT_VERSION",
      sourceDocumentId: "document-a",
      sourceDocumentVersionId: "version-a",
    });
    expect(provider.download).toHaveBeenCalledWith({
      storageKey: "workspace/tenant-a/document-a/v1/contract.pdf",
      filename: "contract.pdf",
      contentType: "application/pdf",
    });
    expect(provider.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        storageKey: expect.stringMatching(/^communication\/tenant-a\//),
        buffer: pdf,
      }),
    );
  });

  it.each([{recordUploadV1:"a".repeat(64)},{inboundMessageId:"record-inbound-"+"b".repeat(64)}])(
    "rejects record-scoped files before generic selection, linking and retry",async ingestionMetadata=>{
      const actor={tenantId:"tenant-a",actorUserId:"user-a"};
      const file={id:"document",ingestionMetadata,createdByUserId:"user-a",sizeBytes:10,lifecycleStatus:"READY",scanStatus:"CLEAN"};
      mocks.attachmentFindMany.mockResolvedValueOnce([file]);
      await expect(validateOutboundAttachmentSelection({...actor,attachmentIds:[file.id]})).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      mocks.attachmentFindMany.mockResolvedValueOnce([{...file,ingestionMetadata:null}]).mockResolvedValueOnce([file]);
      await expect(validateOutboundAttachmentSelection({...actor,attachmentIds:[file.id]})).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      mocks.messageFindFirst.mockResolvedValue({id:"message-a",threadId:"thread-a"});
      mocks.attachmentFindFirst.mockResolvedValue(file);
      mocks.linkFindMany.mockResolvedValue([]);
      await expect(attachToMessage({...actor,messageId:"message-a",attachmentId:file.id,sortOrder:0})).rejects.toMatchObject({code:"ATTACHMENT_NOT_FOUND"});
      expect(mocks.linkCreate).not.toHaveBeenCalled();
      mocks.messageFindMany.mockResolvedValue([{id:"source"},{id:"retry"}]);
      mocks.linkFindMany.mockResolvedValueOnce([{attachmentId:file.id,sortOrder:0,attachment:file}]).mockResolvedValueOnce([]);
      await expect(cloneMessageAttachmentsForRetry({...actor,sourceMessageId:"source",retryMessageId:"retry"})).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      expect(mocks.linkCreateMany).not.toHaveBeenCalled();
    });

  it("blocks cross-tenant linking and duplicate ordering conflicts", async () => {
    mocks.messageFindFirst.mockResolvedValue({
      id: "message-a",
      threadId: "thread-a",
    });
    mocks.attachmentFindFirst.mockResolvedValue(null);
    mocks.linkFindMany.mockResolvedValue([]);
    await expect(
      attachToMessage({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        messageId: "message-a",
        attachmentId: "foreign-attachment",
        sortOrder: 0,
      }),
    ).rejects.toMatchObject({ code: "ATTACHMENT_NOT_FOUND" });

    mocks.attachmentFindFirst.mockResolvedValue({
      id: "attachment-a",
      sizeBytes: 1,
    });
    mocks.linkFindMany.mockResolvedValue([
      {
        id: "link-existing",
        attachmentId: "attachment-other",
        sortOrder: 0,
        attachment: { sizeBytes: 1 },
      },
    ]);
    await expect(
      attachToMessage({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        messageId: "message-a",
        attachmentId: "attachment-a",
        sortOrder: 0,
      }),
    ).rejects.toMatchObject({ code: "ORDER_CONFLICT" });
  });

  it("links in order idempotently without creating a duplicate", async () => {
    mocks.messageFindFirst.mockResolvedValue({
      id: "message-a",
      threadId: "thread-a",
    });
    mocks.attachmentFindFirst.mockResolvedValue({
      id: "attachment-a",
      sizeBytes: 1,
    });
    const existing = {
      id: "link-a",
      attachmentId: "attachment-a",
      sortOrder: 2,
      attachment: { sizeBytes: 1 },
    };
    mocks.linkFindMany.mockResolvedValue([existing]);
    await expect(
      attachToMessage({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        messageId: "message-a",
        attachmentId: "attachment-a",
        sortOrder: 2,
      }),
    ).resolves.toEqual(existing);
    expect(mocks.linkCreate).not.toHaveBeenCalled();
  });

  it("allows CLEAN selections while preserving client order", async () => {
    mocks.attachmentFindMany.mockResolvedValueOnce([
      {
        id: "clean",
        createdByUserId: "user-a",
        messageLinks: [],
        communicationCenterMessageLinks: [],
        platformCommunicationLinks: [],
      },
      {
        id: "first",
        createdByUserId: "user-a",
        messageLinks: [],
        communicationCenterMessageLinks: [],
        platformCommunicationLinks: [],
      },
    ]);
    mocks.attachmentFindMany.mockResolvedValueOnce([
      {
        id: "clean",
        lifecycleStatus: "READY",
        scanStatus: "CLEAN",
        sizeBytes: 2,
      },
      {
        id: "first",
        lifecycleStatus: "READY",
        scanStatus: "CLEAN",
        sizeBytes: 1,
      },
    ]);

    await expect(
      validateOutboundAttachmentSelection({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        attachmentIds: ["first", "clean"],
      }),
    ).resolves.toEqual(["first", "clean"]);
    expect(mocks.attachmentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-a", id: { in: ["first", "clean"] } } }),
    );
  });

  it.each(["PENDING", "QUARANTINED", "FAILED"] as const)(
    "blocks %s attachments from outbound delivery",
    async (scanStatus) => {
      mocks.attachmentFindMany.mockResolvedValueOnce([
        {
          id: "blocked",
          createdByUserId: "user-a",
          messageLinks: [],
          communicationCenterMessageLinks: [],
          platformCommunicationLinks: [],
        },
      ]);
      mocks.attachmentFindMany.mockResolvedValueOnce([
        {
          id: "blocked",
          lifecycleStatus: "READY",
          scanStatus,
          sizeBytes: 1,
        },
      ]);
      await expect(
        validateOutboundAttachmentSelection({
          tenantId: "tenant-a",
          actorUserId: "user-a",
          attachmentIds: ["blocked"],
        }),
      ).rejects.toMatchObject({ code: "ATTACHMENT_UNAVAILABLE" });
    },
  );

  it("enforces outbound count, total size, duplicate, and tenant-scoped existence", async () => {
    await expect(
      validateOutboundAttachmentSelection({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        attachmentIds: Array.from({ length: 11 }, (_, index) => `a-${index}`),
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      validateOutboundAttachmentSelection({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        attachmentIds: ["same", "same"],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    mocks.attachmentFindMany.mockResolvedValueOnce([]);
    await expect(
      validateOutboundAttachmentSelection({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        attachmentIds: ["foreign"],
      }),
    ).rejects.toMatchObject({ code: "ATTACHMENT_NOT_FOUND" });

    mocks.attachmentFindMany.mockResolvedValueOnce([
      {
        id: "a",
        createdByUserId: "user-a",
        messageLinks: [],
        communicationCenterMessageLinks: [],
        platformCommunicationLinks: [],
      },
      {
        id: "b",
        createdByUserId: "user-a",
        messageLinks: [],
        communicationCenterMessageLinks: [],
        platformCommunicationLinks: [],
      },
    ]);
    mocks.attachmentFindMany.mockResolvedValueOnce([
      {
        id: "a",
        lifecycleStatus: "READY",
        scanStatus: "CLEAN",
        sizeBytes: 10 * 1024 * 1024 + 1,
      },
      {
        id: "b",
        lifecycleStatus: "READY",
        scanStatus: "CLEAN",
        sizeBytes: 10 * 1024 * 1024,
      },
    ]);
    await expect(
      validateOutboundAttachmentSelection({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        attachmentIds: ["a", "b"],
      }),
    ).rejects.toMatchObject({ code: "TOTAL_SIZE_EXCEEDED" });
  });

  it("loads exact associated bytes in sort order and verifies immutable integrity", async () => {
    const bytes = new TextEncoder().encode("immutable attachment");
    mocks.messageFindFirst.mockResolvedValue({attachmentLinks: [
      {
        tenantId: "tenant-a",
        attachmentId: "attachment-a",
        sortOrder: 0,
        attachment: {
          tenantId: "tenant-a",
          storageKey: "communication/tenant-a/attachment-a/file.txt",
          sanitizedFilename: "file.txt",
          contentType: "text/plain",
          sizeBytes: bytes.byteLength,
          checksumSha256: createHash("sha256").update(bytes).digest("hex"),
          lifecycleStatus: "READY",
          scanStatus: "CLEAN",
        },
      },
    ]});
    const provider = storage();
    provider.download.mockResolvedValue({
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      }),
      contentType: "text/plain",
      sizeBytes: bytes.byteLength,
    });

    const result = await loadMessageAttachmentsForDelivery({
      tenantId: "tenant-a",
      messageId: "message-a",
      storage: provider,
    });
    expect(result).toEqual([
      {
        attachmentId: "attachment-a",
        filename: "file.txt",
        contentType: "text/plain",
        sizeBytes: bytes.byteLength,
        content: Buffer.from(bytes),
      },
    ]);
  });

  describe("delivery byte scope and full-snapshot validation", () => {
    const request = {tenantId: "tenant-a", messageId: "message-a"};
    function link(id: string) {
      return {
        tenantId: "tenant-a", attachmentId: id, sortOrder: 0,
        attachment: {
          tenantId: "tenant-a", storageKey: "communication/tenant-a/" + id + "/file.txt",
          sanitizedFilename: "file.txt", contentType: "text/plain", sizeBytes: 4,
          checksumSha256: createHash("sha256").update("text").digest("hex"),
          lifecycleStatus: "READY", scanStatus: "CLEAN",
        },
      };
    }

    it("requires an outbound message in the same tenant and thread, including empty attachment sets", async () => {
      const provider = storage();
      mocks.messageFindFirst.mockResolvedValueOnce(null);
      await expect(loadMessageAttachmentsForDelivery({...request, storage: provider}))
        .rejects.toMatchObject({code: "MESSAGE_NOT_FOUND"});
      expect(mocks.messageFindFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { id:"message-a", tenantId:"tenant-a", direction:"OUTBOUND", channel:"EMAIL", thread:{tenantId:"tenant-a"} },
        select: {attachmentLinks: expect.objectContaining({take:11, orderBy:{sortOrder:"asc"}})},
      }));
      mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks: []});
      await expect(loadMessageAttachmentsForDelivery({...request, storage: provider})).resolves.toEqual([]);
      expect(provider.download).not.toHaveBeenCalled();
    });

    it.each(["foreign-link","foreign-file","foreign-key","other-file-key","blocked","pending","oversized","empty","staged","invalid-checksum"] as const)(
      "rejects %s anywhere in the snapshot before reading even the first valid private object", async kind => {
        const provider = storage();
        const bad = link("other");
        bad.sortOrder = 1;
        if(kind==="foreign-link") bad.tenantId="tenant-b";
        if(kind==="foreign-file") bad.attachment.tenantId="tenant-b";
        if(kind==="foreign-key") bad.attachment.storageKey="communication/tenant-b/other/file.txt";
        if(kind==="other-file-key") bad.attachment.storageKey="communication/tenant-a/different/file.txt";
        if(kind==="pending") bad.attachment.scanStatus="PENDING";
        if(kind==="blocked") bad.attachment.scanStatus="QUARANTINED";
        if(kind==="oversized") bad.attachment.sizeBytes=10*1024*1024+1;
        if(kind==="empty") bad.attachment.sizeBytes=0;
        if(kind==="staged") bad.attachment.lifecycleStatus="STAGED";
        if(kind==="invalid-checksum") bad.attachment.checksumSha256="invalid";
        mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks:[link("valid"),bad]});
        await expect(loadMessageAttachmentsForDelivery({...request,storage:provider}))
          .rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
        expect(provider.download).not.toHaveBeenCalled();
      },
    );

    it("rejects the eleventh link before reading any storage", async () => {
      const provider=storage();
      mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks:Array.from({length:11},(_,i)=>({...link("a-"+i),sortOrder:i}))});
      await expect(loadMessageAttachmentsForDelivery({...request,storage:provider}))
        .rejects.toMatchObject({code:"TOO_MANY_ATTACHMENTS"});
      expect(provider.download).not.toHaveBeenCalled();
    });

    it("cancels a declared-length mismatch before reading an object", async () => {
      const provider=storage();
      const cancel=vi.fn();
      const pull=vi.fn();
      mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks:[link("valid")]});
      provider.download.mockResolvedValueOnce({sizeBytes:5000,contentType:"text/plain",stream:new ReadableStream({pull,cancel},{highWaterMark:0})});
      await expect(loadMessageAttachmentsForDelivery({...request,storage:provider}))
        .rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      expect(pull).not.toHaveBeenCalled();
      expect(cancel).toHaveBeenCalledOnce();
    });

    it("cancels actual bytes that exceed the immutable expected size", async () => {
      const provider=storage();
      const cancel=vi.fn();
      mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks:[link("valid")]});
      provider.download.mockResolvedValueOnce({sizeBytes:4,contentType:"text/plain",stream:new ReadableStream({start(c){c.enqueue(new TextEncoder().encode("extra"));},cancel})});
      await expect(loadMessageAttachmentsForDelivery({...request,storage:provider}))
        .rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      expect(cancel).toHaveBeenCalledOnce();
    });

    it("cancels a stalled delivery body without returning a partial attachment array", async () => {
      vi.useFakeTimers();
      const provider=storage();
      const cancel=vi.fn();
      mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks:[link("valid")]});
      provider.download.mockResolvedValueOnce({sizeBytes:4,contentType:"text/plain",stream:new ReadableStream({cancel})});
      const outcome=expect(loadMessageAttachmentsForDelivery({...request,storage:provider}))
        .rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      await vi.advanceTimersByTimeAsync(15_001);
      await outcome;
      expect(cancel).toHaveBeenCalledOnce();
    });

    it("rejects truncated or altered bytes without returning a delivery array", async () => {
      const provider=storage();
      mocks.messageFindFirst.mockResolvedValueOnce({attachmentLinks:[link("valid")]});
      provider.download.mockResolvedValueOnce({sizeBytes:4,contentType:"text/plain",stream:new ReadableStream({start(c){c.enqueue(new TextEncoder().encode("oops"));c.close()}})});
      await expect(loadMessageAttachmentsForDelivery({...request,storage:provider}))
        .rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
    });
  });

  describe.each([
    {name:"inbox reply",find:mocks.centerMessageFindFirst,
      load:(provider:ReturnType<typeof storage>)=>loadCommunicationCenterMessageAttachmentsForDelivery({tenantId:"tenant-a",messageId:"message-a",storage:provider}),
      where:{id:"message-a",tenantId:"tenant-a",direction:"OUTBOUND",conversation:{tenantId:"tenant-a",channel:"EMAIL"}}},
    {name:"platform communication",find:mocks.platformCommunicationFindFirst,
      load:(provider:ReturnType<typeof storage>)=>loadPlatformCommunicationAttachmentsForDelivery({tenantId:"tenant-a",communicationId:"message-a",storage:provider}),
      where:{id:"message-a",tenantId:"tenant-a",conversation:{tenantId:"tenant-a"}}},
  ])("$name shared immutable delivery loader",({find,load,where})=>{
    const bytes=new TextEncoder().encode("file");
    function linked(id:string,sortOrder:number){
      return {tenantId:"tenant-a",attachmentId:id,sortOrder,attachment:{tenantId:"tenant-a",
        storageKey:"communication/tenant-a/"+id+"/file.txt",sanitizedFilename:"file.txt",contentType:"text/plain",
        sizeBytes:bytes.length,checksumSha256:createHash("sha256").update(bytes).digest("hex"),lifecycleStatus:"READY",scanStatus:"CLEAN"}};
    }
    it("requires scoped parent (even if no attachments), never a standalone link lookup",async()=>{
      const provider=storage();
      find.mockResolvedValueOnce(null);
      await expect(load(provider)).rejects.toMatchObject({code:"MESSAGE_NOT_FOUND"});
      expect(find).toHaveBeenCalledWith({where,select:{attachmentLinks:expect.objectContaining({take:11,orderBy:{sortOrder:"asc"}})}});
      expect(provider.download).not.toHaveBeenCalled();
      find.mockResolvedValueOnce({attachmentLinks:[]});
      expect(await load(provider)).toEqual([]);
    });
    it("rejects a scoped file in a mixed set before downloading any bytes",async()=>{
      const provider=storage(),second=linked("second",1);
      Object.assign(second.attachment,{scanStatus:"CLEAN",ingestionMetadata:{recordUploadV1:"a".repeat(64)}});
      find.mockResolvedValueOnce({attachmentLinks:[linked("first",0),second]});
      await expect(load(provider)).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      expect(provider.download).not.toHaveBeenCalled();
    });
    it("returns verified bytes in persisted order and no private keys",async()=>{
      const provider=storage();
      find.mockResolvedValueOnce({attachmentLinks:[linked("b",0),linked("a",1)]});
      provider.download.mockImplementation(async()=>({sizeBytes:4,contentType:"text/plain",stream:new ReadableStream({start(c){c.enqueue(bytes);c.close()}})}));
      const result=await load(provider);
      expect(result.map(item=>item.attachmentId)).toEqual(["b","a"]);
      expect(result.every(item=>item.content.equals(Buffer.from(bytes)))).toBe(true);
      expect(JSON.stringify(result)).not.toContain("storageKey");
    });
    it.each(["foreign-link","foreign-file","foreign-key","other-key","duplicate-id","duplicate-order","staged","bad-scan","bad-checksum","too-many"] as const)(
      "rejects %s before reading even an otherwise valid first file",async kind=>{
        const provider=storage(),first=linked("a",0),bad=linked("b",1);
        const links=[first,bad];
        if(kind==="foreign-link")bad.tenantId="tenant-b";
        if(kind==="foreign-file")bad.attachment.tenantId="tenant-b";
        if(kind==="foreign-key")bad.attachment.storageKey="communication/tenant-b/b/file.txt";
        if(kind==="other-key")bad.attachment.storageKey=first.attachment.storageKey;
        if(kind==="duplicate-id")links[1]=linked("a",1);
        if(kind==="duplicate-order")bad.sortOrder=0;
        if(kind==="staged")bad.attachment.lifecycleStatus="STAGED";
        if(kind==="bad-scan")bad.attachment.scanStatus="FAILED";
        if(kind==="bad-checksum")bad.attachment.checksumSha256="bad";
        if(kind==="too-many")for(let i=2;i<11;i++)links.push(linked("id-"+i,i));
        find.mockResolvedValueOnce({attachmentLinks:links});
        await expect(load(provider)).rejects.toMatchObject({code:kind==="too-many"?"TOO_MANY_ATTACHMENTS":"ATTACHMENT_UNAVAILABLE"});
        expect(provider.download).not.toHaveBeenCalled();
      });
  });

  it("clones ordered associations to the same objects and leaves source untouched", async () => {
    mocks.messageFindMany.mockResolvedValue([
      { id: "source" },
      { id: "retry" },
    ]);
    const source = [
      { attachmentId: "attachment-a", sortOrder: 0 },
      { attachmentId: "attachment-b", sortOrder: 1 },
    ];
    mocks.linkFindMany
      .mockResolvedValueOnce(source)
      .mockResolvedValueOnce([]);
    mocks.linkCreateMany.mockResolvedValue({ count: 2 });
    await expect(
      cloneMessageAttachmentsForRetry({
        tenantId: "tenant-a",
        actorUserId: "user-a",
        sourceMessageId: "source",
        retryMessageId: "retry",
      }),
    ).resolves.toEqual(source);
    expect(mocks.linkCreateMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId: "tenant-a",
          messageId: "retry",
          attachmentId: "attachment-a",
          sortOrder: 0,
        },
        {
          tenantId: "tenant-a",
          messageId: "retry",
          attachmentId: "attachment-b",
          sortOrder: 1,
        },
      ],
    });
    expect(mocks.linkCreate).not.toHaveBeenCalled();
  });
});
