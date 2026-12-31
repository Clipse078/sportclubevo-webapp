import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { assertCommunicationPublicationAllowed } from "@/lib/communication/acceptance-draft-policy";
import { resolveCommunicationRecipients } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { createTeamCommunicationContext } from "./team-communication-context";
import { requireTeamCommunicationSend, type ResolveTeamCommunicationAuthorizationInput } from "./team-communication-authorization";
import { isTeamAudiencePreset, structuralExclusionForTeamAudiencePreset, teamAudienceSpecForPreset } from "./team-audience-presets";
import { createTeamCommunicationDraft, publishTeamCommunication } from "./team-communication-service";
import { MAX_TEAM_COMMUNICATION_BODY_LENGTH } from "./team-communication-constants";
import { TeamCommunicationValidationError } from "./team-communication-errors";
import { recordPlatformCommunicationAudit } from "./platform-communication-audit";
import type { TeamWorkspaceAudiencePreview, TeamWorkspaceDraft, TeamWorkspaceDraftInput } from "./team-workspace-draft-types";

const select = {
  id: true, kind: true, subject: true, bodyText: true, acknowledgementRequired: true,
  updatedAt: true, orchestrationMetaJson: true,
} satisfies Prisma.PlatformCommunicationSelect;
type Row = Prisma.PlatformCommunicationGetPayload<{ select: typeof select }>;
const invalid = () => new TeamCommunicationValidationError("Entwurf nicht verfügbar oder geändert. Bitte neu laden.");

function where(actor: ResolveTeamCommunicationAuthorizationInput): Prisma.PlatformCommunicationWhereInput {
  return {
    tenantId: actor.tenantId, createdByUserId: actor.userId, status: "DRAFT",
    kind: { in: ["ANNOUNCEMENT", "ALERT"] },
    conversation: { tenantId: actor.tenantId, teamId: actor.teamId, contextKind: "TEAM", conversationKind: "TEAM_GENERAL" },
    orchestrationMetaJson: { path: ["teamWorkspaceDraft"], equals: true },
  };
}

function map(row: Row): TeamWorkspaceDraft {
  const meta = row.orchestrationMetaJson;
  const preset = meta && typeof meta === "object" && !Array.isArray(meta) ? meta.audiencePreset : null;
  if ((row.kind !== "ANNOUNCEMENT" && row.kind !== "ALERT") || typeof preset !== "string" || !isTeamAudiencePreset(preset)) throw invalid();
  return { id: row.id, revision: row.updatedAt.toISOString(), kind: row.kind, subject: row.subject ?? "",
    bodyText: row.bodyText, audiencePreset: preset, acknowledgementRequired: row.acknowledgementRequired };
}

export function validateTeamWorkspaceDraft(input: TeamWorkspaceDraftInput) {
  if (!input || (input.kind !== "ANNOUNCEMENT" && input.kind !== "ALERT") ||
      typeof input.subject !== "string" || typeof input.bodyText !== "string" ||
      typeof input.audiencePreset !== "string" || !isTeamAudiencePreset(input.audiencePreset) ||
      typeof input.acknowledgementRequired !== "boolean") throw invalid();
  const subject = input.subject.trim();
  const bodyText = input.bodyText.replace(/\r\n/g, "\n").trim();
  if (subject.length > 240 || bodyText.length > MAX_TEAM_COMMUNICATION_BODY_LENGTH || (!subject && !bodyText)) {
    throw new TeamCommunicationValidationError("Betreff oder Nachricht eingeben; maximale Länge beachten.");
  }
  if (input.id !== undefined && (typeof input.id !== "string" || !input.id.trim() ||
      typeof input.revision !== "string" || !Number.isFinite(Date.parse(input.revision)))) throw invalid();
  return { kind: input.kind, subject, bodyText, audiencePreset: input.audiencePreset, acknowledgementRequired: input.acknowledgementRequired };
}

/** Only the author can list these editable drafts; the shared timeline is published-only. */
export async function listTeamWorkspaceDrafts(actor: ResolveTeamCommunicationAuthorizationInput): Promise<TeamWorkspaceDraft[]> {
  await requireTeamCommunicationSend(actor);
  const rows = await prisma.platformCommunication.findMany({ where: where(actor), select, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 25 });
  return rows.map(map);
}

export async function saveTeamWorkspaceDraft(actor: ResolveTeamCommunicationAuthorizationInput, input: TeamWorkspaceDraftInput): Promise<TeamWorkspaceDraft> {
  await requireTeamCommunicationSend(actor);
  const value = validateTeamWorkspaceDraft(input);
  const meta = { teamWorkspaceDraft: true, audiencePreset: value.audiencePreset };
  let id = input.id;
  let row: Row | null;
  if (id) {
    row = await prisma.$transaction(async tx => {
      const current = await tx.platformCommunication.findFirst({ where: { ...where(actor), id, kind: value.kind, updatedAt: new Date(input.revision!) }, select });
      if (!current) throw invalid();
      // Revision and owner constrain the mutation itself; stale tabs cannot overwrite newer edits.
      const updated = await tx.platformCommunication.updateMany({
        where: { ...where(actor), id, kind: value.kind, updatedAt: current.updatedAt },
        data: { subject: value.subject || null, bodyText: value.bodyText, acknowledgementRequired: value.acknowledgementRequired,
          audienceSpecJson: teamAudienceSpecForPreset(actor.teamId, value.audiencePreset) as unknown as Prisma.InputJsonValue,
          orchestrationMetaJson: meta },
      });
      if (updated.count !== 1) throw invalid();
      const saved = await tx.platformCommunication.findFirst({ where: { ...where(actor), id }, select });
      if (!saved) throw invalid();
      return saved;
    });
    await recordPlatformCommunicationAudit({ tenantId: actor.tenantId, actorUserId: actor.userId, action: "COMMUNICATION_UPDATED",
      communicationId: id, teamId: actor.teamId, kind: value.kind, status: "DRAFT" });
  } else {
    const created = await createTeamCommunicationDraft({ tenantId: actor.tenantId, teamId: actor.teamId, senderUserId: actor.userId,
      ...value, allowEmptyBody: true, orchestrationMetaJson: meta });
    id = created.id;
    row = await prisma.platformCommunication.findFirst({ where: { ...where(actor), id }, select });
  }
  if (!row) throw invalid();
  return map(row);
}

/** Same canonical resolver and structural exclusions as team dispatch, with only aggregate account counts returned. */
export async function previewTeamWorkspaceAudience(actor: ResolveTeamCommunicationAuthorizationInput, preset: string): Promise<TeamWorkspaceAudiencePreview> {
  await requireTeamCommunicationSend(actor);
  if (typeof preset !== "string" || !isTeamAudiencePreset(preset)) throw invalid();
  const accounts = new Set<string>();
  const guardians = new Set<string>();
  await resolveCommunicationRecipients({
    tenantId: actor.tenantId, senderActor: { userId: actor.userId }, audience: teamAudienceSpecForPreset(actor.teamId, preset),
    context: createTeamCommunicationContext(actor.teamId), channel: "IN_APP", category: "TEAM_OPERATIONAL", mode: "PREVIEW",
  }, { structuralExclusionSelectors: structuralExclusionForTeamAudiencePreset(actor.teamId, preset),
    previewRoutes: (userId, viaGuardian) => { accounts.add(userId); if (viaGuardian) guardians.add(userId); } });
  return { accounts: accounts.size, viaGuardian: guardians.size };
}

export async function publishTeamWorkspaceDraft(actor: ResolveTeamCommunicationAuthorizationInput, input: { id: string; revision: string; expectedAccounts: number }) {
  // Never weaken the acceptance draft-only policy. No dispatch, notifications or provider calls on STAGE.
  assertCommunicationPublicationAllowed();
  await requireTeamCommunicationSend(actor);
  if (!input || typeof input.id !== "string" || typeof input.revision !== "string" || !Number.isFinite(Date.parse(input.revision)) ||
      !Number.isSafeInteger(input.expectedAccounts) || input.expectedAccounts < 1) throw invalid();
  const row = await prisma.platformCommunication.findFirst({ where: { ...where(actor), id: input.id, updatedAt: new Date(input.revision) }, select });
  if (!row) throw invalid();
  const draft = map(row);
  if (!draft.bodyText.trim() || (draft.kind === "ALERT" && !draft.subject.trim())) throw new TeamCommunicationValidationError("Nachricht und bei Alarm der Titel sind erforderlich.");
  return publishTeamCommunication({ tenantId: actor.tenantId, teamId: actor.teamId, communicationId: draft.id,
    senderUserId: actor.userId, audiencePreset: draft.audiencePreset,
    expectedWorkspaceDraft: { revision: draft.revision, expectedAccounts: input.expectedAccounts } });
}
