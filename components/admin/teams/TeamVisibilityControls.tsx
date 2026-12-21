"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  teamId: string;
  websiteVisible: boolean;
  infoboardVisible: boolean;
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
  return (
    <div className="flex min-w-0 items-center min-h-11 gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2 sm:px-3">
      <span className="hidden text-[var(--muted)] sm:inline">{icon}</span>
      <span className="text-sm font-medium text-[var(--foreground)]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!value)}
        className={`relative ml-auto inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full after:absolute after:-inset-y-2.5 after:inset-x-0 motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] disabled:cursor-not-allowed disabled:opacity-50 ${
          value ? "bg-[var(--sce-success)]" : "bg-[var(--border-strong)]"
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow motion-safe:transition-transform ${
            value ? "translate-x-[22px]" : "translate-x-[3px]"
          }`}
        />
      </button>
    </div>
  );
}

/**
 * TEAM-COCKPIT-01D: immediate-save visibility controls for the Team header.
 */
export default function TeamVisibilityControls({
  teamId,
  websiteVisible,
  infoboardVisible,
  canManage,
  onVisibilityChange,
}: Props) {
  const router = useRouter();
  const [website, setWebsite] = useState(websiteVisible);
  const [infoboard, setInfoboard] = useState(infoboardVisible);
  const [busyField, setBusyField] = useState<"website" | "infoboard" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function persistVisibility(
    field: "websiteVisible" | "infoboardVisible",
    nextWebsite: boolean,
    nextInfoboard: boolean,
  ) {
    if (!canManage) {
      return;
    }

    setBusyField(field === "websiteVisible" ? "website" : "infoboard");
    setError(null);

    try {
      const response = await fetch(`/api/teams/${teamId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteVisible: nextWebsite,
          infoboardVisible: nextInfoboard,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error ?? "Sichtbarkeit konnte nicht gespeichert werden.");
      }

      onVisibilityChange?.({
        websiteVisible: nextWebsite,
        infoboardVisible: nextInfoboard,
      });
      router.refresh();
    } catch (err) {
      setWebsite(websiteVisible);
      setInfoboard(infoboardVisible);
      setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setBusyField(null);
    }
  }

  async function handleWebsiteChange(nextValue: boolean) {
    setWebsite(nextValue);
    await persistVisibility("websiteVisible", nextValue, infoboard);
  }

  async function handleInfoboardChange(nextValue: boolean) {
    setInfoboard(nextValue);
    await persistVisibility("infoboardVisible", website, nextValue);
  }

  return (
    <div className="space-y-2" data-testid="team-visibility-controls">
      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <VisibilityToggle
          label="Website"
          icon={<ProductDomainSceIcon name="website" size={16} />}
          value={website}
          disabled={!canManage || busyField !== null}
          onChange={handleWebsiteChange}
        />
        <VisibilityToggle
          label="Infoboard"
          icon={<ProductDomainSceIcon name="infoboard" size={16} />}
          value={infoboard}
          disabled={!canManage || busyField !== null}
          onChange={handleInfoboardChange}
        />
      </div>
      {error ? <p role="alert" className="text-sm [overflow-wrap:anywhere] font-medium text-[var(--sce-danger)]">{error}</p> : null}
    </div>
  );
}
