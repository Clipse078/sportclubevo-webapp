-- Additive, tenant-scoped flexible membership taxonomy.
-- Existing records intentionally retain their legacy classifications and dates.
CREATE TABLE "MembershipCategory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "colorHex" TEXT NOT NULL,
    "legacyType" "PersonMembershipType" NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MembershipCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MembershipCategory_colorHex_check" CHECK ("colorHex" ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT "MembershipCategory_name_check" CHECK (length(trim("name")) BETWEEN 1 AND 80 AND length(trim("normalizedName")) BETWEEN 1 AND 160)
);
CREATE UNIQUE INDEX "MembershipCategory_tenantId_id_key" ON "MembershipCategory"("tenantId", "id");
CREATE UNIQUE INDEX "MembershipCategory_tenantId_id_legacyType_key" ON "MembershipCategory"("tenantId", "id", "legacyType");
CREATE UNIQUE INDEX "MembershipCategory_tenantId_normalizedName_key" ON "MembershipCategory"("tenantId", "normalizedName");
CREATE INDEX "MembershipCategory_tenantId_archivedAt_idx" ON "MembershipCategory"("tenantId", "archivedAt");
ALTER TABLE "MembershipCategory" ADD CONSTRAINT "MembershipCategory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PersonMembership" ADD COLUMN "categoryId" TEXT;
CREATE INDEX "PersonMembership_tenantId_categoryId_idx" ON "PersonMembership"("tenantId", "categoryId");
ALTER TABLE "PersonMembership" ADD CONSTRAINT "PersonMembership_tenantId_categoryId_membershipType_fkey" FOREIGN KEY ("tenantId", "categoryId", "membershipType") REFERENCES "MembershipCategory"("tenantId", "id", "legacyType") ON DELETE RESTRICT ON UPDATE RESTRICT;
