import type { NotificationType } from "@prisma/client";

export function buildTaskAssignedDedupKey(input: {
  taskId: string;
  recipientUserId: string;
  assignedAtMs: number;
}): string {
  return `TASK_ASSIGNED:${input.taskId}:${input.recipientUserId}:${input.assignedAtMs}`;
}

export function buildSubtaskAssignedDedupKey(input: {
  taskId: string;
  recipientUserId: string;
  assignedAtMs: number;
}): string {
  return `SUBTASK_ASSIGNED:${input.taskId}:${input.recipientUserId}:${input.assignedAtMs}`;
}

export function buildTaskDueSoonDedupKey(input: {
  taskId: string;
  recipientUserId: string;
  dueAtIso: string;
}): string {
  return `TASK_DUE_SOON:${input.taskId}:${input.recipientUserId}:${input.dueAtIso}`;
}

export function buildTaskReminderDedupKey(input: {
  taskId: string;
  recipientUserId: string;
  stage: 1 | 2;
  reminderAtIso: string;
}): string {
  return `task-reminder:${input.taskId}:${input.recipientUserId}:${input.stage}:${input.reminderAtIso}`;
}

export function buildTaskOverdueDedupKey(input: {
  taskId: string;
  recipientUserId: string;
  dueAtIso: string;
}): string {
  return `TASK_OVERDUE:${input.taskId}:${input.recipientUserId}:${input.dueAtIso}`;
}

export function buildTaskDeadlineChangedDedupKey(input: {
  taskId: string;
  recipientUserId: string;
  dueAtIso: string | "REMOVED";
  changedAtMs: number;
}): string {
  return `TASK_DEADLINE_CHANGED:${input.taskId}:${input.recipientUserId}:${input.dueAtIso}:${input.changedAtMs}`;
}

export {
  taskCreateFromContextHref,
  taskCreateHref,
  taskSeriesCreateHref,
  taskSeriesHref,
  taskWorkspaceCommentHref,
  taskWorkspaceHref,
} from "@/lib/tasks/task-navigation";

export function buildTaskMentionDedupKey(input: {
  commentId: string;
  recipientUserId: string;
}): string {
  return `TASK_MENTION:${input.commentId}:${input.recipientUserId}`;
}

export function buildInternalCommentMentionDedupKey(input: {
  commentId: string;
  recipientUserId: string;
}): string {
  return `INTERNAL_COMMENT_MENTION:${input.commentId}:${input.recipientUserId}`;
}

export function internalCommentTargetHref(
  targetType: import("@prisma/client").CommunicationTargetType,
  targetId: string,
): string {
  if (targetType === "PERSON") return `/dashboard/persons/${encodeURIComponent(targetId)}?tab=uebersicht#interne-kommentare`;
  if (targetType === "SPONSOR_ORGANISATION") {
    return `/dashboard/sponsoring/${encodeURIComponent(targetId)}`;
  }
  return "/dashboard";
}

export function buildMeldungMentionDedupKey(input: {
  messageId: string;
  recipientUserId: string;
}): string {
  return `MELDUNG_MENTION:${input.messageId}:${input.recipientUserId}`;
}

export function buildTenantDocMentionDedupKey(input: {
  publishedVersionId: string;
  recipientUserId: string;
}): string {
  return `TENANT_DOCUMENTATION_MENTION:${input.publishedVersionId}:${input.recipientUserId}`;
}

export { tenantDocumentationPageHref } from "@/lib/tenant-documentation/navigation";

export function meldungHandlerDetailHref(tenantKey: string, meldungId: string): string {
  return `/tenant/${encodeURIComponent(tenantKey)}/cockpit/meldungen/${encodeURIComponent(meldungId)}`;
}

export function buildTaskCommentDedupKey(input: {
  commentId: string;
  recipientUserId: string;
}): string {
  return `TASK_COMMENT:${input.commentId}:${input.recipientUserId}`;
}

export function participationPersonalInboxHref(): string {
  return "/dashboard/aufgaben?bereich=meine";
}

export function requirementPersonalInboxHref(): string {
  return "/dashboard/aufgaben?bereich=meine";
}

/** Deep link to personal Requirement execution for one recipient. */
export function requirementPersonalExecutionHref(recipientId: string): string {
  return `/dashboard/aufgaben/anforderung/${encodeURIComponent(recipientId)}`;
}

export function buildRequirementAssignedDedupKey(input: {
  recipientId: string;
  recipientUserId: string;
}): string {
  return `REQUIREMENT_ASSIGNED:${input.recipientId}:${input.recipientUserId}`;
}

export function buildRequirementReminderDedupKey(input: {
  recipientId: string;
  recipientUserId: string;
  dueAtIso: string;
}): string {
  return `REQUIREMENT_REMINDER:${input.recipientId}:${input.recipientUserId}:${input.dueAtIso}`;
}

export function buildRequirementOverdueDedupKey(input: {
  recipientId: string;
  recipientUserId: string;
  dueAtIso: string;
}): string {
  return `REQUIREMENT_OVERDUE:${input.recipientId}:${input.recipientUserId}:${input.dueAtIso}`;
}

export function buildRequirementChangedDedupKey(input: {
  recipientId: string;
  recipientUserId: string;
  changeToken: string;
}): string {
  return `REQUIREMENT_CHANGED:${input.recipientId}:${input.recipientUserId}:${input.changeToken}`;
}

export function buildRequirementCancelledDedupKey(input: {
  recipientId: string;
  recipientUserId: string;
}): string {
  return `REQUIREMENT_CANCELLED:${input.recipientId}:${input.recipientUserId}`;
}

export function buildParticipationReminderDedupKey(input: {
  tenantId: string;
  personId: string;
  kind: string;
  entityId: string;
  recipientUserId: string;
  stage: 1 | 2;
  reminderAtIso: string;
}): string {
  return `participation-reminder:${input.tenantId}:${input.personId}:${input.kind}:${input.entityId}:${input.recipientUserId}:${input.stage}:${input.reminderAtIso}`;
}

export function buildParticipationOverdueDedupKey(input: {
  tenantId: string;
  personId: string;
  kind: string;
  entityId: string;
  recipientUserId: string;
  dueAtIso: string;
}): string {
  return `participation-overdue:${input.tenantId}:${input.personId}:${input.kind}:${input.entityId}:${input.recipientUserId}:${input.dueAtIso}`;
}

export function buildPlayerReleaseTargetedAwarenessDedupKey(input: {
  sourceTeamSeasonId: string;
  targetTeamSeasonId: string;
  recipientUserId: string;
  aggregationBucket: string;
  targetEventId?: string | null;
}): string {
  const activityPart = input.targetEventId?.trim()
    ? `:event:${input.targetEventId.trim()}`
    : "";
  return `PLAYER_RELEASE_TARGETED:${input.sourceTeamSeasonId}:${input.targetTeamSeasonId}${activityPart}:${input.recipientUserId}:${input.aggregationBucket}`;
}

export function notificationTypeCategory(
  type: NotificationType,
): "TASK" | "PARTICIPATION" | "REQUIREMENT" | "COMMUNICATION" | "MATCH_SQUAD" {
  if (type === "PARTICIPATION_REMINDER" || type === "PARTICIPATION_OVERDUE") {
    return "PARTICIPATION";
  }
  if (
    type === "TEAM_COMMUNICATION_PUBLISHED" ||
    type === "TEAM_ANNOUNCEMENT_PUBLISHED" ||
    type === "TEAM_ALERT_PUBLISHED" ||
    type === "CLUB_COMMUNICATION_PUBLISHED" ||
    type === "CLUB_ANNOUNCEMENT_PUBLISHED" ||
    type === "CLUB_ALERT_PUBLISHED" ||
    type === "CLUB_CAMPAIGN_PUBLISHED" ||
    type === "SPONSOR_INVOICE_WORKFLOW" ||
    type === "SPONSOR_CONTRACT_EXPIRY" ||
    type === "INTERNAL_COMMENT_MENTION" ||
    type === "MELDUNG_MENTION" ||
    type === "TENANT_DOCUMENTATION_MENTION"
  ) {
    return "COMMUNICATION";
  }
  if (
    type === "REQUIREMENT_ASSIGNED" ||
    type === "REQUIREMENT_REMINDER" ||
    type === "REQUIREMENT_OVERDUE" ||
    type === "REQUIREMENT_CHANGED" ||
    type === "REQUIREMENT_CANCELLED"
  ) {
    return "REQUIREMENT";
  }
  if (type === "PLAYER_RELEASE_TARGETED" || type === "PLAYER_RELEASE_ASSIGNED") {
    return "MATCH_SQUAD";
  }
  return "TASK";
}

/** Idempotent assignment notification per recipient + assignment member row. */
export function buildPlayerReleaseAssignmentDedupKey(input: {
  matchSquadMemberId: string;
  recipientUserId: string;
  purpose: "PLAYER_GUARDIAN" | "SOURCE_TRAINER";
}): string {
  return `PLAYER_RELEASE_ASSIGNED:${input.matchSquadMemberId}:${input.purpose}:${input.recipientUserId}`;
}
