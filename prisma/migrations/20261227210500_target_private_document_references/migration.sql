-- Exact Workspace versions may be referenced from a goal inside the same tenant.
-- CreateTable
CREATE TABLE "TargetDocumentReference" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "workspaceDocumentVersionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TargetDocumentReference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TargetDocumentReference_tenantId_targetId_createdAt_id_idx" ON "TargetDocumentReference"("tenantId", "targetId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "TargetDocumentReference_tenantId_workspaceDocumentVersionId_idx" ON "TargetDocumentReference"("tenantId", "workspaceDocumentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "TargetDocumentReference_tenantId_targetId_workspaceDocument_key" ON "TargetDocumentReference"("tenantId", "targetId", "workspaceDocumentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "Target_tenantId_id_key" ON "Target"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceDocumentVersion_tenantId_id_key" ON "WorkspaceDocumentVersion"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "TargetDocumentReference" ADD CONSTRAINT "TargetDocumentReference_tenantId_targetId_fkey" FOREIGN KEY ("tenantId", "targetId") REFERENCES "Target"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TargetDocumentReference" ADD CONSTRAINT "TargetDocumentReference_tenantId_workspaceDocumentVersionI_fkey" FOREIGN KEY ("tenantId", "workspaceDocumentVersionId") REFERENCES "WorkspaceDocumentVersion"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

