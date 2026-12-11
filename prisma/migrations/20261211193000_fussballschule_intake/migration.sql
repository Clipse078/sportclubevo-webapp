ALTER TYPE "RegistrationType" ADD VALUE 'FUSSBALLSCHULE';

ALTER TABLE "Registration" ADD COLUMN "intakeKey" TEXT;

CREATE UNIQUE INDEX "Registration_tenantId_intakeKey_key"
  ON "Registration"("tenantId", "intakeKey");
