CREATE TABLE "SponsorEngagement" (
 id text PRIMARY KEY, "tenantId" text NOT NULL, "sponsorId" text NOT NULL,
 title text NOT NULL, "eventId" text, "amountMinor" integer NOT NULL CHECK ("amountMinor" BETWEEN 1 AND 99999999),
 "firstOn" text NOT NULL, "endOn" text NOT NULL, annual boolean NOT NULL, automatic boolean NOT NULL DEFAULT false,
 "costCenter" text NOT NULL, benefit text NOT NULL, "taskId" text, display boolean NOT NULL DEFAULT false,
 "createdBy" text NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE ("tenantId",id), UNIQUE ("tenantId","sponsorId",title,"firstOn"),
 FOREIGN KEY ("sponsorId") REFERENCES "SponsorOrganisation"(id) ON DELETE RESTRICT,
 FOREIGN KEY ("eventId") REFERENCES "Event"(id) ON DELETE RESTRICT
);
CREATE TABLE "ClubInvoiceRequest" (
 id text PRIMARY KEY, "tenantId" text NOT NULL, "engagementId" text NOT NULL,
 period text NOT NULL, state text NOT NULL DEFAULT 'REQUESTED', note text NOT NULL DEFAULT '',
 "invoiceId" text, "requestedBy" text NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE ("tenantId","engagementId",period), UNIQUE ("tenantId","invoiceId"),
 FOREIGN KEY ("tenantId","engagementId") REFERENCES "SponsorEngagement"("tenantId",id) ON DELETE RESTRICT,
 FOREIGN KEY ("tenantId","invoiceId") REFERENCES "ClubInvoice"("tenantId",id) ON DELETE RESTRICT,
 CHECK (state IN ('REQUESTED','QUESTION','REJECTED','ISSUED')),
 CHECK ((state='ISSUED') = ("invoiceId" IS NOT NULL))
);
CREATE INDEX "ClubInvoiceRequest_tenantId_state_idx" ON "ClubInvoiceRequest"("tenantId",state);
