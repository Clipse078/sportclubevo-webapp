-- SCE sponsoring — internal comment thread anchor on sponsor organisations
ALTER TYPE "CommunicationTargetType" ADD VALUE IF NOT EXISTS 'SPONSOR_ORGANISATION';

-- In-app mention notifications for internal collaboration comments
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INTERNAL_COMMENT_MENTION';