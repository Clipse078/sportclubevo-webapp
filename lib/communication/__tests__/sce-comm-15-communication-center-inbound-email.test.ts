import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CommunicationCenterContactMatchStatus,
  CommunicationCenterConversationStatus,
  CommunicationCenterImapSecurity,
  CommunicationCenterMailboxStatus,
  CommunicationCenterMessageDirection,
  CommunicationCenterMessageStatus,
} from "@prisma/client";
import {
  COMMUNICATION_SECRET_CRYPTO_TEST_KEY_BASE64,
  CommunicationSecretCryptoError,
  decryptCommunicationSecret,
  encryptCommunicationSecret,
  resolveCommunicationEncryptionKey,
} from "@/lib/communication/inbox/communication-secret-crypto";
import { blockRemoteImages, sanitizeInboundEmailHtml } from "@/lib/communication/inbox/html-sanitizer";
import {
  normalizeSubjectForThreadFallback,
  resolveThreadRootMessageId,
  shouldUseSubjectFallbackThreading,
} from "@/lib/communication/inbox/threading-service";
import { pickInboundImapCandidateUids } from "@/lib/communication/inbox/connector/imap/imap-candidate-uids";
import { buildCommunicationCenterAufgabeSeamReference } from "@/lib/communication/inbox/aufgabe-seam";
import { OutboundEmailTransportError } from "@/lib/email/outbound-email-transport";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  INBOX_MANAGE_PERMISSIONS,
  INBOX_REPLY_PERMISSIONS,
  INBOX_SETTINGS_PERMISSIONS,
  INBOX_VIEW_PERMISSIONS,
} from "@/lib/communication/inbox/authorization";

const prismaMocks = vi.hoisted(() => ({
  tenant: {findFirst: vi.fn()},
  communicationCenterMailbox: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  communicationCenterMailboxFolder: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  communicationCenterConversation: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  communicationCenterMessage: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  communicationCenterConversationReadState: { upsert: vi.fn() },
  communicationAttachment: { create: vi.fn() },
  communicationCenterMessageAttachment: { create: vi.fn() },
  tenantMembership: { findFirst: vi.fn() },
  person: { findMany: vi.fn() },
  sponsorContact: { findMany: vi.fn() },
  userCommunicationPersonalSignature: { findUnique: vi.fn() },
  platformCommunication: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}));

const connectorMocks = vi.hoisted(() => ({
  testConnection: vi.fn(),
  fetchNewInboxMessages: vi.fn(),
}));

const replyRights = vi.hoisted(() => vi.fn());
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: replyRights,
}));

const transportMocks = vi.hoisted(() => ({
  sendOutboundEmail: vi.fn(),
  evaluatePlatformEmailReadiness: vi.fn(),
  resolveTenantEmailSender: vi.fn(),
  parseInboundCenterEmailSource: vi.fn(),
  logAction: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    ...prismaMocks,
    $transaction: (fn: (tx: typeof prismaMocks) => unknown) => fn(prismaMocks),
  },
}));

vi.mock("@/lib/communication/inbox/connector/imap/imap-connector", () => ({
  createInboundCommunicationConnector: () => ({
    testConnection: connectorMocks.testConnection,
    fetchNewInboxMessages: connectorMocks.fetchNewInboxMessages,
  }),
  setInboundCommunicationConnectorFactory: vi.fn(),
}));

vi.mock("@/lib/email/outbound-email-transport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/outbound-email-transport")>();
  return {
    ...actual,
    sendOutboundEmail: (...args: unknown[]) => transportMocks.sendOutboundEmail(...args),
  };
});

vi.mock("@/lib/communication/platform-email/email-readiness-service", () => ({
  evaluatePlatformEmailReadiness: (...args: unknown[]) =>
    transportMocks.evaluatePlatformEmailReadiness(...args),
}));

vi.mock("@/lib/communication/email-sender-service", () => ({
  resolveTenantEmailSender: (...args: unknown[]) => transportMocks.resolveTenantEmailSender(...args),
}));

vi.mock("@/lib/communication/inbox/mail-parser", () => ({
  parseInboundCenterEmailSource: (...args: unknown[]) =>
    transportMocks.parseInboundCenterEmailSource(...args),
}));

vi.mock("@/lib/audit/log-action", () => ({
  logAction: (...args: unknown[]) => transportMocks.logAction(...args),
  requestAuditIdentity: async (input: {tenantId:string;actorUserId:string}) => ({tenantId:input.tenantId,actorUserId:input.actorUserId}),
  writeAuditRecord: vi.fn(),
}));

const {
  createCommunicationCenterMailbox,
  listCommunicationCenterMailboxes,
  testCommunicationCenterMailboxConnection,
} = await import("@/lib/communication/inbox/mailbox-service");
const { ingestCommunicationCenterImapMessage } = await import("@/lib/communication/inbox/ingestion-service");
const { syncCommunicationCenterMailbox } = await import("@/lib/communication/inbox/sync-service");
const { matchInboundSenderContact } = await import("@/lib/communication/inbox/contact-matching-service");
const { getCommunicationCenterReplyAttemptStatus, replyToCommunicationCenterConversation } = await import("@/lib/communication/inbox/reply-service");
const {
  assignCommunicationCenterConversation,
  markCommunicationCenterConversationRead,
  setCommunicationCenterConversationStatus,
} = await import("@/lib/communication/inbox/conversation-service");

describe("SCE-COMM-15 Communication Center inbound email", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.communicationCenterMessage.findFirst.mockReset();
    prismaMocks.communicationCenterConversation.findFirst.mockReset();
    replyRights.mockReset().mockResolvedValue({ platform: [], tenant: [PERMISSIONS.COMMUNICATION_INBOX_REPLY], denied: new Set() });
    prismaMocks.tenant.findFirst.mockResolvedValue({key:"tenant-a"});
    process.env.SCE_COMMUNICATION_ENCRYPTION_KEY = COMMUNICATION_SECRET_CRYPTO_TEST_KEY_BASE64;
    prismaMocks.userCommunicationPersonalSignature.findUnique.mockResolvedValue(null);
    prismaMocks.platformCommunication.findFirst.mockResolvedValue(null);
  });

  it("defines inbox permissions", () => {
    expect(PERMISSIONS.COMMUNICATION_INBOX_VIEW).toBe("communication.inbox.view");
    expect(INBOX_VIEW_PERMISSIONS).toContain("communication.inbox.view");
    expect(INBOX_MANAGE_PERMISSIONS).toContain("communication.inbox.manage");
    expect(INBOX_REPLY_PERMISSIONS).toContain("communication.inbox.reply");
    expect(INBOX_SETTINGS_PERMISSIONS).toContain("communication.inbox.settings");
  });

  it("encrypts mailbox credentials without exposing plaintext", () => {
    const encrypted = encryptCommunicationSecret("app-password-secret");
    expect(encrypted).not.toContain("app-password-secret");
    expect(decryptCommunicationSecret(encrypted)).toBe("app-password-secret");
  });

  it("fails closed on production encryption key misconfiguration", () => {
    const prodEnv: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "production", APP_ENV: "prod" };
    delete prodEnv.SCE_COMMUNICATION_ENCRYPTION_KEY;
    expect(() => resolveCommunicationEncryptionKey(prodEnv)).toThrow(CommunicationSecretCryptoError);
    expect(() =>
      encryptCommunicationSecret("secret", { ...prodEnv, SCE_COMMUNICATION_ENCRYPTION_KEY: "too-short" }),
    ).toThrow(CommunicationSecretCryptoError);

    const prodEnvWithKey = {
      ...prodEnv,
      SCE_COMMUNICATION_ENCRYPTION_KEY: COMMUNICATION_SECRET_CRYPTO_TEST_KEY_BASE64,
    };
    const encrypted = encryptCommunicationSecret("rotate-me", prodEnvWithKey);
    expect(() =>
      decryptCommunicationSecret(encrypted, {
        ...prodEnvWithKey,
        SCE_COMMUNICATION_ENCRYPTION_KEY:
          "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC=",
      }),
    ).toThrow(CommunicationSecretCryptoError);
  });

  it("allows test-only encryption key fallback in NODE_ENV=test", () => {
    const testEnv: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "test" };
    delete testEnv.SCE_COMMUNICATION_ENCRYPTION_KEY;
    expect(() => resolveCommunicationEncryptionKey(testEnv)).not.toThrow();
  });

  it("returns public mailbox without credential field", async () => {
    prismaMocks.communicationCenterMailbox.findMany.mockResolvedValue([
      {
        id: "mb-1",
        tenantId: "tenant-a",
        displayName: "IT",
        emailAddress: "it@example.com",
        connectorType: "IMAP",
        status: CommunicationCenterMailboxStatus.ACTIVE,
        imapHost: "imap.example.com",
        imapPort: 993,
        imapSecurity: CommunicationCenterImapSecurity.TLS,
        imapUsername: "it@example.com",
        credentialEncrypted: encryptCommunicationSecret("secret"),
        lastSyncAttemptAt: null,
        lastSyncSuccessAt: null,
        lastSyncErrorCode: "SYNC_FAILED",
        lastSyncErrorMessage: "fictitious provider secret",
      },
    ]);
    const mailboxes = await listCommunicationCenterMailboxes("tenant-a");
    expect(mailboxes[0].hasCredential).toBe(true);
    expect(mailboxes[0]).not.toHaveProperty("credentialEncrypted");
    expect(mailboxes[0].lastSyncErrorMessage).toBe("Der letzte Postfachabruf war nicht erfolgreich.");
    expect(JSON.stringify(mailboxes)).not.toContain("fictitious provider secret");
  });

  it("connection test returns safe auth failure", async () => {
    prismaMocks.communicationCenterMailbox.findFirst.mockResolvedValue({
      id: "mb-1",
      tenantId: "tenant-a",
      imapHost: "imap.example.com",
      imapPort: 993,
      imapSecurity: CommunicationCenterImapSecurity.TLS,
      imapUsername: "it@example.com",
      credentialEncrypted: encryptCommunicationSecret("bad"),
    });
    connectorMocks.testConnection.mockResolvedValue({
      ok: false,
      code: "AUTH_FAILED",
      message: "Authentication failed",
    });
    const result = await testCommunicationCenterMailboxConnection({
      tenantId: "tenant-a",
      mailboxId: "mb-1",
    });
    expect(result).toEqual({
      ok: false,
      code: "AUTH_FAILED",
      message: "Authentication failed",
    });
  });

  it("connection test succeeds without importing messages", async () => {
    prismaMocks.communicationCenterMailbox.findFirst.mockResolvedValue({
      id: "mb-1",
      tenantId: "tenant-a",
      imapHost: "imap.example.com",
      imapPort: 993,
      imapSecurity: CommunicationCenterImapSecurity.TLS,
      imapUsername: "it@example.com",
      credentialEncrypted: encryptCommunicationSecret("good"),
    });
    connectorMocks.testConnection.mockResolvedValue({ ok: true });
    await expect(
      testCommunicationCenterMailboxConnection({ tenantId: "tenant-a", mailboxId: "mb-1" }),
    ).resolves.toEqual({ ok: true });
    expect(connectorMocks.fetchNewInboxMessages).not.toHaveBeenCalled();
  });

  it("sanitizes inbound HTML and blocks remote images", () => {
    const sanitized = sanitizeInboundEmailHtml(
      '<p>Hello</p><script>alert(1)</script><img src="https://tracker.example/pixel.png" />',
    );
    expect(sanitized).not.toMatch(/script/i);
    expect(blockRemoteImages('<img src="https://x.example/a.png">')).toContain("data-blocked-remote-src");
  });

  it("threads by Message-ID and avoids unrelated subject merge by default", () => {
    const root = resolveThreadRootMessageId({
      messageIdHeader: "<a@example.com>",
      inReplyTo: null,
      references: [],
      subject: "Hello",
    });
    expect(root).toBe("<a@example.com>");
    expect(
      shouldUseSubjectFallbackThreading({
        messageIdHeader: "<a@example.com>",
        inReplyTo: null,
        references: [],
      }),
    ).toBe(false);
    expect(normalizeSubjectForThreadFallback("Re: Hello")).toBe("hello");
  });

  it("prevents duplicate import by UID and Message-ID", async () => {
    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce({
      id: "msg-1",
      conversationId: "conv-1",
      mailboxId: "mb-1",
      conversation: { tenantId: "tenant-a", mailboxId: "mb-1", channel: "EMAIL" },
    });
    const byUid = await ingestCommunicationCenterImapMessage({
      tenantId: "tenant-a",
      mailboxId: "mb-1",
      folderId: "folder-1",
      fetched: {
        uid: 10,
        uidValidity: 100,
        providerMessageKey: "100:10",
        rawSource: Buffer.from("raw"),
      },
    });
    expect(byUid.kind).toBe("DUPLICATE");

    prismaMocks.communicationCenterMessage.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "msg-2", conversationId: "conv-2", mailboxId: "mb-1", conversation: { tenantId: "tenant-a", mailboxId: "mb-1", channel: "EMAIL" } });
    transportMocks.parseInboundCenterEmailSource.mockResolvedValueOnce({
      messageIdHeader: "<dup@example.com>",
      inReplyTo: null,
      references: [],
      fromAddress: "sender@example.com",
      fromDisplayName: null,
      toAddresses: [],
      ccAddresses: [],
      subject: "Test",
      bodyText: "Body",
      bodyHtmlSanitized: null,
      receivedAt: new Date(),
      attachments: [],
    });
    const byMessageId = await ingestCommunicationCenterImapMessage({
      tenantId: "tenant-a",
      mailboxId: "mb-1",
      folderId: "folder-1",
      fetched: {
        uid: 11,
        uidValidity: 100,
        providerMessageKey: "100:11",
        rawSource: Buffer.from("raw"),
      },
    });
    expect(byMessageId.kind).toBe("DUPLICATE");
  });


  describe("unverified IMAP receipt isolation", () => {
    const input = {
      tenantId: "tenant-a", mailboxId: "mb-1", folderId: "folder-1",
      fetched: { uid: 11, uidValidity: 100, providerMessageKey: "100:11", rawSource: Buffer.from("synthetic") },
    };
    const parsed = {
      messageIdHeader: "<m@example.com>", inReplyTo: "<parent@example.com>",
      references: ["<parent@example.com>"], fromAddress: "sender@example.com",
      fromDisplayName: null, toAddresses: [], ccAddresses: [], subject: "Shared subject",
      bodyText: "Synthetic body", bodyHtmlSanitized: null, receivedAt: new Date(), attachments: [],
    };

    beforeEach(() => {
      prismaMocks.communicationCenterMessage.findFirst.mockReset().mockResolvedValue(null);
      prismaMocks.communicationCenterConversation.findFirst.mockReset().mockResolvedValue(null);
      prismaMocks.communicationCenterConversation.create.mockResolvedValue({ id: "new-conversation" });
      prismaMocks.communicationCenterMessage.create.mockResolvedValue({ id: "new-message" });
      prismaMocks.person.findMany.mockResolvedValue([]);
      prismaMocks.sponsorContact.findMany.mockResolvedValue([]);
      transportMocks.parseInboundCenterEmailSource.mockReset().mockResolvedValue(parsed);
    });

    it.each([
      { mailboxId: "mb-2", conversation: { tenantId: "tenant-a", mailboxId: "mb-2", channel: "EMAIL" } },
      { mailboxId: "mb-1", conversation: { tenantId: "tenant-a", mailboxId: "mb-2", channel: "EMAIL" } },
      { mailboxId: "mb-1", conversation: { tenantId: "tenant-b", mailboxId: "mb-1", channel: "EMAIL" } },
      { mailboxId: null, conversation: { tenantId: "tenant-a", mailboxId: null, channel: "EMAIL" } },
      { mailboxId: "mb-1", conversation: { tenantId: "tenant-a", mailboxId: "mb-1", channel: "SCE" } },
    ])("never acknowledges an incompatible legacy Message-ID as a duplicate (%j)", async (scope) => {
      prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: "other-msg", conversationId: "other-conv", ...scope });
      await expect(ingestCommunicationCenterImapMessage(input)).resolves.toEqual({
        kind: "FAILED", retryable: true, code: "INBOUND_MAILBOX_SCOPE_CONFLICT",
      });
      expect(prismaMocks.communicationCenterMessage.create).not.toHaveBeenCalled();
      expect(prismaMocks.communicationCenterConversation.update).not.toHaveBeenCalled();
    });

    it("keeps UID replay inside the receiving mailbox", async () => {
      prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce({
        id: "other-msg", conversationId: "other-conv", mailboxId: "mb-2",
        conversation: { tenantId: "tenant-a", mailboxId: "mb-2", channel: "EMAIL" },
      });
      await expect(ingestCommunicationCenterImapMessage(input)).resolves.toEqual({
        kind: "FAILED", retryable: true, code: "INBOUND_MAILBOX_SCOPE_CONFLICT",
      });
      expect(prismaMocks.communicationCenterMessage.create).not.toHaveBeenCalled();
    });

    it("does not attach a missing Message-ID to an unrelated parent or subject", async () => {
      transportMocks.parseInboundCenterEmailSource.mockResolvedValueOnce({ ...parsed, messageIdHeader: null });
      await expect(ingestCommunicationCenterImapMessage(input)).resolves.toEqual({
        kind: "INGESTED", conversationId: "new-conversation", messageId: "new-message",
      });
      expect(prismaMocks.communicationCenterConversation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ tenantId: "tenant-a", mailboxId: "mb-1", threadRootMessageId: "imap-receipt:folder-1:100:11" }),
      });
      expect(prismaMocks.communicationCenterMessage.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ conversationId: "new-conversation", references: ["<parent@example.com>"], inReplyTo: "<parent@example.com>" }),
      });
      expect(prismaMocks.communicationCenterConversation.update).not.toHaveBeenCalled();
    });

    it("does not append a message with an orphaned or reserved root to a context", async () => {
      prismaMocks.communicationCenterConversation.findFirst.mockResolvedValueOnce({ id: "reserved-conversation" });
      await expect(ingestCommunicationCenterImapMessage(input)).resolves.toMatchObject({ kind: "INGESTED" });
      expect(prismaMocks.communicationCenterConversation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ threadRootMessageId: "imap-receipt:folder-1:100:11" }),
      });
      expect(prismaMocks.communicationCenterConversation.update).not.toHaveBeenCalled();
    });

    it("retains the cursor and surfaces a mailbox conflict rather than a false sync success", async () => {
      prismaMocks.communicationCenterMailbox.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.communicationCenterMailboxFolder.findFirst.mockResolvedValue({
        id: "folder-1", uidValidity: BigInt(100), lastProcessedUid: BigInt(10),
      });
      connectorMocks.fetchNewInboxMessages.mockResolvedValue({
        uidValidity: 100, highestUid: 12, messages: [
          input.fetched, { ...input.fetched, uid: 12, providerMessageKey: "100:12" },
        ],
      });
      prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: "other-msg", conversationId: "other-conv", mailboxId: "mb-2",
          conversation: { tenantId: "tenant-a", mailboxId: "mb-2", channel: "EMAIL" },
        });
      const result = await syncCommunicationCenterMailbox({
        id: "mb-1", tenantId: "tenant-a", status: CommunicationCenterMailboxStatus.ACTIVE,
        imapHost: "imap.example.com", imapPort: 993, imapSecurity: CommunicationCenterImapSecurity.TLS,
        imapUsername: "it@example.com", credentialEncrypted: encryptCommunicationSecret("secret"),
      } as never);
      expect(result).toMatchObject({ failed: 1, duplicate: 0, ingested: 0 });
      expect(prismaMocks.communicationCenterMailboxFolder.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ lastProcessedUid: BigInt(10), lastSyncStatus: "ERROR", lastError: "INBOUND_MAILBOX_SCOPE_CONFLICT" }) }),
      );
      expect(prismaMocks.communicationCenterMailbox.update).toHaveBeenCalledWith({
        where: { id: "mb-1" }, data: {
          lastSyncErrorCode: "INBOUND_MAILBOX_SCOPE_CONFLICT", lastSyncErrorMessage: expect.any(String),
        },
      });
      expect(transportMocks.parseInboundCenterEmailSource).toHaveBeenCalledTimes(1);
    });
  });

  it("does not advance sync cursor past a retryable ingest failure", async () => {
    prismaMocks.communicationCenterMailbox.updateMany.mockResolvedValue({ count: 1 });
    prismaMocks.communicationCenterMailboxFolder.findFirst.mockResolvedValue({
      id: "folder-1",
      uidValidity: BigInt(100),
      lastProcessedUid: BigInt(5),
    });
    connectorMocks.fetchNewInboxMessages.mockResolvedValue({
      uidValidity: 100,
      highestUid: 7,
      messages: [
        { uid: 6, uidValidity: 100, providerMessageKey: "100:6", rawSource: Buffer.from("a") },
        { uid: 7, uidValidity: 100, providerMessageKey: "100:7", rawSource: Buffer.from("b") },
      ],
    });
    transportMocks.parseInboundCenterEmailSource
      .mockResolvedValueOnce({
        messageIdHeader: "<ok@example.com>",
        inReplyTo: null,
        references: [],
        fromAddress: "sender@example.com",
        fromDisplayName: null,
        toAddresses: [],
        ccAddresses: [],
        subject: "Test",
        bodyText: "Body",
        bodyHtmlSanitized: null,
        receivedAt: new Date(),
        attachments: [],
      })
      .mockRejectedValueOnce(new Error("parse failed"));

    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValue(null);
    prismaMocks.communicationCenterConversation.findFirst.mockResolvedValue(null);
    prismaMocks.communicationCenterConversation.create.mockResolvedValue({ id: "conv-1" });
    prismaMocks.communicationCenterConversation.update.mockResolvedValue({ id: "conv-1" });
    prismaMocks.communicationCenterMessage.create.mockResolvedValue({ id: "msg-1" });
    prismaMocks.person.findMany.mockResolvedValue([]);
    prismaMocks.sponsorContact.findMany.mockResolvedValue([]);

    await syncCommunicationCenterMailbox({
      id: "mb-1",
      tenantId: "tenant-a",
      status: CommunicationCenterMailboxStatus.ACTIVE,
      imapHost: "imap.example.com",
      imapPort: 993,
      imapSecurity: CommunicationCenterImapSecurity.TLS,
      imapUsername: "it@example.com",
      credentialEncrypted: encryptCommunicationSecret("secret"),
    } as never);

    expect(prismaMocks.communicationCenterMailboxFolder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lastProcessedUid: BigInt(6), lastSyncStatus: "ERROR", lastError: "INBOUND_INGEST_FAILED" }) }),
    );
  });

  it("increments IMAP sync cursor and respects UID batching", async () => {
    expect(pickInboundImapCandidateUids([1, 2, 3, 4], 1, 2)).toEqual([2, 3]);
    prismaMocks.communicationCenterMailbox.updateMany.mockResolvedValue({ count: 1 });
    prismaMocks.communicationCenterMailboxFolder.findFirst.mockResolvedValue({
      id: "folder-1",
      uidValidity: BigInt(100),
      lastProcessedUid: BigInt(5),
    });
    connectorMocks.fetchNewInboxMessages.mockResolvedValue({
      uidValidity: 100,
      highestUid: 7,
      messages: [
        { uid: 6, uidValidity: 100, providerMessageKey: "100:6", rawSource: Buffer.from("a") },
        { uid: 7, uidValidity: 100, providerMessageKey: "100:7", rawSource: Buffer.from("b") },
      ],
    });
    transportMocks.parseInboundCenterEmailSource.mockResolvedValue({
      messageIdHeader: "<m@example.com>",
      inReplyTo: null,
      references: [],
      fromAddress: "sender@example.com",
      fromDisplayName: null,
      toAddresses: [],
      ccAddresses: [],
      subject: "Test",
      bodyText: "Body",
      bodyHtmlSanitized: null,
      receivedAt: new Date(),
      attachments: [],
    });
    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValue(null);
    prismaMocks.communicationCenterConversation.findFirst.mockResolvedValue(null);
    prismaMocks.communicationCenterConversation.create.mockResolvedValue({ id: "conv-1" });
    prismaMocks.communicationCenterConversation.update.mockResolvedValue({ id: "conv-1" });
    prismaMocks.communicationCenterMessage.create.mockResolvedValue({ id: "msg-1" });
    prismaMocks.person.findMany.mockResolvedValue([]);
    prismaMocks.sponsorContact.findMany.mockResolvedValue([]);

    const summary = await syncCommunicationCenterMailbox({
      id: "mb-1",
      tenantId: "tenant-a",
      status: CommunicationCenterMailboxStatus.ACTIVE,
      imapHost: "imap.example.com",
      imapPort: 993,
      imapSecurity: CommunicationCenterImapSecurity.TLS,
      imapUsername: "it@example.com",
      credentialEncrypted: encryptCommunicationSecret("secret"),
    } as never);

    expect(summary.fetched).toBe(2);
    expect(prismaMocks.communicationCenterMailboxFolder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lastProcessedUid: BigInt(7) }) }),
    );
  });

  it("matches person and ambiguous contacts tenant-scoped", async () => {
    prismaMocks.person.findMany.mockResolvedValueOnce([{ id: "person-1" }]);
    prismaMocks.sponsorContact.findMany.mockResolvedValueOnce([]);
    await expect(matchInboundSenderContact("tenant-a", "member@example.com")).resolves.toEqual({
      status: CommunicationCenterContactMatchStatus.MATCHED,
      matchedPersonId: "person-1",
      matchedSponsorContactId: null,
    });

    prismaMocks.person.findMany.mockResolvedValueOnce([{ id: "p1" }, { id: "p2" }]);
    prismaMocks.sponsorContact.findMany.mockResolvedValueOnce([]);
    await expect(matchInboundSenderContact("tenant-a", "x@example.com")).resolves.toEqual({
      status: CommunicationCenterContactMatchStatus.AMBIGUOUS,
      matchedPersonId: null,
      matchedSponsorContactId: null,
    });
  });

  it("supports per-user read state and assignment within tenant", async () => {
    replyRights.mockResolvedValue({platform:[],tenant:[PERMISSIONS.COMMUNICATION_INBOX_MANAGE],denied:new Set()});
    prismaMocks.communicationCenterConversation.findFirst.mockResolvedValue({ id: "conv-1" });
    prismaMocks.tenantMembership.findFirst.mockResolvedValue({ id: "tm-1" });
    await assignCommunicationCenterConversation({
      tenantId: "tenant-a",
      conversationId: "conv-1",
      actorUserId: "user-admin",
      assignedToUserId: "user-2",
    });
    expect(prismaMocks.communicationCenterConversation.update).toHaveBeenCalled();

    await markCommunicationCenterConversationRead({
      tenantId: "tenant-a",
      conversationId: "conv-1",
      userId: "user-1",
    });
    expect(prismaMocks.communicationCenterConversationReadState.upsert).toHaveBeenCalled();

    await setCommunicationCenterConversationStatus({
      tenantId: "tenant-a",
      conversationId: "conv-1",
      actorUserId: "user-admin",
      status: CommunicationCenterConversationStatus.RESOLVED,
    });
    expect(prismaMocks.communicationCenterConversation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: CommunicationCenterConversationStatus.RESOLVED },
      }),
    );
  });

  it("checks only an actor-owned outbound status using the exact inbox visibility scope", async () => {
    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce({
      id: "out-1", status: "SENDING",
    });
    const input = {
      tenantId: "tenant-a", conversationId: "conv-1", actorUserId: "user-1", idempotencyKey: "idem-1",
    };
    await expect(getCommunicationCenterReplyAttemptStatus(input)).resolves.toEqual({
      messageId: "out-1", status: "SENDING",
    });
    expect(prismaMocks.communicationCenterMessage.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: "tenant-a", conversationId: "conv-1", createdByUserId: "user-1",
        direction: "OUTBOUND", outboundIdempotencyKey: "idem-1",
        conversation: {
          tenantId: "tenant-a",
          OR: [{ channel: "EMAIL" }, { channel: "SCE", participants: { some: { tenantId: "tenant-a", userId: "user-1" } } }],
        },
      },
      select: { id: true, status: true },
    });
    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(null);
    await expect(getCommunicationCenterReplyAttemptStatus(input)).resolves.toEqual({ status: "NOT_RECORDED" });
    expect(prismaMocks.communicationCenterMessage.create).not.toHaveBeenCalled();
    expect(prismaMocks.communicationCenterMessage.update).not.toHaveBeenCalled();
    expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
  });

  describe("outbound reply status", () => {
    beforeEach(() => {
      replyRights.mockResolvedValue({ platform: [], tenant: [PERMISSIONS.COMMUNICATION_INBOX_REPLY], denied: new Set() });
      prismaMocks.communicationCenterMessage.create.mockReset();
      prismaMocks.communicationCenterMessage.update.mockReset();
      prismaMocks.communicationCenterConversation.update.mockReset();
      transportMocks.sendOutboundEmail.mockReset();
      prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(null);
      prismaMocks.communicationCenterConversation.findFirst.mockResolvedValue({
        id: "conv-1",
        channel: "EMAIL",
        repliesAllowed: true,
        subject: "Hello",
        mailboxId: "mb-1",
        threadRootMessageId: "<root@example.com>",
        mailbox: { tenantId: "tenant-a", emailAddress: "it@example.com" },
        messages: [
          {
            direction: CommunicationCenterMessageDirection.INBOUND,
            mailboxId: "mb-1",
            id: "in-1",
            fromAddress: " Customer@Example.com ",
            messageIdHeader: "<in@example.com>",
            references: [],
          },
        ],
      });
      transportMocks.evaluatePlatformEmailReadiness.mockResolvedValue({ ready: true, reasons: [] });
      transportMocks.resolveTenantEmailSender.mockResolvedValue({
        formattedFrom: "Club <it@example.com>",
        emailAddress: "it@example.com",
        displayName: "Club",
      });
      prismaMocks.communicationCenterMessage.create.mockResolvedValue({ id: "out-1" });
      transportMocks.sendOutboundEmail.mockResolvedValue({ messageId: "provider-1" });
    });

    const input = {
      tenantId: "tenant-a",
      conversationId: "conv-1",
      actorUserId: "user-1",
      expectedInboundMessageId: "in-1",
      bodyText: "Thanks",
      idempotencyKey: "idem-1",
    };
    const prior = {
      id: "out-1",
      conversationId: "conv-1",
      createdByUserId: "user-1",
      direction: CommunicationCenterMessageDirection.OUTBOUND,
      status: CommunicationCenterMessageStatus.SENDING,
      providerMessageId: null,
      deliveryError: null,
    };

    it("rejects a stale recipient preview before making a provider request", async () => {
      await expect(replyToCommunicationCenterConversation({ ...input, expectedInboundMessageId: "older" }))
        .rejects.toMatchObject({ code: "REPLY_TARGET_CHANGED" });
      expect(prismaMocks.communicationCenterMessage.create).not.toHaveBeenCalled();
      expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
    });

    it("checks the current actor again after reservation and blocks a revoked reply", async () => {
      replyRights.mockResolvedValueOnce({tenant:[PERMISSIONS.COMMUNICATION_INBOX_REPLY],denied:new Set()}).mockResolvedValueOnce({tenant:[PERMISSIONS.COMMUNICATION_INBOX_REPLY],denied:new Set()}).mockResolvedValueOnce({ tenant: [], platform: [], denied:new Set() });
      await expect(replyToCommunicationCenterConversation(input)).resolves.toMatchObject({
        status: "FAILED", deliveryError: "FORBIDDEN",
      });
      expect(replyRights).toHaveBeenCalledWith(expect.anything(), { tenantId: "tenant-a", tenantKey:"tenant-a", userId: "user-1" });
      expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
    });

    it("keeps a transport timeout unresolved and rechecks without dispatching again", async () => {
      transportMocks.sendOutboundEmail.mockRejectedValueOnce(
        new OutboundEmailTransportError("TRANSPORT_TIMEOUT", "network timeout", false),
      );
      const first = await replyToCommunicationCenterConversation({ ...input, expectedInboundMessageId: "in-1" });
      expect(first.status).toBe(CommunicationCenterMessageStatus.SENDING);
      expect(transportMocks.sendOutboundEmail).toHaveBeenCalledWith(expect.objectContaining({
        requireExactFrom: true,
        replyThread: expect.objectContaining({ references: expect.any(Array) }),
        to: "customer@example.com",
      }));
      expect(prismaMocks.communicationCenterMessage.update).not.toHaveBeenCalled();
      prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(prior);
      await expect(replyToCommunicationCenterConversation(input)).resolves.toEqual(first);
      expect(transportMocks.sendOutboundEmail).toHaveBeenCalledTimes(1);
      expect(transportMocks.logAction).toHaveBeenCalledWith(expect.objectContaining({
        tenantId: "tenant-a",
        actorUserId: "user-1",
        action: "communication.inbox.reply.unconfirmed",
        outcome: "FAILURE",
      }));
    });

    it("permits a new attempt after a known preflight failure", async () => {
      transportMocks.sendOutboundEmail.mockRejectedValueOnce(
        new OutboundEmailTransportError("ATTACHMENT_TOO_LARGE", "attachment size", true),
      );
      await expect(replyToCommunicationCenterConversation(input)).resolves.toMatchObject({
        status: "FAILED",
        deliveryError: "ATTACHMENT_TOO_LARGE",
      });
      expect(prismaMocks.communicationCenterMessage.update).toHaveBeenCalledWith({
        where: { id: "out-1", tenantId: "tenant-a", conversationId: "conv-1" },
        data: { status: "FAILED", deliveryError: "ATTACHMENT_TOO_LARGE" },
      });
    });

    it("does not mark a provider-accepted reply failed when recording it fails", async () => {
      prismaMocks.communicationCenterMessage.update.mockRejectedValueOnce(new Error("write unavailable"));
      await expect(replyToCommunicationCenterConversation(input)).resolves.toMatchObject({ status: "SENDING" });
      expect(prismaMocks.communicationCenterMessage.update).toHaveBeenCalledTimes(1);
      expect(transportMocks.logAction).toHaveBeenCalledWith(expect.objectContaining({
        action: "communication.inbox.reply.accepted_unrecorded",
        outcome: "FAILURE",
        afterJson: { messageId: "out-1", providerMessageId: "provider-1" },
      }));
    });

    it("keeps a recorded reply sent when the conversation preview fails", async () => {
      prismaMocks.communicationCenterConversation.update.mockRejectedValueOnce(new Error("preview unavailable"));
      await expect(replyToCommunicationCenterConversation(input)).resolves.toMatchObject({
        status: "SENT",
        providerMessageId: "provider-1",
      });
      expect(prismaMocks.communicationCenterMessage.update).toHaveBeenCalledTimes(1);
      expect(transportMocks.logAction).toHaveBeenCalledWith(expect.objectContaining({
        action: "communication.inbox.reply.preview_update_failed",
      }));
    });

    it("reuses the winner of a concurrent reservation without a second dispatch", async () => {
      prismaMocks.communicationCenterMessage.create.mockRejectedValueOnce({ code: "P2002" });
      prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(prior);
      await expect(replyToCommunicationCenterConversation(input)).resolves.toMatchObject({
        messageId: "out-1",
        status: "SENDING",
      });
      expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
    });
  });

  it("rejects an invisible conversation before resolving the idempotent result", async () => {
    prismaMocks.communicationCenterConversation.findFirst.mockResolvedValueOnce(null);
    await expect(replyToCommunicationCenterConversation({
      tenantId: "tenant-a", conversationId: "private", actorUserId: "user-1",
      bodyText: "Reply", idempotencyKey: "existing-key",
    })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(prismaMocks.communicationCenterMessage.findFirst).not.toHaveBeenCalled();
    expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
  });

  it.each([
    { conversationId: "other-conversation", createdByUserId: "user-1", direction: "OUTBOUND" },
    { conversationId: "conv-1", createdByUserId: "other-user", direction: "OUTBOUND" },
    { conversationId: "conv-1", createdByUserId: "user-1", direction: "INBOUND" },
  ])("rejects a repeat key with different conversation, actor or direction", async (owner) => {
    prismaMocks.communicationCenterConversation.findFirst.mockResolvedValueOnce({ id: "conv-1" });
    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce({ id: "other-message", ...owner });
    await expect(replyToCommunicationCenterConversation({
      tenantId: "tenant-a", conversationId: "conv-1", actorUserId: "user-1",
      bodyText: "Reply", idempotencyKey: "existing-key",
    })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
    expect(prismaMocks.communicationCenterMessage.create).not.toHaveBeenCalled();
  });

  it.each([
    { direction: "OUTBOUND", mailboxId: "mb-1", fromAddress: "club@example.com" },
    { direction: "INBOUND", mailboxId: "mb-other", fromAddress: "customer@example.com" },
    { direction: "INBOUND", mailboxId: "mb-1", fromAddress: "invalid" },
    null,
  ])("fails closed when the inbound reply target is absent, invalid or in the wrong mailbox", async (message) => {
    prismaMocks.communicationCenterConversation.findFirst.mockResolvedValue({
      id: "conv-1", channel: "EMAIL", repliesAllowed: true, mailboxId: "mb-1",
      mailbox: { tenantId: "tenant-a", emailAddress: "it@example.com" },
      messages: message ? [{ id: "in-1", ...message }] : [],
    });
    prismaMocks.communicationCenterMessage.findFirst.mockResolvedValueOnce(null);
    await expect(replyToCommunicationCenterConversation({
      tenantId: "tenant-a", conversationId: "conv-1", actorUserId: "user-1",
      bodyText: "Reply", idempotencyKey: "fresh-key", expectedInboundMessageId: "in-1",
    })).rejects.toMatchObject({ code: message ? "INVALID_STATE" : "REPLY_TARGET_CHANGED" });
    expect(transportMocks.sendOutboundEmail).not.toHaveBeenCalled();
    expect(prismaMocks.communicationCenterMessage.create).not.toHaveBeenCalled();
    expect(prismaMocks.communicationCenterConversation.update).not.toHaveBeenCalled();
  });

  it("creates mailbox with encrypted credential and default INBOX folder", async () => {
    prismaMocks.communicationCenterMailbox.create.mockResolvedValue({
      id: "mb-new",
      tenantId: "tenant-a",
      displayName: "Support",
      emailAddress: "support@example.com",
      connectorType: "IMAP",
      status: CommunicationCenterMailboxStatus.ACTIVE,
      imapHost: "imap.example.com",
      imapPort: 993,
      imapSecurity: CommunicationCenterImapSecurity.TLS,
      imapUsername: "support@example.com",
      credentialEncrypted: "v1:abc",
      lastSyncAttemptAt: null,
      lastSyncSuccessAt: null,
      lastSyncErrorCode: null,
      lastSyncErrorMessage: null,
    });
    prismaMocks.communicationCenterMailboxFolder.create.mockResolvedValue({ id: "folder-1" });

    await createCommunicationCenterMailbox({
      tenantId: "tenant-a",
      actorUserId: "admin-1",
      displayName: "Support",
      emailAddress: "support@example.com",
      imapHost: "imap.example.com",
      imapPort: 993,
      imapSecurity: CommunicationCenterImapSecurity.TLS,
      imapUsername: "support@example.com",
      credential: "secret-value",
    });

    expect(prismaMocks.communicationCenterMailbox.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          credentialEncrypted: expect.not.stringContaining("secret-value"),
        }),
      }),
    );
    expect(prismaMocks.communicationCenterMailboxFolder.create).toHaveBeenCalled();
  });

  it("exposes Aufgabe seam without parallel task model", () => {
    expect(buildCommunicationCenterAufgabeSeamReference({
      tenantId: "tenant-a",
      conversationId: "conv-1",
      messageId: "msg-1",
    })).toEqual({
      tenantId: "tenant-a",
      conversationId: "conv-1",
      messageId: "msg-1",
      sourceLabel: "COMMUNICATION_CENTER_INBOX",
    });
  });

  it("enforces tenant isolation at service lookup boundaries", async () => {
    prismaMocks.communicationCenterMailbox.findFirst.mockResolvedValue(null);
    await expect(
      testCommunicationCenterMailboxConnection({ tenantId: "tenant-a", mailboxId: "mb-other-tenant" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
