ALTER TABLE "PersonConsentAuthorityEvidence" ADD COLUMN "declarationId" TEXT, ADD COLUMN "authorityReviewId" TEXT;
CREATE UNIQUE INDEX "AuthorityReview_tenant_id_key" ON "PersonConsentAuthorityReview"("tenantId","id");
ALTER TABLE "PersonConsentAuthorityEvidence" ADD CONSTRAINT "ConsentAuthority_declaration_fkey" FOREIGN KEY ("tenantId","declarationId") REFERENCES "PersonConsentAuthorityDeclaration"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PersonConsentAuthorityEvidence" ADD CONSTRAINT "ConsentAuthority_review_fkey" FOREIGN KEY ("tenantId","authorityReviewId") REFERENCES "PersonConsentAuthorityReview"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PersonConsentAuthorityEvidence" DROP CONSTRAINT "ConsentAuthority_validity_check";
ALTER TABLE "PersonConsentAuthorityEvidence" ADD CONSTRAINT "ConsentAuthority_validity_check" CHECK (
 ("verifiedByPersonId" IS NULL AND "validUntil" IS NULL AND "declarationId" IS NULL AND "authorityReviewId" IS NULL) OR
 ("validUntil" IS NOT NULL AND "validUntil">"verifiedAt" AND "validUntil"<="verifiedAt"+INTERVAL '15 minutes' AND
  (("verifiedByPersonId" IS NOT NULL AND "declarationId" IS NULL AND "authorityReviewId" IS NULL) OR
   ("verifiedByPersonId" IS NULL AND "declarationId" IS NOT NULL)))
);
CREATE FUNCTION sce_consent_declaration_proof_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state TEXT; policy_state TEXT; review_state TEXT;
BEGIN
 IF NEW."declarationId" IS NULL THEN RETURN NEW; END IF;
 SELECT d."outcome",p."status" INTO state,policy_state FROM "PersonConsentAuthorityDeclaration" d
 JOIN "PersonConsentInvitationLink" i ON i."tenantId"=d."tenantId" AND i."id"=d."invitationId"
 JOIN "PersonConsentAuthorityPolicyVersion" p ON p."tenantId"=d."tenantId" AND p."id"=d."policyVersionId" AND p."wordingHash"=d."policyWordingHash"
 WHERE d."tenantId"=NEW."tenantId" AND d."id"=NEW."declarationId" AND i."subjectPersonId"=NEW."subjectPersonId" AND i."responderPersonId"=NEW."actorPersonId"
 AND i."templateVersionId"=NEW."templateVersionId" AND i."wordingHash"=NEW."wordingHash" AND p."id"=NEW."authorityPolicyId";
 IF state IS NULL OR policy_state<>'APPROVED' THEN RAISE EXCEPTION 'Declaration proof scope unavailable'; END IF;
 IF NEW."authorityReviewId" IS NULL THEN
  IF state<>'ACCEPTED' THEN RAISE EXCEPTION 'Declaration requires review'; END IF;
 ELSE
  SELECT "decision" INTO review_state FROM "PersonConsentAuthorityReview" WHERE "tenantId"=NEW."tenantId" AND "id"=NEW."authorityReviewId" AND "declarationId"=NEW."declarationId";
  IF review_state IS DISTINCT FROM 'APPROVED' THEN RAISE EXCEPTION 'Declaration review unavailable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "ConsentAuthority_declaration_guard" BEFORE INSERT ON "PersonConsentAuthorityEvidence" FOR EACH ROW EXECUTE FUNCTION sce_consent_declaration_proof_guard();
CREATE TABLE "PersonConsentReceipt" (
 "id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL,"personId" TEXT NOT NULL,"templateVersionId" TEXT NOT NULL,"wordingHash" VARCHAR(64) NOT NULL,
 "authorityEvidenceId" TEXT NOT NULL,"requestKey" VARCHAR(180) NOT NULL,"envelopeJson" JSONB NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ConsentReceipt_request_check" CHECK (length(trim("requestKey"))>0 AND jsonb_typeof("envelopeJson")='object'),
 CONSTRAINT "ConsentReceipt_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentReceipt_person_fkey" FOREIGN KEY ("tenantId","personId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentReceipt_template_fkey" FOREIGN KEY ("tenantId","templateVersionId","wordingHash") REFERENCES "PersonConsentTemplateVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentReceipt_authority_fkey" FOREIGN KEY ("tenantId","personId","templateVersionId","wordingHash","authorityEvidenceId") REFERENCES "PersonConsentAuthorityEvidence"("tenantId","subjectPersonId","templateVersionId","wordingHash","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ConsentReceipt_subject_request_key" ON "PersonConsentReceipt"("tenantId","personId","requestKey");
CREATE UNIQUE INDEX "ConsentReceipt_subject_id_key" ON "PersonConsentReceipt"("tenantId","personId","id");
CREATE TRIGGER "ConsentReceipt_append_only" BEFORE UPDATE OR DELETE ON "PersonConsentReceipt" FOR EACH ROW EXECUTE FUNCTION sce_consent_append_only();
CREATE TABLE "PersonConsentReceiptAudit" (
 "receiptId" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL,"subjectPersonId" TEXT NOT NULL,"ciphertextJson" JSONB NOT NULL,"retainUntil" TIMESTAMP(3) NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ConsentReceiptAudit_retention_check" CHECK ("retainUntil">"createdAt"),
 CONSTRAINT "ConsentReceiptAudit_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentReceiptAudit_receipt_fkey" FOREIGN KEY ("tenantId","subjectPersonId","receiptId") REFERENCES "PersonConsentReceipt"("tenantId","personId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ConsentReceiptAudit_retention_idx" ON "PersonConsentReceiptAudit"("retainUntil");
CREATE FUNCTION sce_consent_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND OLD."retainUntil"<=clock_timestamp() THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Consent audit metadata immutable until retention expires';
END $$;
CREATE TRIGGER "ConsentReceiptAudit_guard" BEFORE UPDATE OR DELETE ON "PersonConsentReceiptAudit" FOR EACH ROW EXECUTE FUNCTION sce_consent_audit_guard();
