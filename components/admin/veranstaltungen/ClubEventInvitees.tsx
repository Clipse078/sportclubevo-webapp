"use client";

import type { ParticipationResponseStatus } from "@prisma/client";
import { getParticipationStatusLabel } from "@/lib/participation/labels";
import PlanningParticipantsList from "@/components/admin/shared/planning-editor/PlanningParticipantsList";

type Invitee = [id: string, displayName: string, status: ParticipationResponseStatus];

export default function ClubEventInvitees({ rows }: { rows: Invitee[] }) {
  return (
    <PlanningParticipantsList
      people={rows.map(([id, displayName, status]) => ({
        id,
        displayName,
        role: "INVITEE",
        roleLabel: "Eingeladen",
        participationStatus: status,
        participationStatusLabel: getParticipationStatusLabel(status),
      }))}
    />
  );
}
