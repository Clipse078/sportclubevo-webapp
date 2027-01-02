"use client";
import { useRef, useState } from "react";
import { TeamVisibilityToggleRows } from "./TeamVisibilityToggleRows";
import { useRouter } from "next/navigation";

type Props = {
  teamId: string;
  teamSeasonId?: string;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  websiteBlocked?: boolean;
  infoboardBlocked?: boolean;
  canManage: boolean;
  onVisibilityChange?: (values: {
    websiteVisible: boolean;
    infoboardVisible: boolean;
  }) => void;
};

/**
 * TEAM-COCKPIT-01D: immediate-save visibility controls for the Team header.
 */
export default function TeamVisibilityControls({
  teamId,
  teamSeasonId,
  websiteVisible,
  infoboardVisible,
  websiteBlocked = false,
  infoboardBlocked = false,
  canManage,
  onVisibilityChange,
}: Props) {
  const router = useRouter();
  const [website, setWebsite] = useState(websiteVisible);
  const [infoboard, setInfoboard] = useState(infoboardVisible);
  const [busyField, setBusyField] = useState<"website" | "infoboard" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  async function persistVisibility(
    field: "websiteVisible" | "infoboardVisible",
    value: boolean,
  ) {
    if (!canManage || saving.current || (field === "websiteVisible" ? websiteBlocked : infoboardBlocked)) {
      return;
    }

    saving.current = true;
    const nextWebsite = field === "websiteVisible" ? value : website;
    const nextInfoboard = field === "infoboardVisible" ? value : infoboard;
    setWebsite(nextWebsite);
    setInfoboard(nextInfoboard);
    setBusyField(field === "websiteVisible" ? "website" : "infoboard");
    setError(null);

    try {
      const response = await fetch(
        teamSeasonId ? `/api/teams/${teamId}/team-seasons/${teamSeasonId}/publication` : `/api/teams/${teamId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            teamSeasonId
              ? { [field]: value }
              : { websiteVisible: nextWebsite, infoboardVisible: nextInfoboard },
          ),
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error ?? "Sichtbarkeit konnte nicht gespeichert werden.");
      }
      if (teamSeasonId && data?.publication?.[field] !== value) {
        throw new Error("Die Sichtbarkeit wurde nicht bestätigt. Bitte erneut versuchen.");
      }

      onVisibilityChange?.({
        websiteVisible: nextWebsite,
        infoboardVisible: nextInfoboard,
      });
      router.refresh();
    } catch (err) {
      setWebsite(website);
      setInfoboard(infoboard);
      setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      saving.current = false;
      setBusyField(null);
    }
  }

  return (
    <div className="space-y-2" data-testid="team-visibility-controls">
      <TeamVisibilityToggleRows website={website} infoboard={infoboard}
        websiteDisabled={!canManage || websiteBlocked || busyField !== null}
        infoboardDisabled={!canManage || infoboardBlocked || busyField !== null}
        onWebsiteChange={(value) => persistVisibility("websiteVisible", value)}
        onInfoboardChange={(value) => persistVisibility("infoboardVisible", value)} />
      {error ? <p role="alert" className="text-sm [overflow-wrap:anywhere] font-medium text-[var(--sce-danger)]">{error}</p> : null}
    </div>
  );
}
