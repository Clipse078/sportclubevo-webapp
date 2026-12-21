"use client";

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
type Props = {
  tenantTimezone: string;
  scheduledAtLocal: string;
  onScheduledAtLocalChange: (value: string) => void;
  scheduleEnabled: boolean;
  onScheduleEnabledChange: (enabled: boolean) => void;
};

export default function CommunicationScheduleFields({
  tenantTimezone,
  scheduledAtLocal,
  onScheduledAtLocalChange,
  scheduleEnabled,
  onScheduleEnabledChange,
}: Props) {
  return (
    <fieldset className="min-w-0 space-y-2 rounded-xl border border-[var(--border)] p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold text-[var(--foreground)]">Veröffentlichung</legend>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm has-[:checked]:border-[var(--sce-primary)] has-[:checked]:font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--sce-primary)]">
        <input
          type="radio"
          className="size-4 shrink-0 accent-[var(--sce-primary)]"
          checked={!scheduleEnabled}
          onChange={() => onScheduleEnabledChange(false)}
        />
        Jetzt senden
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm has-[:checked]:border-[var(--sce-primary)] has-[:checked]:font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--sce-primary)]">
        <input
          type="radio"
          className="size-4 shrink-0 accent-[var(--sce-primary)]"
          checked={scheduleEnabled}
          onChange={() => onScheduleEnabledChange(true)}
        />
        Planen
      </label>
      {scheduleEnabled ? (
        <div className="space-y-2">
          <fieldset className="min-w-0 pt-2 text-sm">
            <legend className="font-medium">Geplant für (Vereinszeit)</legend>
            <SceClockField withDate
              aria-label="Geplant für (Vereinszeit)"
              className="min-h-11 min-w-0 w-full max-w-xs rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base tabular-nums sm:text-sm"
              value={scheduledAtLocal}
              onChange={(clockText) => onScheduledAtLocalChange(clockText)}
            />
          </fieldset>
          <p className="text-xs text-[var(--text-2)]">
            Zeitzone: {tenantTimezone} · Genauigkeit ca. 1 Minute (Cron)
          </p>
        </div>
      ) : null}
    </fieldset>
  );
}
