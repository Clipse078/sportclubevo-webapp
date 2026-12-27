ALTER TABLE "OrgUnit" ADD COLUMN "defaultMembershipCategoryId" TEXT;

ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_membership_default_owned_check"
  CHECK ("defaultMembershipCategoryId" IS NULL OR "tenantId" IS NOT NULL);

ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_tenantId_defaultMembershipCategoryId_fkey"
  FOREIGN KEY ("tenantId", "defaultMembershipCategoryId")
  REFERENCES "MembershipCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "OrgUnit_tenantId_membershipCategory_idx"
  ON "OrgUnit" ("tenantId", "defaultMembershipCategoryId");
