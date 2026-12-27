ALTER TABLE "TeamSeasonOrgUnit" ADD COLUMN "membershipCategoryOverrideId" TEXT;

ALTER TABLE "TeamSeasonOrgUnit" ADD CONSTRAINT "TeamSeasonOrgUnit_membership_category_fkey"
  FOREIGN KEY ("tenantId", "membershipCategoryOverrideId")
  REFERENCES "MembershipCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "TeamSeasonOrgUnit_membership_category_idx"
  ON "TeamSeasonOrgUnit" ("tenantId", "membershipCategoryOverrideId");
