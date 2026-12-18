CREATE TABLE "ConsentCampaignAuditEvent" (
 "id" TEXT PRIMARY KEY,
 "tenantId" TEXT NOT NULL,
 "campaignKey" VARCHAR(180) NOT NULL,
 "kind" VARCHAR(16) NOT NULL,
 "requestKey" VARCHAR(180) NOT NULL,
 "queueFingerprint" VARCHAR(64) NOT NULL,
 "actorPersonId" TEXT NOT NULL,
 "deliveryIdsJson" JSONB NOT NULL,
 "deliveryCount" INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "validUntil" TIMESTAMP(3),
 CONSTRAINT "CampaignAudit_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT,
 CONSTRAINT "CampaignAudit_actor_fkey" FOREIGN KEY ("tenantId","actorPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT,
 CONSTRAINT "CampaignAudit_shape" CHECK (
  "kind" IN ('APPROVED','CANCELLED') AND "queueFingerprint" ~ '^[a-f0-9]{64}$'
  AND "deliveryCount" BETWEEN 1 AND 25
  AND jsonb_typeof("deliveryIdsJson")='array' AND jsonb_array_length("deliveryIdsJson")="deliveryCount"
  AND (("kind"='APPROVED' AND "validUntil" IS NOT NULL AND "validUntil"="createdAt"+INTERVAL '30 minutes')
    OR ("kind"='CANCELLED' AND "validUntil" IS NULL))
 )
);
CREATE UNIQUE INDEX "CampaignAudit_request_key" ON "ConsentCampaignAuditEvent"("tenantId","campaignKey","requestKey");
CREATE INDEX "CampaignAudit_history_idx" ON "ConsentCampaignAuditEvent"("tenantId","campaignKey","createdAt","id");
CREATE FUNCTION sce_reject_campaign_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Consent campaign audit events are append-only' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER "CampaignAudit_append_only" BEFORE UPDATE OR DELETE ON "ConsentCampaignAuditEvent"
FOR EACH ROW EXECUTE FUNCTION sce_reject_campaign_audit_mutation();
CREATE TRIGGER "CampaignAudit_no_truncate" BEFORE TRUNCATE ON "ConsentCampaignAuditEvent"
FOR EACH STATEMENT EXECUTE FUNCTION sce_reject_campaign_audit_mutation();
