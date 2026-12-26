import { isPublicationPurpose, type PublicationPurpose } from "@/lib/communication/preferences/publication-purpose";

/**
 * SCE-COMM-12 — campaign channel/scheduling seams (transport-independent).
 */

export const CAMPAIGN_ORCHESTRATION_SCHEMA_VERSION = 1 as const;

export type CampaignChannelIntent = {
  inApp: boolean;
  push: boolean;
  /** SCE-COMM-14 outbound email channel intent. */
  email: boolean;
};

export type CampaignSchedulingIntent = {
  mode: "IMMEDIATE" | "SCHEDULED";
  scheduledAt?: string | null;
  timezone?: string | null;
};

export type CampaignOrchestrationMeta = {
  schemaVersion: typeof CAMPAIGN_ORCHESTRATION_SCHEMA_VERSION;
  channels: CampaignChannelIntent;
  scheduling: CampaignSchedulingIntent;
  purpose?: PublicationPurpose;
  /** SCE-COMM-EVO-08 — optional explicit tenant sender identity for email channel. */
  emailSenderIdentityId?: string | null;
};

export function defaultCampaignOrchestrationMeta(): CampaignOrchestrationMeta {
  return {
    schemaVersion: CAMPAIGN_ORCHESTRATION_SCHEMA_VERSION,
    channels: {
      inApp: true,
      push: true,
      email: true,
    },
    scheduling: {
      mode: "IMMEDIATE",
      scheduledAt: null,
    },
  };
}

export function parseCampaignOrchestrationMeta(
  value: unknown,
): CampaignOrchestrationMeta | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== CAMPAIGN_ORCHESTRATION_SCHEMA_VERSION) return null;
  if (Object.hasOwn(record, "purpose") && !isPublicationPurpose(record.purpose)) return null;
  const channels = record.channels;
  if (!channels || typeof channels !== "object") return null;
  const channelRecord = channels as Record<string, unknown>;
  const emailRaw = channelRecord.email;
  const email =
    emailRaw === true ||
    emailRaw === false
      ? emailRaw
      : emailRaw === "NOT_IMPLEMENTED"
        ? false
        : true;
  const emailSenderIdentityId =
    typeof record.emailSenderIdentityId === "string" && record.emailSenderIdentityId.trim()
      ? record.emailSenderIdentityId.trim()
      : undefined;

  return {
    schemaVersion: CAMPAIGN_ORCHESTRATION_SCHEMA_VERSION,
    channels: {
      inApp: channelRecord.inApp === true,
      push: channelRecord.push === true,
      email,
    },
    scheduling:
      record.scheduling && typeof record.scheduling === "object"
        ? (record.scheduling as CampaignOrchestrationMeta["scheduling"])
        : { mode: "IMMEDIATE", scheduledAt: null, timezone: null },
    ...(emailSenderIdentityId ? { emailSenderIdentityId } : {}),
    ...(isPublicationPurpose(record.purpose) ? { purpose: record.purpose } : {}),
  };
}

export function schedulingIntentFromPublicationSchedule(input: {
  scheduledAt: Date;
  timezone: string;
}): CampaignSchedulingIntent {
  return {
    mode: "SCHEDULED",
    scheduledAt: input.scheduledAt.toISOString(),
    timezone: input.timezone,
  };
}

export function formatCampaignChannelSummary(
  orchestration: CampaignOrchestrationMeta | null | undefined,
): string {
  if (!orchestration) return "In-App, Push, E-Mail";
  const parts: string[] = [];
  if (orchestration.channels.inApp) parts.push("In-App");
  if (orchestration.channels.push) parts.push("Push");
  if (orchestration.channels.email) parts.push("E-Mail");
  return parts.length > 0 ? parts.join(", ") : "Kein Kanal";
}
