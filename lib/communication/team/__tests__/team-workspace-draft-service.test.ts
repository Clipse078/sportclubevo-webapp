import { beforeEach, expect, it, vi } from "vitest";
import { listTeamWorkspaceDrafts, saveTeamWorkspaceDraft, previewTeamWorkspaceAudience, publishTeamWorkspaceDraft } from "../team-workspace-draft-service";
import type { TeamWorkspaceDraftInput } from "../team-workspace-draft-types";
const m = vi.hoisted(() => ({
  findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), transaction: vi.fn(),
  requireSend: vi.fn(), create: vi.fn(), publish: vi.fn(), resolve: vi.fn(), audit: vi.fn(), policy: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { platformCommunication: { findMany: m.findMany, findFirst: m.findFirst, updateMany: m.updateMany }, $transaction: m.transaction } }));
vi.mock("../team-communication-authorization", () => ({ requireTeamCommunicationSend: m.requireSend }));
vi.mock("../team-communication-service", () => ({ createTeamCommunicationDraft: m.create, publishTeamCommunication: m.publish }));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients", () => ({ resolveCommunicationRecipients: m.resolve }));
vi.mock("../platform-communication-audit", () => ({ recordPlatformCommunicationAudit: m.audit }));
vi.mock("@/lib/communication/acceptance-draft-policy", () => ({ assertCommunicationPublicationAllowed: m.policy }));
const actor = { tenantId: "tenant", tenantKey: "club", teamId: "team", userId: "author" };
const revision = "2026-12-31T07:00:00.000Z";
const input: TeamWorkspaceDraftInput = { kind: "ANNOUNCEMENT", subject: "Training", bodyText: "Private draft", audiencePreset: "PLAYERS", acknowledgementRequired: true };
const row = { id: "draft", kind: input.kind, subject: input.subject, bodyText: input.bodyText, acknowledgementRequired: true, updatedAt: new Date(revision),
  orchestrationMetaJson: { teamWorkspaceDraft: true, audiencePreset: input.audiencePreset } };
const exact = { tenantId: "tenant", createdByUserId: "author", status: "DRAFT",
  conversation: { tenantId: "tenant", teamId: "team", contextKind: "TEAM", conversationKind: "TEAM_GENERAL" },
  orchestrationMetaJson: { path: ["teamWorkspaceDraft"], equals: true } };
beforeEach(() => {
  vi.resetAllMocks(); m.requireSend.mockResolvedValue({ canSend: true }); m.findMany.mockResolvedValue([row]);
  m.findFirst.mockResolvedValue(row); m.create.mockResolvedValue({ id: "draft" }); m.updateMany.mockResolvedValue({ count: 1 });
  m.transaction.mockImplementation(fn => fn({ platformCommunication: { findFirst: m.findFirst, updateMany: m.updateMany } }));
});
it("lists only the actor's bounded private drafts", async () => {
  expect(await listTeamWorkspaceDrafts(actor)).toEqual([{ ...input, id: "draft", revision }]);
  expect(m.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining(exact), take: 25 }));
});
it("creates canonical drafts without dispatch, snapshots or publication", async () => {
  expect(await saveTeamWorkspaceDraft(actor, input)).toEqual({ ...input, id: "draft", revision });
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant", teamId: "team", senderUserId: "author",
    audiencePreset: "PLAYERS", orchestrationMetaJson: { teamWorkspaceDraft: true, audiencePreset: "PLAYERS" } }));
  expect(m.publish).not.toHaveBeenCalled();
});
it("updates only exact owned revision and writes an audit record", async () => {
  await saveTeamWorkspaceDraft(actor, { ...input, id: "draft", revision });
  expect(m.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ ...exact, id: "draft", updatedAt: new Date(revision) }) }));
  expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "COMMUNICATION_UPDATED", actorUserId: "author" }));
});
it("rejects wrong owner, team or stale revision before editing", async () => {
  m.findFirst.mockResolvedValueOnce(null);
  await expect(saveTeamWorkspaceDraft(actor, { ...input, id: "foreign", revision })).rejects.toThrow("Bitte neu laden");
  expect(m.updateMany).not.toHaveBeenCalled();
  expect(m.audit).not.toHaveBeenCalled();
});
it("rejects concurrent update and does not audit an unsuccessful write", async () => {
  m.updateMany.mockResolvedValueOnce({ count: 0 });
  await expect(saveTeamWorkspaceDraft(actor, { ...input, id: "draft", revision })).rejects.toThrow("Bitte neu laden");
  expect(m.audit).not.toHaveBeenCalled();
});
it("denies a read-only actor before reading or writing any draft or preview", async () => {
  m.requireSend.mockRejectedValue(new Error("denied"));
  await expect(listTeamWorkspaceDrafts(actor)).rejects.toThrow("denied");
  await expect(saveTeamWorkspaceDraft(actor, input)).rejects.toThrow("denied");
  await expect(previewTeamWorkspaceAudience(actor, "ALL")).rejects.toThrow("denied");
  expect(m.findMany).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled(); expect(m.resolve).not.toHaveBeenCalled();
});
it("passes the canonical preset, exclusion and safeguards and counts unique accounts only", async () => {
  m.resolve.mockImplementation(async (_input, options) => {
    options.previewRoutes("guardian", true); options.previewRoutes("guardian", true); options.previewRoutes("adult", false);
  });
  expect(await previewTeamWorkspaceAudience(actor, "PLAYERS")).toEqual({ accounts: 2, viaGuardian: 1 });
  expect(m.resolve).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant", senderActor: { userId: "author" },
    context: { kind: "TEAM", teamId: "team" }, channel: "IN_APP", category: "TEAM_OPERATIONAL", mode: "PREVIEW" }),
    expect.objectContaining({ structuralExclusionSelectors: { roleKeys: ["trainer"], teamIds: ["team"] } }));
});
it("refuses invalid preset, oversized or blank drafts without touching storage", async () => {
  await expect(previewTeamWorkspaceAudience(actor, "ALL_CLUB")).rejects.toThrow();
  await expect(saveTeamWorkspaceDraft(actor, { ...input, bodyText: "", subject: "" })).rejects.toThrow();
  await expect(saveTeamWorkspaceDraft(actor, { ...input, subject: "a".repeat(241) })).rejects.toThrow();
  expect(m.resolve).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled();
});
it("blocks publication before any database access in acceptance", async () => {
  m.policy.mockImplementation(() => { throw Error("draft only"); });
  await expect(publishTeamWorkspaceDraft(actor, { id: "draft", revision, expectedAccounts: 1 })).rejects.toThrow("draft only");
  expect(m.findFirst).not.toHaveBeenCalled(); expect(m.publish).not.toHaveBeenCalled();
});
it("publishes only the exact saved draft with the same confirmed preset and account count", async () => {
  await publishTeamWorkspaceDraft(actor, { id: "draft", revision, expectedAccounts: 2 });
  expect(m.publish).toHaveBeenCalledWith({ tenantId: "tenant", teamId: "team", communicationId: "draft", senderUserId: "author",
    audiencePreset: "PLAYERS", expectedWorkspaceDraft: { revision, expectedAccounts: 2 } });
});
