"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useId, useRef, useState } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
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

function VisibilityToggle({
  label,
  icon,
  value,
  disabled,
  onChange,
}: {
  label: string;
  icon: React.ReactNode;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-w-0 cursor-pointer items-center min-h-11 gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1 sm:px-3">
      <span className="hidden text-[var(--muted)] sm:inline">{icon}</span>
      <span className="mr-auto text-sm font-medium text-[var(--foreground)]">{label}</span>
      <SwitchThumb id={id} touchTarget="comfortable" aria-label={label} checked={value} disabled={disabled} onChange={onChange} />
    </label>
  );
}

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
      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <VisibilityToggle
          label="Website"
          icon={<ProductDomainSceIcon name="website" size={16} />}
          value={website}
          disabled={!canManage || websiteBlocked || busyField !== null}
          onChange={(value) => persistVisibility("websiteVisible", value)}
        />
        <VisibilityToggle
          label="Infoboard"
          icon={<ProductDomainSceIcon name="infoboard" size={16} />}
          value={infoboard}
          disabled={!canManage || infoboardBlocked || busyField !== null}
          onChange={(value) => persistVisibility("infoboardVisible", value)}
        />
      </div>
      {error ? <p role="alert" className="text-sm [overflow-wrap:anywhere] font-medium text-[var(--sce-danger)]">{error}</p> : null}
    </div>
  );
}
