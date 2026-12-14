-- An invitation locates a consent workflow; it never verifies a guardian or grants consent.
CREATE TABLE "PersonConsentInvitationLink" (
 "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "subjectPersonId" TEXT NOT NULL,
 "responderPersonId" TEXT NOT NULL, "issuedByPersonId" TEXT NOT NULL,
 "templateVersionId" TEXT NOT NULL, "wordingHash" VARCHAR(64) NOT NULL,
 "tokenHash" VARCHAR(64) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3),
 CONSTRAINT "ConsentInvitation_hash_check" CHECK ("tokenHash" ~ '^[a-f0-9]{64}$' AND "wordingHash" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "ConsentInvitation_expiry_check" CHECK ("expiresAt" > "createdAt" AND "expiresAt" <= "createdAt" + INTERVAL '7 days'),
 CONSTRAINT "ConsentInvitation_revocation_check" CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt"),
 CONSTRAINT "ConsentInvitation_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentInvitation_subject_fkey" FOREIGN KEY ("tenantId","subjectPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentInvitation_responder_fkey" FOREIGN KEY ("tenantId","responderPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentInvitation_issuer_fkey" FOREIGN KEY ("tenantId","issuedByPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentInvitation_template_fkey" FOREIGN KEY ("tenantId","templateVersionId","wordingHash") REFERENCES "PersonConsentTemplateVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PersonConsentInvitationLink_tokenHash_key" ON "PersonConsentInvitationLink"("tokenHash");
CREATE INDEX "ConsentInvitation_tenant_subject_created_idx" ON "PersonConsentInvitationLink"("tenantId","subjectPersonId","createdAt");
CREATE FUNCTION sce_consent_invitation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE template_status TEXT;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Consent invitation history cannot be deleted'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT "status" INTO template_status FROM "PersonConsentTemplateVersion"
  WHERE "tenantId"=NEW."tenantId" AND "id"=NEW."templateVersionId" AND "wordingHash"=NEW."wordingHash" FOR SHARE;
  IF template_status IS DISTINCT FROM 'APPROVED' OR NEW."revokedAt" IS NOT NULL THEN RAISE EXCEPTION 'Consent invitation requires approved wording'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW."id",NEW."tenantId",NEW."subjectPersonId",NEW."responderPersonId",NEW."issuedByPersonId",NEW."templateVersionId",NEW."wordingHash",NEW."tokenHash",NEW."createdAt",NEW."expiresAt")
  IS DISTINCT FROM ROW(OLD."id",OLD."tenantId",OLD."subjectPersonId",OLD."responderPersonId",OLD."issuedByPersonId",OLD."templateVersionId",OLD."wordingHash",OLD."tokenHash",OLD."createdAt",OLD."expiresAt")
  OR OLD."revokedAt" IS NOT NULL OR NEW."revokedAt" IS NULL
 THEN RAISE EXCEPTION 'Consent invitation binding is immutable; revocation is one-way'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "ConsentInvitation_guard" BEFORE INSERT OR UPDATE OR DELETE ON "PersonConsentInvitationLink" FOR EACH ROW EXECUTE FUNCTION sce_consent_invitation_guard();
