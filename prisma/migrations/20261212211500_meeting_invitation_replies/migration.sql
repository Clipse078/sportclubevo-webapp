ALTER TABLE "MeetingParticipant"
  ADD COLUMN "invitationReply" "ParticipationResponseStatus",
  ADD COLUMN "invitationStartsAt" TIMESTAMP(3),
  ADD COLUMN "invitationRepliedAt" TIMESTAMP(3),
  ADD COLUMN "proposedStartAt" TIMESTAMP(3);
