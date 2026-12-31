"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { cn } from "@/lib/cn";
import type { WizardFormData } from "./types";

type Props = {
  websiteVisible: WizardFormData["websiteVisible"];
  infoboardVisible: WizardFormData["infoboardVisible"];
  onWebsiteVisibleChange: (value: boolean) => void;
  onInfoboardVisibleChange: (value: boolean) => void;
  disabled?: boolean;
};

/**
 * StepPublication — Step 4 of the Team registration wizard.
 *
 * Controls seasonal visibility flags:
 *   - websiteVisible  → TeamSeason.websiteVisible
 *   - infoboardVisible → TeamSeason.infoboardVisible
 *
 * Does NOT redesign Website or Infoboard management.
 */
export default function StepPublication({
  websiteVisible,
  infoboardVisible,
  onWebsiteVisibleChange,
  onInfoboardVisibleChange,
  disabled = false,
}: Props) {
  return (
    <div className="space-y-4" role="group" aria-labelledby="publication-heading">
      <p id="publication-heading" className="sr-only">
        Veröffentlichungsoptionen
      </p>

      <ToggleRow
        icon={<ProductDomainSceIcon name="website" size={16} />}
        label="Auf der Website anzeigen"
        description="Das Team kann auf der öffentlichen Vereinswebsite angezeigt werden."
        checked={websiteVisible}
        onChange={onWebsiteVisibleChange}
        id="pub-website"
        disabled={disabled}
      />

      <ToggleRow
        icon={<ProductDomainSceIcon name="infoboard" size={16} />}
        label="Auf dem Infoboard anzeigen"
        description="Das Team kann in relevanten Infoboard-Inhalten verwendet werden."
        checked={infoboardVisible}
        onChange={onInfoboardVisibleChange}
        id="pub-infoboard"
        disabled={disabled}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Internal helper
// ---------------------------------------------------------------------------

type ToggleRowProps = {
  icon: React.ReactNode;
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  id: string;
  disabled: boolean;
};

function ToggleRow({
  icon,
  label,
  description,
  checked,
  onChange,
  id,
  disabled,
}: ToggleRowProps) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-w-0 items-start gap-3 rounded-xl border p-3",
        disabled ? "cursor-not-allowed" : "cursor-pointer",
        "transition-colors hover:bg-[var(--surface-2)]",
        checked
          ? "border-[var(--sce-primary)] bg-[color-mix(in_srgb,var(--sce-primary)_4%,transparent)]"
          : "border-[var(--border)] bg-[var(--surface)]",
      )}
    >
      {/* Icon */}
      <div
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
          checked
            ? "bg-[color-mix(in_srgb,var(--sce-primary)_12%,transparent)] text-[var(--sce-primary)]"
            : "bg-[var(--surface-2)] text-[var(--text-3)]",
        )}
        aria-hidden="true"
      >
        {icon}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm font-semibold",
            checked ? "text-[var(--foreground)]" : "text-[var(--text-2)]",
          )}
        >
          {label}
        </p>
        <p id={`${id}-description`} className="mt-0.5 text-xs leading-relaxed text-[var(--text-2)]">
          {description}
        </p>
      </div>

      {/* Toggle */}
      <div className="mt-0.5 shrink-0">
        <SwitchThumb id={id} aria-label={label} aria-describedby={`${id}-description`} checked={checked} onChange={onChange} disabled={disabled}/>
      </div>
    </label>
  );
}
