/**
 * lib/communication/mention-notifications.ts
 *
 * COMM-01B+: In-app mention notifications after internal comment persistence.
 */

import type { CommunicationTargetType } from "@prisma/client";
import { emitInternalCommentMentionNotifications } from "@/lib/communication/internal-comment-mention-producer";

export type CommentMentionNotificationBatch = {
  tenantId: string;
  tenantKey: string;
  threadId: string;
  commentId: string;
  commentExcerpt: string;
  targetType: CommunicationTargetType;
  targetId: string;
  authorUserId: string;
  mentionedUserIds: string[];
};

export async function notifyCommentMentions(batches: CommentMentionNotificationBatch[]): Promise<void> {
  for (const batch of batches) {
    await emitInternalCommentMentionNotifications(batch);
  }
}