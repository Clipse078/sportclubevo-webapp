"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import PersonDirectory from "./PersonDirectory";
import PersonCreateSheet from "./PersonCreateSheet";
import type { PersonDirectoryRow,DirectoryWindow,DirectoryReadAction } from "@/lib/people/directory-window";

type OrgUnitOption = { id: string; name: string };
type TeamOption = {
  id: string;
  name: string;
  shortName?: string | null;
  orgUnitIds?: string[];
};
type SeasonOption = { id: string; name: string };

type PersonsPageClientProps = {
  initialRole?:"alle"|"spieler"|"trainer_staff";
  persons: PersonDirectoryRow[];
  initialWindow?:DirectoryWindow;
  readWindowAction?:DirectoryReadAction;
  orgUnits: OrgUnitOption[];
  teams: TeamOption[];
  activeSeason: SeasonOption | null;
  clubName?: string;
  canDelete?: boolean;
  canCreate?: boolean;
  canAssign?: boolean;
  /** When true, only render the CTA button (for headerActions slot). */
  ctaOnly?: boolean;
};

export default function PersonsPageClient({
  initialRole,
  persons,
  initialWindow,
  readWindowAction,
  orgUnits,
  teams,
  activeSeason,
  clubName,
  canDelete = false,
  canCreate = false,
  canAssign = false,
  ctaOnly = false,
}: PersonsPageClientProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  if (ctaOnly) {
    if (!canCreate) return null;
    return (
      <>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="fca-button-primary"
        >
          <UserPlus className="h-4 w-4" />
          Person hinzufügen
        </button>
        <PersonCreateSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          orgUnits={orgUnits}
          teams={teams}
          activeSeason={activeSeason}
          canAssign={canAssign}
        />
      </>
    );
  }

  return (
    <>
      <PersonDirectory initialRole={initialRole}
        persons={persons}
        initialWindow={initialWindow}
        readWindowAction={readWindowAction}
        orgUnits={orgUnits}
        teams={teams}
        clubName={clubName}
        canDelete={canDelete}
        onAddPerson={canCreate ? () => setSheetOpen(true) : undefined}
      />
      {canCreate && <PersonCreateSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        orgUnits={orgUnits}
        teams={teams}
        activeSeason={activeSeason}
        canAssign={canAssign}
      />}
    </>
  );
}
