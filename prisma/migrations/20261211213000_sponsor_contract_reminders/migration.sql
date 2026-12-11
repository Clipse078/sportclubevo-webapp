ALTER TYPE "NotificationType" ADD VALUE 'SPONSOR_CONTRACT_EXPIRY';

ALTER TABLE "SponsorContract"
  ADD COLUMN "reminderMonthsBefore" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "reminderPersonIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "remindersEligibleFrom" DATE;
