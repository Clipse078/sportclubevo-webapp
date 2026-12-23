-- Historical deliveries intentionally remain NULL; never infer the original recipient.
ALTER TABLE "ConsentInvitationDelivery" ADD COLUMN "sentRecipientEnvelope" VARCHAR(2048);
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentDelivery_sent_recipient_check"
CHECK ("sentRecipientEnvelope" IS NULL OR ("state" = 'SENT' AND "sentAt" IS NOT NULL AND "providerMessageId" IS NOT NULL));
