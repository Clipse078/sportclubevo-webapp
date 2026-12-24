-- Only explicitly supplied nationality. No address-derived defaults.
ALTER TABLE "Person" ADD COLUMN IF NOT EXISTS "nationality" VARCHAR(80);
