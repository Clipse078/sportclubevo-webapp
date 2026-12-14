ALTER TABLE "ClubcornerImportRun" ADD COLUMN "summaryJson" JSONB;
CREATE TABLE "PersonImportContactSnapshot" (
 "id" TEXT NOT NULL,
 "tenantId" TEXT NOT NULL,
 "personId" TEXT NOT NULL,
 "source" VARCHAR(80) NOT NULL,
 "externalPersonId" VARCHAR(180) NOT NULL,
 "sourceRecordKind" TEXT,
 "fingerprint" VARCHAR(64) NOT NULL,
 "contactJson" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PersonImportContactSnapshot_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "PersonImportContactSnapshot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "PersonImportContactSnapshot_tenantId_personId_fkey" FOREIGN KEY ("tenantId","personId") REFERENCES "Person"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PersonImportContactSnapshot_source_fingerprint_key" ON "PersonImportContactSnapshot"("tenantId","source","externalPersonId","fingerprint");
CREATE INDEX "PersonImportContactSnapshot_tenantId_personId_createdAt_idx" ON "PersonImportContactSnapshot"("tenantId","personId","createdAt");
