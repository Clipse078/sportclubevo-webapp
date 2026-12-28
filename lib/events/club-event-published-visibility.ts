import type { Prisma } from "@prisma/client";
import { MEMBER_EVENT_REVIEW_STAGES, memberEventReviewStageWhere } from "./member-event-visibility";

/** Published club events exposed on member/public programme surfaces. */
export const CLUB_EVENT_PUBLISHED_REVIEW_STAGES = MEMBER_EVENT_REVIEW_STAGES;

export function clubEventPublishedVisibilityWhere(): Prisma.EventWhereInput {
  return {
    type: "OTHER",
    status: { not: "ARCHIVED" },
    ...memberEventReviewStageWhere(),
  };
}

export function clubEventManagementVisibilityWhere(
  includeWorkflow = true,
): Prisma.EventWhereInput {
  if (!includeWorkflow) {
    return clubEventPublishedVisibilityWhere();
  }
  return {
    type: "OTHER",
    status: { not: "ARCHIVED" },
    reviewStage: {
      in: ["DRAFT", "SUBMITTED", "APPROVED", "PUBLISHED", "REJECTED"],
    },
  };
}
