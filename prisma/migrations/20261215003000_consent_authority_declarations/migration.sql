CREATE TABLE "PersonConsentAuthorityPolicyVersion" (
 "id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL,"locale" VARCHAR(35) NOT NULL,"wordingJson" JSONB NOT NULL,"wordingHash" VARCHAR(64) NOT NULL,
 "status" VARCHAR(16) NOT NULL DEFAULT 'DRAFT',"approvedByPersonId" TEXT,"approvedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AuthorityPolicy_status_check" CHECK ("status" IN ('DRAFT','APPROVED','RETIRED')),
 CONSTRAINT "AuthorityPolicy_hash_check" CHECK ("wordingHash" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "AuthorityPolicy_approval_check" CHECK (("status"='DRAFT' AND "approvedByPersonId" IS NULL AND "approvedAt" IS NULL) OR ("status" IN ('APPROVED','RETIRED') AND "approvedByPersonId" IS NOT NULL AND "approvedAt" IS NOT NULL)),
 CONSTRAINT "AuthorityPolicy_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AuthorityPolicy_approver_fkey" FOREIGN KEY ("tenantId","approvedByPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthorityPolicy_tenant_version_hash_key" ON "PersonConsentAuthorityPolicyVersion"("tenantId","id","wordingHash");
CREATE INDEX "AuthorityPolicy_tenant_status_created_idx" ON "PersonConsentAuthorityPolicyVersion"("tenantId","status","createdAt");
CREATE TRIGGER "AuthorityPolicy_guard" BEFORE INSERT OR UPDATE OR DELETE ON "PersonConsentAuthorityPolicyVersion" FOR EACH ROW EXECUTE FUNCTION sce_consent_template_guard();
CREATE TABLE "PersonConsentAuthorityDeclaration" (
 "id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL,"invitationId" TEXT NOT NULL,"mailboxChallengeId" TEXT NOT NULL,"mailboxVerifiedAt" TIMESTAMP(3) NOT NULL,
 "policyVersionId" TEXT NOT NULL,"policyWordingHash" VARCHAR(64) NOT NULL,"responseJson" JSONB NOT NULL,"assessmentJson" JSONB NOT NULL,"fingerprint" VARCHAR(64) NOT NULL,
 "outcome" VARCHAR(24) NOT NULL,"reviewReasonsJson" JSONB NOT NULL,"requestKey" VARCHAR(180) NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AuthorityDeclaration_hash_check" CHECK ("fingerprint" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "AuthorityDeclaration_state_check" CHECK ("outcome" IN ('ACCEPTED','REVIEW_REQUIRED','WAITING_REVIEW','DECLINED')),
 CONSTRAINT "AuthorityDeclaration_response_check" CHECK (jsonb_typeof("responseJson")='object' AND jsonb_typeof("assessmentJson")='object' AND jsonb_typeof("reviewReasonsJson")='array'),
 CONSTRAINT "AuthorityDeclaration_request_check" CHECK (length(trim("requestKey"))>0),
 CONSTRAINT "AuthorityDeclaration_time_check" CHECK ("mailboxVerifiedAt"<="createdAt"),
 CONSTRAINT "AuthorityDeclaration_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AuthorityDeclaration_invitation_fkey" FOREIGN KEY ("tenantId","invitationId") REFERENCES "PersonConsentInvitationLink"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AuthorityDeclaration_policy_fkey" FOREIGN KEY ("tenantId","policyVersionId","policyWordingHash") REFERENCES "PersonConsentAuthorityPolicyVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthorityDeclaration_tenant_id_key" ON "PersonConsentAuthorityDeclaration"("tenantId","id");
CREATE UNIQUE INDEX "AuthorityDeclaration_request_key" ON "PersonConsentAuthorityDeclaration"("tenantId","invitationId","requestKey");
CREATE INDEX "AuthorityDeclaration_invitation_created_idx" ON "PersonConsentAuthorityDeclaration"("tenantId","invitationId","createdAt");
CREATE TRIGGER "AuthorityDeclaration_append_only" BEFORE UPDATE OR DELETE ON "PersonConsentAuthorityDeclaration" FOR EACH ROW EXECUTE FUNCTION sce_consent_append_only();
CREATE FUNCTION sce_authority_declaration_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM "id" FROM "PersonConsentAuthorityPolicyVersion" WHERE "tenantId"=NEW."tenantId" AND "id"=NEW."policyVersionId" AND "wordingHash"=NEW."policyWordingHash" AND "status"='APPROVED' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Authority declaration policy unavailable'; END IF;
 -- Intentionally no permanent challenge FK: transient challenge rows may later be purged.
 -- The checked identity snapshot remains on the immutable declaration.
 PERFORM c."id" FROM "PersonConsentEmailChallenge" c JOIN "PersonConsentInvitationLink" i ON i."tenantId"=c."tenantId" AND i."id"=c."invitationId"
 WHERE c."tenantId"=NEW."tenantId" AND c."invitationId"=NEW."invitationId" AND c."id"=NEW."mailboxChallengeId"
 AND c."verifiedAt"=NEW."mailboxVerifiedAt" AND c."deliveryState"='SENT' AND c."invalidatedAt" IS NULL AND c."sessionExpiresAt">NEW."createdAt"
 AND i."revokedAt" IS NULL AND i."expiresAt">NEW."createdAt" FOR SHARE OF c,i;
 IF NOT FOUND THEN RAISE EXCEPTION 'Authority declaration mailbox unavailable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "AuthorityDeclaration_insert_guard" BEFORE INSERT ON "PersonConsentAuthorityDeclaration" FOR EACH ROW EXECUTE FUNCTION sce_authority_declaration_insert_guard();
CREATE TABLE "PersonConsentAuthorityReview" (
 "id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL,"declarationId" TEXT NOT NULL,"reviewerPersonId" TEXT NOT NULL,"sequence" INTEGER NOT NULL,
 "decision" VARCHAR(16) NOT NULL,"resolutionJson" JSONB NOT NULL,"reason" VARCHAR(2000) NOT NULL,"requestKey" VARCHAR(180) NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AuthorityReview_state_check" CHECK ("decision" IN ('APPROVED','REJECTED')),
 CONSTRAINT "AuthorityReview_resolution_check" CHECK (jsonb_typeof("resolutionJson")='object' AND COALESCE(jsonb_typeof("resolutionJson"->'authorityConfirmed')='boolean',false) AND COALESCE(jsonb_typeof("resolutionJson"->'objectionResolved')='boolean',false) AND COALESCE(jsonb_typeof("resolutionJson"->'subjectRightsSatisfied')='boolean',false)),
 CONSTRAINT "AuthorityReview_sequence_check" CHECK ("sequence">0),
 CONSTRAINT "AuthorityReview_reason_check" CHECK (length(trim("reason"))>0 AND length(trim("requestKey"))>0),
 CONSTRAINT "AuthorityReview_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AuthorityReview_declaration_fkey" FOREIGN KEY ("tenantId","declarationId") REFERENCES "PersonConsentAuthorityDeclaration"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AuthorityReview_reviewer_fkey" FOREIGN KEY ("tenantId","reviewerPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthorityReview_sequence_key" ON "PersonConsentAuthorityReview"("tenantId","declarationId","sequence");
CREATE UNIQUE INDEX "AuthorityReview_request_key" ON "PersonConsentAuthorityReview"("tenantId","declarationId","requestKey");
CREATE TRIGGER "AuthorityReview_append_only" BEFORE UPDATE OR DELETE ON "PersonConsentAuthorityReview" FOR EACH ROW EXECUTE FUNCTION sce_consent_append_only();

CREATE FUNCTION sce_authority_review_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original_state TEXT; reasons JSONB;
BEGIN
 SELECT "outcome","reviewReasonsJson" INTO original_state,reasons FROM "PersonConsentAuthorityDeclaration" WHERE "tenantId"=NEW."tenantId" AND "id"=NEW."declarationId" FOR SHARE;
 IF original_state IS NULL OR original_state NOT IN ('ACCEPTED','REVIEW_REQUIRED') THEN RAISE EXCEPTION 'Authority review unavailable'; END IF;
 IF NEW."decision"='APPROVED' AND ((NEW."resolutionJson"->>'authorityConfirmed') IS DISTINCT FROM 'true' OR
  (NEW."resolutionJson"->>'objectionResolved') IS DISTINCT FROM 'true' OR
  (NEW."resolutionJson"->>'subjectRightsSatisfied') IS DISTINCT FROM 'true')
 THEN RAISE EXCEPTION 'Authority review requires explicit resolution'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "AuthorityReview_insert_guard" BEFORE INSERT ON "PersonConsentAuthorityReview" FOR EACH ROW EXECUTE FUNCTION sce_authority_review_insert_guard();
