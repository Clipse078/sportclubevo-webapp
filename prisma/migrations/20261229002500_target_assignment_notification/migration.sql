-- Additive only. No delivery is triggered by this migration.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TARGET_ASSIGNED';
