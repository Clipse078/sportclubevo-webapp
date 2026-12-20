-- Record exact current contacts-only review provenance; never backfill archived contacts.
CREATE UNIQUE INDEX "ClubcornerImportRun_tenant_id_key" ON "ClubcornerImportRun"("tenantId", "id");
CREATE UNIQUE INDEX "PersonImportContactSnapshot_tenant_person_id_key" ON "PersonImportContactSnapshot"("tenantId", "personId", "id");

CREATE TABLE "ClubcornerContactReviewSnapshot" (
 "tenantId" TEXT NOT NULL,
 "importRunId" TEXT NOT NULL,
 "personId" TEXT NOT NULL,
 "snapshotId" TEXT NOT NULL,
 CONSTRAINT "ClubcornerContactReviewSnapshot_pkey" PRIMARY KEY ("tenantId", "importRunId", "personId", "snapshotId"),
 CONSTRAINT "ClubcornerContactReviewSnapshot_tenantId_importRunId_fkey" FOREIGN KEY ("tenantId", "importRunId") REFERENCES "ClubcornerImportRun"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ClubcornerContactReviewSnapshot_snapshot_fkey" FOREIGN KEY ("tenantId", "personId", "snapshotId") REFERENCES "PersonImportContactSnapshot"("tenantId", "personId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClubcornerContactReviewSnapshot_snapshot_idx" ON "ClubcornerContactReviewSnapshot"("tenantId", "personId", "snapshotId");
