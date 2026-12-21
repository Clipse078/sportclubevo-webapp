"use client";

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { useMemo, useState } from "react";
import {
  formatDueDateInputValue,
  formatDueTimeInputValue,
} from "@/lib/tasks/task-reminder-schedule";

const PRESET_OPTIONS = [
  { value: "", label: "Keine Erinnerung" },
  { value: "SAME_DAY", label: "Am selben Tag" },
  { value: "DAYS_1", label: "1 Tag vorher" },
  { value: "DAYS_2", label: "2 Tage vorher" },
  { value: "DAYS_3", label: "3 Tage vorher" },
  { value: "WEEK_1", label: "1 Woche vorher" },
  { value: "CUSTOM", label: "Benutzerdefiniert" },
] as const;

type ReminderValues = {
  reminder1PresetKey: string | null;
  reminder2PresetKey: string | null;
  reminder1At: string | null;
  reminder2At: string | null;
};

function presetValueForTask(values: ReminderValues, stage: 1 | 2): string {
  const presetKey = stage === 1 ? values.reminder1PresetKey : values.reminder2PresetKey;
  const at = stage === 1 ? values.reminder1At : values.reminder2At;
  if (presetKey) return presetKey;
  if (at) return "CUSTOM";
  return "";
}

function customParts(atIso: string | null, timeZone: string) {
  if (!atIso) return { date: "", time: "09:00" };
  return {
    date: formatDueDateInputValue(atIso, timeZone),
    time: formatDueTimeInputValue(atIso, timeZone) || "09:00",
  };
}

type Props = {
  timeZone: string;
  values: ReminderValues;
  disabled?: boolean;
  namePrefix?: string;
  /** Override the default section heading (e.g. i18n on session edit). */
  sectionTitle?: string;
};

export function TaskReminderFields({
  timeZone,
  values,
  disabled,
  namePrefix = "",
  sectionTitle,
}: Props) {
  const p = namePrefix;
  const [r1, setR1] = useState(() => presetValueForTask(values, 1));
  const [r2, setR2] = useState(() => presetValueForTask(values, 2));
  const c1 = useMemo(() => customParts(values.reminder1At, timeZone), [values.reminder1At, timeZone]);
  const c2 = useMemo(() => customParts(values.reminder2At, timeZone), [values.reminder2At, timeZone]);

  return (
    <div className="min-w-0 space-y-3" data-testid="task-reminder-fields">
      <p className="text-sm font-semibold text-[var(--foreground)]">
        {sectionTitle ?? "Erinnerungen"}
      </p>

      <div className="min-w-0 space-y-1.5">
        <label className="block min-w-0 space-y-1.5">
          <span className="text-sm text-[var(--text-2)]">1. Erinnerung</span>
          <select
            name={`${p}reminder1Preset`}
            className="fca-input min-h-11 w-full min-w-0 max-w-full text-base sm:text-sm"
            disabled={disabled}
            value={r1}
            onChange={(e) => setR1(e.target.value)}
            data-testid="task-reminder1-preset"
          >
            {PRESET_OPTIONS.map((opt) => (
              <option key={opt.value || "none"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {r1 === "CUSTOM" ? (
          <div className="flex min-w-0 flex-wrap gap-2">
            <input
              type="date"
              aria-label="1. Erinnerung · Datum"
              name={`${p}reminder1Date`}
              className="fca-input min-h-11 min-w-0 max-w-full flex-[2_1_9rem] text-base sm:text-sm"
              defaultValue={c1.date}
              disabled={disabled}
            />
            <SceClockField
              aria-label="1. Erinnerung · Uhrzeit"
              name={`${p}reminder1Time`}
              className="fca-input min-h-11 min-w-0 max-w-full flex-[1_1_6rem] text-base tabular-nums sm:text-sm"
              defaultValue={c1.time}
              disabled={disabled}
            />
          </div>
        ) : null}
      </div>

      <div className="min-w-0 space-y-1.5">
        <label className="block min-w-0 space-y-1.5">
          <span className="text-sm text-[var(--text-2)]">2. Erinnerung</span>
          <select
            name={`${p}reminder2Preset`}
            className="fca-input min-h-11 w-full min-w-0 max-w-full text-base sm:text-sm"
            disabled={disabled}
            value={r2}
            onChange={(e) => setR2(e.target.value)}
            data-testid="task-reminder2-preset"
          >
            {PRESET_OPTIONS.map((opt) => (
              <option key={opt.value || "none"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {r2 === "CUSTOM" ? (
          <div className="flex min-w-0 flex-wrap gap-2">
            <input
              type="date"
              aria-label="2. Erinnerung · Datum"
              name={`${p}reminder2Date`}
              className="fca-input min-h-11 min-w-0 max-w-full flex-[2_1_9rem] text-base sm:text-sm"
              defaultValue={c2.date}
              disabled={disabled}
            />
            <SceClockField
              aria-label="2. Erinnerung · Uhrzeit"
              name={`${p}reminder2Time`}
              className="fca-input min-h-11 min-w-0 max-w-full flex-[1_1_6rem] text-base tabular-nums sm:text-sm"
              defaultValue={c2.time}
              disabled={disabled}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function TaskDeadlineFields({
  timeZone,
  dueAt,
  disabled,
  dueDateName = "dueAt",
  dueTimeName = "dueTime",
  showHeading = true,
}: {
  timeZone: string;
  dueAt: string | null;
  disabled?: boolean;
  dueDateName?: string;
  dueTimeName?: string;
  showHeading?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      {showHeading ? <span className="text-sm text-[var(--text-2)]">Fällig am</span> : null}
      <div className="flex min-w-0 flex-wrap gap-2">
        <input
          type="date"
          aria-label="Fälligkeit · Datum"
          name={dueDateName}
          className="fca-input min-h-11 min-w-0 max-w-full flex-[2_1_9rem] text-base sm:text-sm"
          defaultValue={formatDueDateInputValue(dueAt, timeZone)}
          disabled={disabled}
          data-testid="task-deadline-date"
        />
        <SceClockField
          aria-label="Fälligkeit · Uhrzeit"
          name={dueTimeName}
          className="fca-input min-h-11 min-w-0 max-w-full flex-[1_1_6rem] text-base tabular-nums sm:text-sm"
          defaultValue={formatDueTimeInputValue(dueAt, timeZone)}
          disabled={disabled}
          data-testid="task-deadline-time"
        />
      </div>
    </div>
  );
}
