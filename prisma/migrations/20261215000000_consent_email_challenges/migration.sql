CREATE UNIQUE INDEX "ConsentInvitation_tenant_id_key" ON "PersonConsentInvitationLink"("tenantId","id");
CREATE TABLE "PersonConsentEmailChallenge" (
 "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "invitationId" TEXT NOT NULL,
 "recipientHash" VARCHAR(64) NOT NULL, "codeHash" VARCHAR(64) NOT NULL, "secretVersion" VARCHAR(80) NOT NULL,
 "attempts" INTEGER NOT NULL DEFAULT 0, "deliveryState" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL,
 "invalidatedAt" TIMESTAMP(3), "verifiedAt" TIMESTAMP(3), "sessionHash" VARCHAR(64), "sessionExpiresAt" TIMESTAMP(3),
 CONSTRAINT "ConsentEmail_hash_check" CHECK ("recipientHash" ~ '^[a-f0-9]{64}$' AND "codeHash" ~ '^[a-f0-9]{64}$' AND ("sessionHash" IS NULL OR "sessionHash" ~ '^[a-f0-9]{64}$')),
 CONSTRAINT "ConsentEmail_attempt_check" CHECK ("attempts" BETWEEN 0 AND 5),
 CONSTRAINT "ConsentEmail_delivery_check" CHECK ("deliveryState" IN ('PENDING','SENT','FAILED')),
 CONSTRAINT "ConsentEmail_expiry_check" CHECK ("expiresAt">"createdAt" AND "expiresAt"<="createdAt"+INTERVAL '10 minutes'),
 CONSTRAINT "ConsentEmail_secret_check" CHECK (length(trim("secretVersion"))>0),
 CONSTRAINT "ConsentEmail_session_check" CHECK (
  ("verifiedAt" IS NULL AND "sessionHash" IS NULL AND "sessionExpiresAt" IS NULL) OR
  ("verifiedAt" IS NOT NULL AND "sessionHash" IS NOT NULL AND "sessionExpiresAt" IS NOT NULL AND "deliveryState"='SENT' AND "verifiedAt">="createdAt" AND "verifiedAt"<"expiresAt" AND "sessionExpiresAt">"verifiedAt" AND "sessionExpiresAt"<="verifiedAt"+INTERVAL '15 minutes')),
 CONSTRAINT "ConsentEmail_invalidation_check" CHECK ("invalidatedAt" IS NULL OR "invalidatedAt">="createdAt"),
 CONSTRAINT "ConsentEmail_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentEmail_invitation_fkey" FOREIGN KEY ("tenantId","invitationId") REFERENCES "PersonConsentInvitationLink"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PersonConsentEmailChallenge_sessionHash_key" ON "PersonConsentEmailChallenge"("sessionHash");
CREATE INDEX "ConsentEmail_tenant_invitation_created_idx" ON "PersonConsentEmailChallenge"("tenantId","invitationId","createdAt");
CREATE FUNCTION sce_consent_email_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM i."id" FROM "PersonConsentInvitationLink" i JOIN "PersonConsentTemplateVersion" v ON v."id"=i."templateVersionId" AND v."tenantId"=i."tenantId" AND v."wordingHash"=i."wordingHash"
  WHERE i."id"=NEW."invitationId" AND i."tenantId"=NEW."tenantId" AND i."revokedAt" IS NULL AND i."expiresAt">NEW."createdAt" AND NEW."expiresAt"<=i."expiresAt" AND v."status" IN ('APPROVED','RETIRED') FOR SHARE OF i,v;
  IF NOT FOUND THEN RAISE EXCEPTION 'Consent email invitation unavailable'; END IF;
  IF NEW."attempts"<>0 OR NEW."deliveryState"<>'PENDING' OR NEW."verifiedAt" IS NOT NULL OR NEW."invalidatedAt" IS NOT NULL THEN RAISE EXCEPTION 'Consent email challenge must start unused'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW."id",NEW."tenantId",NEW."invitationId",NEW."recipientHash",NEW."codeHash",NEW."secretVersion",NEW."createdAt",NEW."expiresAt")
  IS DISTINCT FROM ROW(OLD."id",OLD."tenantId",OLD."invitationId",OLD."recipientHash",OLD."codeHash",OLD."secretVersion",OLD."createdAt",OLD."expiresAt")
 THEN RAISE EXCEPTION 'Consent email binding is immutable'; END IF;
 IF OLD."invalidatedAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Consent email challenge invalidated'; END IF;
 IF OLD."verifiedAt" IS NOT NULL AND ROW(NEW."verifiedAt",NEW."sessionHash",NEW."sessionExpiresAt",NEW."attempts") IS DISTINCT FROM ROW(OLD."verifiedAt",OLD."sessionHash",OLD."sessionExpiresAt",OLD."attempts") THEN RAISE EXCEPTION 'Consent email session cannot be replayed'; END IF;
 IF NEW."deliveryState" IS DISTINCT FROM OLD."deliveryState" AND NOT(OLD."deliveryState"='PENDING' AND NEW."deliveryState" IN ('SENT','FAILED')) THEN RAISE EXCEPTION 'Invalid consent email delivery transition'; END IF;
 IF NEW."attempts" IS DISTINCT FROM OLD."attempts" AND NOT(OLD."deliveryState"='SENT' AND OLD."verifiedAt" IS NULL AND NEW."attempts"=OLD."attempts"+1) THEN RAISE EXCEPTION 'Consent email attempts cannot reset'; END IF;
 IF OLD."verifiedAt" IS NULL AND NEW."verifiedAt" IS NOT NULL AND NOT(OLD."deliveryState"='SENT' AND OLD."attempts"<5 AND NEW."attempts"=OLD."attempts"+1) THEN RAISE EXCEPTION 'Consent email verification requires an attempt'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "ConsentEmail_guard" BEFORE INSERT OR UPDATE ON "PersonConsentEmailChallenge" FOR EACH ROW EXECUTE FUNCTION sce_consent_email_guard();
