import type { Prisma, ReviewWorkflowStage } from "@prisma/client";

/** Review state is independent of any individual publication-channel flag or import source. */
export const MEMBER_EVENT_REVIEW_STAGES = ["APPROVED", "PUBLISHED"] as const;

export function memberEventReviewStageWhere(): Pick<Prisma.EventWhereInput, "reviewStage"> {
  return { reviewStage: { in: [...MEMBER_EVENT_REVIEW_STAGES] } };
}

export function isMemberEventReviewStage(stage: ReviewWorkflowStage): boolean {
  return MEMBER_EVENT_REVIEW_STAGES.some((published) => published === stage);
}

/** Actionable member/guardian events, not the staff planning or historical programme view. */
export function scheduledMemberEventWhere(): Pick<Prisma.EventWhereInput, "status" | "reviewStage"> {
  return { status: "SCHEDULED", ...memberEventReviewStageWhere() };
}
