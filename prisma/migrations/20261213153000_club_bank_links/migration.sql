CREATE TABLE "ClubBankLink" (
"id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "actorId" TEXT NOT NULL, "provider" TEXT NOT NULL, "bank" TEXT NOT NULL, "permission" TEXT NOT NULL, "state" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "syncedAt" TIMESTAMP(3), "attemptedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "ClubBankLink_tenantId_provider_actorId_key" ON "ClubBankLink" ("tenantId","provider","actorId");
CREATE UNIQUE INDEX "ClubBankLink_tenantId_id_key" ON "ClubBankLink" ("tenantId","id");
CREATE TABLE "ClubBankStatement" (
"tenantId" TEXT NOT NULL, "linkId" TEXT NOT NULL, "digest" TEXT NOT NULL, "account" TEXT NOT NULL, "suffix" TEXT NOT NULL, "asOf" TEXT NOT NULL, "balance" BIGINT, "applied" INTEGER NOT NULL, "exceptions" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
PRIMARY KEY ("tenantId","linkId","digest","account"),
CONSTRAINT "ClubBankStatement_tenantId_linkId_fkey" FOREIGN KEY ("tenantId","linkId") REFERENCES "ClubBankLink"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClubBankStatement_tenantId_linkId_account_asOf_idx" ON "ClubBankStatement" ("tenantId","linkId","account","asOf");
