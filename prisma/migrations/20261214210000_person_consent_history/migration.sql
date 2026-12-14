-- Additive internal foundation; apply only through the approved deployment workflow.
CREATE TABLE "PersonConsentTemplateVersion" (
 "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "locale" VARCHAR(35) NOT NULL,
 "wordingJson" JSONB NOT NULL, "wordingHash" VARCHAR(64) NOT NULL,
 "status" VARCHAR(16) NOT NULL DEFAULT 'DRAFT', "approvedByPersonId" TEXT,
 "approvedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ConsentTemplate_status_check" CHECK ("status" IN ('DRAFT','APPROVED','RETIRED')),
 CONSTRAINT "ConsentTemplate_hash_check" CHECK ("wordingHash" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "ConsentTemplate_approval_check" CHECK (
  ("status" = 'DRAFT' AND "approvedByPersonId" IS NULL AND "approvedAt" IS NULL) OR
  ("status" IN ('APPROVED','RETIRED') AND "approvedByPersonId" IS NOT NULL AND "approvedAt" IS NOT NULL)),
 CONSTRAINT "ConsentTemplate_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentTemplate_approver_fkey" FOREIGN KEY ("tenantId","approvedByPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConsentTemplate_tenant_version_hash_key" ON "PersonConsentTemplateVersion"("tenantId","id","wordingHash");
CREATE INDEX "ConsentTemplate_tenant_status_created_idx" ON "PersonConsentTemplateVersion"("tenantId","status","createdAt");
CREATE TABLE "PersonConsentAuthorityEvidence" (
 "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "subjectPersonId" TEXT NOT NULL,
 "actorPersonId" TEXT NOT NULL, "templateVersionId" TEXT NOT NULL, "wordingHash" VARCHAR(64) NOT NULL,
 "authorityPolicyId" VARCHAR(180) NOT NULL, "verificationMethod" VARCHAR(80) NOT NULL,
 "verificationReferenceHash" VARCHAR(64) NOT NULL, "verifiedAt" TIMESTAMP(3) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ConsentAuthority_proof_check" CHECK (
  length(trim("authorityPolicyId")) > 0 AND length(trim("verificationMethod")) > 0
  AND "verificationReferenceHash" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "ConsentAuthority_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentAuthority_subject_fkey" FOREIGN KEY ("tenantId","subjectPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentAuthority_actor_fkey" FOREIGN KEY ("tenantId","actorPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentAuthority_template_fkey" FOREIGN KEY ("tenantId","templateVersionId","wordingHash") REFERENCES "PersonConsentTemplateVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConsentAuthority_subject_template_evidence_key" ON "PersonConsentAuthorityEvidence"("tenantId","subjectPersonId","templateVersionId","wordingHash","id");
CREATE INDEX "ConsentAuthority_tenant_subject_created_idx" ON "PersonConsentAuthorityEvidence"("tenantId","subjectPersonId","createdAt");
CREATE TABLE "PersonConsentDecision" (
 "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "personId" TEXT NOT NULL,
 "category" VARCHAR(40) NOT NULL, "sequence" INTEGER NOT NULL,
 "templateVersionId" TEXT NOT NULL, "wordingHash" VARCHAR(64) NOT NULL,
 "authorityEvidenceId" TEXT NOT NULL, "decision" VARCHAR(16) NOT NULL,
 "requestKey" VARCHAR(180) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ConsentDecision_category_check" CHECK ("category" IN ('WEBSITE_GROUP_PHOTOS','WEBSITE_INDIVIDUAL_PHOTOS','SOCIAL_GROUP_PHOTOS','SOCIAL_INDIVIDUAL_PHOTOS','VIDEO_PUBLICATION','NAME_PUBLICATION','INTERNAL_PUBLICATIONS','PRINT_PUBLICATIONS','SPONSOR_ADVERTISING')),
 CONSTRAINT "ConsentDecision_state_check" CHECK ("decision" IN ('GRANTED','DENIED','WITHDRAWN')),
 CONSTRAINT "ConsentDecision_sequence_check" CHECK ("sequence" > 0),
 CONSTRAINT "ConsentDecision_request_check" CHECK (length(trim("requestKey")) > 0),
 CONSTRAINT "ConsentDecision_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentDecision_person_fkey" FOREIGN KEY ("tenantId","personId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentDecision_template_fkey" FOREIGN KEY ("tenantId","templateVersionId","wordingHash") REFERENCES "PersonConsentTemplateVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentDecision_authority_fkey" FOREIGN KEY ("tenantId","personId","templateVersionId","wordingHash","authorityEvidenceId") REFERENCES "PersonConsentAuthorityEvidence"("tenantId","subjectPersonId","templateVersionId","wordingHash","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConsentDecision_subject_category_sequence_key" ON "PersonConsentDecision"("tenantId","personId","category","sequence");
CREATE UNIQUE INDEX "ConsentDecision_subject_category_request_key" ON "PersonConsentDecision"("tenantId","personId","category","requestKey");

-- Templates are inserted as drafts; wording is immutable even before approval.
CREATE FUNCTION sce_consent_template_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Consent template history cannot be deleted'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW."status" <> 'DRAFT' THEN RAISE EXCEPTION 'Consent template must begin as draft'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW."id",NEW."tenantId",NEW."locale",NEW."wordingJson",NEW."wordingHash",NEW."createdAt")
  IS DISTINCT FROM ROW(OLD."id",OLD."tenantId",OLD."locale",OLD."wordingJson",OLD."wordingHash",OLD."createdAt")
 THEN RAISE EXCEPTION 'Consent template wording is immutable'; END IF;
 IF NOT ((OLD."status"='DRAFT' AND NEW."status"='APPROVED') OR
  (OLD."status"='APPROVED' AND NEW."status"='RETIRED' AND
   NEW."approvedByPersonId" IS NOT DISTINCT FROM OLD."approvedByPersonId" AND NEW."approvedAt" IS NOT DISTINCT FROM OLD."approvedAt"))
 THEN RAISE EXCEPTION 'Invalid consent template transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "ConsentTemplate_guard" BEFORE INSERT OR UPDATE OR DELETE ON "PersonConsentTemplateVersion" FOR EACH ROW EXECUTE FUNCTION sce_consent_template_guard();

CREATE FUNCTION sce_consent_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Consent evidence and decision history are append-only'; END $$;
CREATE TRIGGER "ConsentAuthority_append_only" BEFORE UPDATE OR DELETE ON "PersonConsentAuthorityEvidence" FOR EACH ROW EXECUTE FUNCTION sce_consent_append_only();
CREATE TRIGGER "ConsentDecision_append_only" BEFORE UPDATE OR DELETE ON "PersonConsentDecision" FOR EACH ROW EXECUTE FUNCTION sce_consent_append_only();

CREATE FUNCTION sce_consent_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE template_status TEXT;
BEGIN
 SELECT "status" INTO template_status FROM "PersonConsentTemplateVersion"
 WHERE "tenantId"=NEW."tenantId" AND "id"=NEW."templateVersionId" AND "wordingHash"=NEW."wordingHash" FOR SHARE;
 IF template_status IS NULL THEN RAISE EXCEPTION 'Consent template binding missing'; END IF;
 IF TG_TABLE_NAME='PersonConsentAuthorityEvidence' AND template_status <> 'APPROVED'
 THEN RAISE EXCEPTION 'Authority verification requires approved wording'; END IF;
 IF TG_TABLE_NAME='PersonConsentDecision' THEN
  IF NEW."decision" <> 'WITHDRAWN' AND template_status <> 'APPROVED'
  THEN RAISE EXCEPTION 'Consent decision requires approved wording'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "ConsentAuthority_insert_guard" BEFORE INSERT ON "PersonConsentAuthorityEvidence" FOR EACH ROW EXECUTE FUNCTION sce_consent_insert_guard();
CREATE TRIGGER "ConsentDecision_insert_guard" BEFORE INSERT ON "PersonConsentDecision" FOR EACH ROW EXECUTE FUNCTION sce_consent_insert_guard();
