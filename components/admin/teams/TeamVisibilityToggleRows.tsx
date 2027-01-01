"use client";

import { useId, type ReactNode } from "react";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { SwitchThumb } from "@/components/ui/SwitchToggle";

function VisibilityToggle({
  label,
  icon,
  value,
  disabled,
  onChange,
}: {
  label: string;
  icon: ReactNode;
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

type Props = {
  website: boolean;
  infoboard: boolean;
  websiteDisabled: boolean;
  infoboardDisabled: boolean;
  onWebsiteChange?: (value: boolean) => void;
  onInfoboardChange?: (value: boolean) => void;
};

/** The same canonical rows for read-only server markup and editable controls. */
export function TeamVisibilityToggleRows({ website, infoboard, websiteDisabled, infoboardDisabled, onWebsiteChange, onInfoboardChange }: Props) {
  return <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
    <VisibilityToggle label="Website" icon={<ProductDomainSceIcon name="website" size={16} />} value={website}
      disabled={websiteDisabled} onChange={onWebsiteChange ?? (() => undefined)} />
    <VisibilityToggle label="Infoboard" icon={<ProductDomainSceIcon name="infoboard" size={16} />} value={infoboard}
      disabled={infoboardDisabled} onChange={onInfoboardChange ?? (() => undefined)} />
  </div>;
}
