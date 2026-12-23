"use client";

import { SquadPages } from "./SquadPages";
import MatchSquadPlayerRow, {
  type MatchSquadPlayerRowAction,
} from "@/components/admin/matchcenter/MatchSquadPlayerRow";
import type { MatchSquadPlayerPresentation } from "@/lib/match-squad/types";

type Props = {
  players: MatchSquadPlayerPresentation[];
  action: MatchSquadPlayerRowAction;
  onToggle: (personId: string, select: boolean) => void;
  canMutate: boolean;
  listTestId?: string;
  releaseContext?: {
    teamId: string;
    teamSeasonId: string;
    matchId: string;
    matchLabel: string;
    canManageRelease: boolean;
    releaseReadOnly?: boolean;
  };
  onOpenReleasePlanner?: (personId: string) => void;
};

export default function MatchSquadPlayerList({
  players,
  action,
  onToggle,
  canMutate,
  listTestId,
  releaseContext,
  onOpenReleasePlanner,
}: Props) {
  return (
    <SquadPages rows={players} label={action === "add" ? "Weitere Kaderspieler" : "Aufgeboten"}>
      {page => (
        <ul
          className="divide-y divide-[var(--border)]/60"
          data-testid={listTestId}
          data-layout="single-column-rows"
        >
          {page.map((player) => (
            <MatchSquadPlayerRow
              key={player.personId}
              player={player}
              action={action}
              disabled={
                !canMutate || (action === "add" ? !player.canSelect : !player.canRemove)
              }
              onAction={() =>
                onToggle(player.personId, action === "add")
              }
              releaseContext={releaseContext}
              onOpenReleasePlanner={onOpenReleasePlanner}
            />
          ))}
        </ul>
      )}
    </SquadPages>
  );
}
