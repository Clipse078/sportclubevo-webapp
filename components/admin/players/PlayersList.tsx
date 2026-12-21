"use client";

import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import AdminListItem from "@/components/admin/shared/AdminListItem";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import AdminSurfaceCard from "@/components/admin/shared/AdminSurfaceCard";

type PlayerItem = {
  id: string;
  name: string;
  teamLabel?: string | null;
  positionLabel?: string | null;
  birthYear?: string | null;
  imageSrc?: string | null;
  isActive?: boolean;
};

type PlayersListProps = {
  players: PlayerItem[];
};

export default function PlayersList({ players }: PlayersListProps) {
  if (players.length === 0) {
    return (
      <AdminSurfaceCard className="p-4 sm:p-6">
        <div className="space-y-3">
          <p className="fca-subheading">Übersicht in Vorbereitung</p>
          <p className="text-sm leading-6 text-[var(--text-2)]">
            Diese Liste ist noch nicht mit den Vereinsdaten verbunden.
          </p>
        </div>
      </AdminSurfaceCard>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {players.map((player) => (
        <AdminListItem
          key={player.id}
          avatar={
            <AdminAvatar
              name={player.name}
              imageSrc={player.imageSrc}
              size="md"
            />
          }
          title={player.name}
          subtitle={
            [player.teamLabel, player.positionLabel].filter(Boolean).join(" • ") ||
            "Kein Team / keine Position hinterlegt"
          }
          meta={
            <>
              {player.birthYear ? (
                <span className="fca-pill min-h-6 h-auto py-1">Jahrgang {player.birthYear}</span>
              ) : null}

              <AdminStatusPill
                label={player.isActive === false ? "Inaktiv" : "Aktiv"}
                tone={player.isActive === false ? "muted" : "success"}
              />
            </>
          }
          actions={<span className="text-xs text-[var(--text-2)]">Spielerprofil folgt</span>}
        />
      ))}
    </div>
  );
}
