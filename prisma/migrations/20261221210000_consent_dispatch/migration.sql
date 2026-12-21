CREATE TABLE "ConsentDispatchJob" (
 "tenantId" TEXT NOT NULL, "actor" TEXT NOT NULL, "operatorId" TEXT NOT NULL, "campaign" TEXT NOT NULL,
 "selection" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], "fingerprint" TEXT NOT NULL, "state" TEXT NOT NULL DEFAULT 'QUEUED',
 "due" TIMESTAMPTZ NOT NULL, "created" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY ("tenantId","campaign"),
 FOREIGN KEY ("tenantId","actor") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT
);
CREATE INDEX "ConsentDispatchDue" ON "ConsentDispatchJob" ("state","due");
CREATE TABLE "ConsentDispatchSetting" (
 "tenantId" TEXT NOT NULL, "actor" TEXT NOT NULL, "operatorId" TEXT NOT NULL, "days" INTEGER[] NOT NULL,
 "onboardingSince" TIMESTAMPTZ, "automaticReminders" BOOLEAN NOT NULL DEFAULT false, "onboarding" BOOLEAN NOT NULL DEFAULT false, "weekly" BOOLEAN NOT NULL, "reminders" BOOLEAN NOT NULL, "nextCheck" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 "lastReport" TIMESTAMPTZ, PRIMARY KEY ("tenantId","actor"),
 FOREIGN KEY ("tenantId","actor") REFERENCES "Person"("tenantId","id") ON DELETE CASCADE
);