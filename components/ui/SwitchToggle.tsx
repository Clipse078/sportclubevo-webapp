/**
 * SwitchToggle — SCE-standard boolean toggle switch.
 *
 * PRODUCT OWNER STANDARD (31 December 2026): always use switches for
 * independent Boolean settings, list/row multi-selection and review/consent.
 * Existing user-facing checkbox controls are migration debt, not exceptions.
 *
 * Use switches for: Ganztägig, Website sichtbar, Aktiv, Benachrichtigungen,
 * feature enabled/disabled, selected/unselected and explicit review states.
 * Do NOT use checkboxes for these controls — this applies to every user-facing
 * Boolean control, without exception. NativeSwitch provides a switch
 * appearance and role while retaining required native form semantics.
 *
 * Accessibility:
 *   - Uses role="switch" with aria-checked
 *   - Keyboard: Space/Enter toggles
 *   - Fully keyboard-navigable via htmlFor on the wrapping label
 */

"use client";

import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import type { ComponentPropsWithoutRef } from "react";

import {
  SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS,
  SCE_FORM_CONTROL_MICRO_UX_MARKERS,
} from "@/lib/design-system/sce-form-control-micro-ux";

type SwitchToggleProps = {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Extra hit area for dense review rows; track remains canonical 40×22px. */
  touchTarget?: "comfortable";
  "aria-label"?: string;
  "aria-describedby"?: string;
  "data-testid"?: string;
};

/**
 * The visual track+thumb toggle. Used internally and exported for
 * inline usage (e.g. inside a row where the label is separately placed).
 */
export function SwitchThumb({
  id,
  checked,
  onChange,
  disabled = false,
  touchTarget,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  "data-testid": testId,
}: SwitchToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      data-testid={testId}
      data-sce-switch-control="true"
      data-sce-switch-target={touchTarget}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full p-0",
        SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS,
        disabled ? "cursor-not-allowed opacity-50" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span aria-hidden="true" data-sce-switch-track="true" className="relative block h-[22px] w-10 shrink-0 rounded-full">
        <span data-sce-switch-thumb="true" className="absolute block size-4 rounded-full" />
      </span>
    </button>
  );
}

export type SwitchToggleProps2 = SwitchToggleProps & {
  label: string;
  description?: string;
};

/**
 * Full SwitchToggle row: label (+ optional description) + thumb.
 * Drop-in replacement for <Toggle> in PersonForm and similar forms.
 */
export function SwitchToggle({
  id,
  label,
  description,
  checked,
  onChange,
  disabled = false,
  touchTarget,
  "aria-describedby": ariaDescribedBy,
}: SwitchToggleProps2) {
  const descriptionId = description ? `${id}-description` : undefined;
  const describedBy = [ariaDescribedBy, descriptionId].filter(Boolean).join(" ") || undefined;
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3"
      {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.SWITCH_TOGGLE_ROW]: "true" }}
    >
      <div className="min-w-0">
        <span className="block text-sm font-medium text-[var(--foreground)]">{label}</span>
        {description ? (
          <span id={descriptionId} className="block text-xs text-[var(--muted)]">{description}</span>
        ) : null}
      </div>
      <SwitchThumb
        id={id}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        touchTarget={touchTarget}
        aria-label={label}
        aria-describedby={describedBy}
      />
    </label>
  );
}

/** A switch that retains native form submission and required-field validation. */
export function NativeSwitch(props: Omit<ComponentPropsWithoutRef<"input">, "type" | "role" | "className">) {
  return <SceCheckbox {...props} role="switch"
    className={[
      "relative inline-block h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-slate-500 bg-slate-500",
      "before:absolute before:left-0.5 before:top-0.5 before:size-[18px] before:rounded-full before:bg-white",
      "before:transition-transform motion-reduce:before:transition-none checked:border-[var(--sce-primary)]",
      "checked:bg-[var(--sce-primary)] checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2",
      "disabled:cursor-not-allowed disabled:opacity-60 forced-colors:border-[ButtonText] forced-colors:bg-[Canvas]",
      "forced-colors:before:bg-[ButtonText] forced-colors:checked:border-[Highlight] forced-colors:checked:before:bg-[Highlight]",
      "forced-colors:[forced-color-adjust:none] forced-colors:focus-visible:outline-[Highlight]",
    ].join(" ")}
  />;
}
