-- Additive tenant-local label color preferences. Existing labels remain neutral.
CREATE TABLE "SponsorLabelColor" (
  "tenantId" TEXT NOT NULL,
  "labelKey" TEXT NOT NULL,
  "color" TEXT NOT NULL,
  CONSTRAINT "SponsorLabelColor_pkey" PRIMARY KEY ("tenantId", "labelKey"),
  CONSTRAINT "SponsorLabelColor_color_check" CHECK ("color" IN ('neutral','copper','blue','teal','green','purple','rose','amber')),
  CONSTRAINT "SponsorLabelColor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
