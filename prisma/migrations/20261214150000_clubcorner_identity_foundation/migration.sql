-- Additive identity foundation; isolated test verification precedes release.
CREATE UNIQUE INDEX "Person_tenantId_id_key" ON "Person"("tenantId", "id");
CREATE TABLE "PersonExternalIdentity" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "personId" TEXT NOT NULL,
  "source" VARCHAR(40) NOT NULL,
  "externalPersonId" VARCHAR(180) NOT NULL,
  "passNumber" VARCHAR(180),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PersonExternalIdentity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PersonExternalIdentity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PersonExternalIdentity_tenantId_personId_fkey" FOREIGN KEY ("tenantId","personId") REFERENCES "Person"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PersonExternalIdentity_tenantId_source_externalPersonId_key" ON "PersonExternalIdentity"("tenantId","source","externalPersonId");
CREATE UNIQUE INDEX "PersonExternalIdentity_tenantId_source_passNumber_key" ON "PersonExternalIdentity"("tenantId","source","passNumber");
CREATE UNIQUE INDEX "PersonExternalIdentity_tenantId_source_personId_key" ON "PersonExternalIdentity"("tenantId","source","personId");
CREATE TABLE "ClubcornerImportRun" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "source" VARCHAR(40) NOT NULL,
  "fingerprint" VARCHAR(64) NOT NULL,
  "reviewDigest" VARCHAR(64) NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "createdCount" INTEGER NOT NULL,
  "matchedCount" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClubcornerImportRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClubcornerImportRun_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ClubcornerImportRun_tenantId_source_fingerprint_key" ON "ClubcornerImportRun"("tenantId","source","fingerprint");
CREATE INDEX "ClubcornerImportRun_tenantId_createdAt_idx" ON "ClubcornerImportRun"("tenantId","createdAt");
