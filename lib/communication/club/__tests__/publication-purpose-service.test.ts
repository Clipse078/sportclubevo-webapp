import { beforeEach, expect, it, vi } from "vitest";
import { createClubCommunicationDraft, publishClubCommunication, updateClubCommunicationDraft } from "../club-communication-service";
import { sendClubFormalCommunication } from "../club-formal-communication-service";
import { createCampaignDraft, markCampaignReady, publishCampaign } from "../../campaign/campaign-service";

const db = vi.hoisted(() => ({
  load: vi.fn(), create: vi.fn(), update: vi.fn(), sender: vi.fn(), audit: vi.fn(), dispatch: vi.fn(), tx: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenant:{findFirst:async()=>({key:"fictional"})},
  platformCommunication: { findFirst: db.load, create: db.create, updateMany: db.update },
  platformCommunicationConversation: { findFirst: async () => ({ id: "fictional-conversation" }) },
  tenantCommunicationSenderIdentity: { findFirst: db.sender },
  $transaction: db.tx,
} }));
vi.mock("@/lib/sponsoring/sponsor-authorization",()=>({resolveSponsorAudienceAuthorization:async()=>({canSelectSponsorAudience:true})}));
vi.mock("@/lib/teams/team-document-auth", () => ({ resolvePersonIdForUser: async () => "fictional-author" }));
vi.mock("@/lib/communication/team/platform-communication-audit", () => ({ recordPlatformCommunicationAudit: db.audit }));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients", () => ({
  resolveCommunicationRecipientsForDispatch: db.dispatch,
}));

const tenantId = "fictional-club";
const senderUserId = "editor";
const communicationId = "fictional-draft";
const updatedAt = new Date("2026-12-26T12:00:00Z");
const audienceSpec = { composition: "UNION" as const, components: [{ explicit: { includePersonIds: ["fictional-person"] } }] };
const partner = { ...audienceSpec, components: [...audienceSpec.components, { sponsor: { sponsorContactIds: ["fictional-partner"] } }] };
const row = {
  id: communicationId, tenantId, kind: "MESSAGE", status: "DRAFT", updatedAt, audienceSpecJson: audienceSpec,
  createdByUserId: senderUserId, bodyText: "Fiktiv", conversation: { contextKind: "ORGANISATION", teamId: null },
  orchestrationMetaJson: { purpose: "CLUB_INFORMATION", emailSenderIdentityId: "fictional-sender", custom: true },
};

beforeEach(() => {
  vi.resetAllMocks();
  db.load.mockResolvedValue(row);
  db.create.mockResolvedValue(row);
  db.update.mockResolvedValue({ count: 1 });
  db.sender.mockResolvedValue({ id: "fictional-sender" });
});

it("saves a purpose and a tenant-owned sender as draft intent and records the purpose", async () => {
  await expect(createClubCommunicationDraft({
    tenantId, senderUserId, kind: "MESSAGE", bodyText: "Fiktiv", audienceSpec,
    purpose: "PARTNER_ADVERTISING", emailSenderIdentityId: "fictional-sender",
  })).resolves.toEqual({ id: communicationId });
  expect(db.sender).toHaveBeenCalledWith({
    where: { id: "fictional-sender", tenantId, status: "ACTIVE" }, select: { id: true },
  });
  expect(db.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({
      tenantId, status: "DRAFT",
      orchestrationMetaJson: expect.objectContaining({ purpose: "PARTNER_ADVERTISING", emailSenderIdentityId: "fictional-sender" }),
    }),
  }));
  expect(db.audit).toHaveBeenCalledWith(expect.objectContaining({ metadata: { purpose: "PARTNER_ADVERTISING" } }));
  expect(db.dispatch).not.toHaveBeenCalled();
});

it("rejects a foreign or inactive sender before creating a draft", async () => {
  db.sender.mockResolvedValue(null);
  await expect(createClubCommunicationDraft({
    tenantId, senderUserId, kind: "MESSAGE", bodyText: "Fiktiv", audienceSpec,
    purpose: "CLUB_INFORMATION", emailSenderIdentityId: "unavailable",
  })).rejects.toThrow("Vereinsabsender");
  expect(db.create).not.toHaveBeenCalled();
});

it("keeps campaign purpose, selected channels and sender in the initial draft", async () => {
  const orchestration = {
    schemaVersion: 1, purpose: "PARTNER_ADVERTISING", channels: { inApp: true, push: false, email: false },
    scheduling: { mode: "IMMEDIATE" }, emailSenderIdentityId: "fictional-sender",
  } as const;
  await expect(createCampaignDraft({
    tenantId, senderUserId, bodyText: "Fiktiv", internalName: "Fiktiv", audienceSpec, orchestration,
  })).resolves.toEqual({ id: communicationId });
  expect(db.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: "DRAFT", kind: "CAMPAIGN", orchestrationMetaJson: orchestration }),
  }));
  expect(db.dispatch).not.toHaveBeenCalled();
});

it("clears the chosen sender without removing the purpose or changing another owner's draft", async () => {
  await updateClubCommunicationDraft({ tenantId, communicationId, actorUserId: senderUserId, emailSenderIdentityId: null });
  expect(db.update).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ tenantId, id: communicationId, updatedAt, status: "DRAFT" }),
    data: { orchestrationMetaJson: { purpose: "CLUB_INFORMATION", custom: true } },
  }));
  db.update.mockClear();
  await expect(updateClubCommunicationDraft({
    tenantId, communicationId, actorUserId: "another-user", purpose: "PARTNER_ADVERTISING",
  })).rejects.toThrow("draft edit denied");
  expect(db.update).not.toHaveBeenCalled();
});

it("refuses an explicit advertising send before creating or attaching to a draft", async () => {
  await expect(sendClubFormalCommunication({
    tenantId, senderUserId, kind: "MESSAGE", bodyText: "Fiktiv", audienceSpec, purpose: "PARTNER_ADVERTISING",
  })).rejects.toThrow("Partnerwerbung");
  expect(db.create).not.toHaveBeenCalled();
  expect(db.dispatch).not.toHaveBeenCalled();
});

it("blocks existing advertising drafts and mixed sponsor campaigns at publication", async () => {
  db.load.mockResolvedValueOnce({ ...row, orchestrationMetaJson: { purpose: "PARTNER_ADVERTISING" } });
  await expect(publishClubCommunication({ tenantId, communicationId, senderUserId })).rejects.toThrow("Partnerwerbung");
  db.load.mockResolvedValueOnce({ ...row, kind: "CAMPAIGN", audienceSpecJson: partner });
  await expect(publishCampaign({ tenantId, campaignId: communicationId, senderUserId })).rejects.toThrow("Sponsor-Zielgruppen");
  db.load.mockResolvedValueOnce({ ...row, kind: "CAMPAIGN", audienceSpecJson: partner });
  await expect(markCampaignReady({ tenantId, campaignId: communicationId, actorUserId: senderUserId }))
    .rejects.toThrow("Sponsor-Zielgruppen");
  expect(db.dispatch).not.toHaveBeenCalled();
  expect(db.tx).not.toHaveBeenCalled();
  expect(db.update).not.toHaveBeenCalled();
});
