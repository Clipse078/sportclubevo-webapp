import type { PlatformCommunicationStatus, Prisma } from "@prisma/client";

type ListFilter = {
  where: Prisma.PlatformCommunicationWhereInput;
  orderBy: Prisma.PlatformCommunicationOrderByWithRelationInput[];
};

export function mitteilungListFilter(tenantId: string, status: string | undefined, canSend: boolean): ListFilter | null {
  const scheduled = status === "SCHEDULED";
  const unscheduled = status === "UNSCHEDULED";
  if ((scheduled || unscheduled) && !canSend) return null;

  const draft = scheduled || unscheduled || status === "DRAFT";
  const requested: PlatformCommunicationStatus | undefined = draft ? "DRAFT"
    : status === "PUBLISHED" || status === "ARCHIVED" ? status : undefined;
  const visible: PlatformCommunicationStatus[] = canSend
    ? requested ? [requested] : ["PUBLISHED", "DRAFT", "ARCHIVED"]
    : requested && requested !== "DRAFT" ? [requested] : ["PUBLISHED", "ARCHIVED"];
  const active: Prisma.PlatformCommunicationPublicationScheduleWhereInput = {
    tenantId, status: { in: ["SCHEDULED", "PROCESSING"] },
  };

  return {
    where: {
      status: { in: visible },
      ...(scheduled ? { publicationSchedule: { is: active } } : {}),
      ...(unscheduled ? { AND: [{ OR: [{ publicationSchedule: null }, { publicationSchedule: { isNot: active } }] }] } : {}),
    },
    orderBy: scheduled
      ? [{ publicationSchedule: { scheduledAt: "asc" } }, { id: "asc" }]
      : [{ publishedAt: "desc" }, { createdAt: "desc" }, { id: "asc" }],
  };
}
