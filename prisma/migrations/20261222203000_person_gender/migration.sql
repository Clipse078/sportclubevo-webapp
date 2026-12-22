-- Additive, nullable person metadata. No backfill or inference.
ALTER TABLE "Person" ADD COLUMN IF NOT EXISTS "gender" VARCHAR(80);
