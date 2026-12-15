ALTER TABLE "ConsentInvitationDelivery"
 ADD COLUMN "cancelledAt" TIMESTAMP(3),
 ADD COLUMN "cancelledByPersonId" TEXT;
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentDelivery_cancellation_complete" CHECK (
 ("cancelledAt" IS NULL AND "cancelledByPersonId" IS NULL)
 OR ("cancelledAt" IS NOT NULL AND "cancelledByPersonId" IS NOT NULL AND "state"='CANCELLED')
);
