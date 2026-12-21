"use client";

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { TrainingMoveSuggestions, type SuggestionResult } from "@/components/admin/training/TrainingMoves";
import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useToast } from "@/hooks/use-toast";
import { useCollaborationMutation } from "@/lib/collaboration/client/use-collaboration-mutation";
import {
  TRAINING_FORM_COMPACT_TIME_INPUT_CLASS,
  TRAINING_SESSION_EDIT_DATE_INPUT_CLASS,
  TRAINING_SESSION_EDIT_DATETIME_GRID_CLASS,
} from "@/components/admin/training/form/training-form-layout";
import { cn } from "@/lib/cn";
import { SportingActivityFormIdentitySummary } from "@/components/sporting-activity/SportingActivityFormIdentitySummary";
import { buildTrainingManagementActivityPresentation } from "@/lib/sporting-activity-presentation/management-adapters";
import { formatSportingActivityTimeRange } from "@/lib/sporting-activity-presentation/time-range";

type Props = {
  initialSuggestions?: SuggestionResult | null;
  sessionId: string;
  canManage: boolean;
  isRescheduled: boolean;
  effectiveDate: string;
  effectiveStartTime: string;
  effectiveEndTime: string;
  originalDate: string;
  originalStartTime: string;
  originalEndTime: string;
  timezone: string;
  locale: string;
  seriesStandardLine: string;
  identityTitle: string;
  tenantClubName: string;
  teamSeasonId: string;
  facilityVenueName?: string | null;
};

export default function TrainingSessionEditForm({
  sessionId,
  initialSuggestions,
  canManage,
  isRescheduled,
  effectiveDate,
  effectiveStartTime,
  effectiveEndTime,
  originalDate,
  originalStartTime,
  originalEndTime,
  seriesStandardLine,
  identityTitle,
  tenantClubName,
  teamSeasonId,
  facilityVenueName,
  timezone,
  locale,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const { attachCycleBaseline, applyMutationCollaboration } = useCollaborationMutation(
    "TRAINING",
    sessionId,
  );
  const t = useTranslations("TrainingCenter.sessionEdit");

  const [date, setDate] = useState(effectiveDate);
  const [startTime, setStartTime] = useState(effectiveStartTime);
  const [endTime, setEndTime] = useState(effectiveEndTime);
  const [direct,setDirect]=useState(initialSuggestions?.direct===true);
  const [pending, setPending] = useState(!!initialSuggestions?.pending);
  const loaded = useCallback((result: SuggestionResult | null) => {
    setDirect(!!result?.direct);
    setPending(!!result?.pending);
  }, []);
  const [submitted,setSubmitted]=useState(false);
  const [saving, setSaving] = useState(false);

  const identityPresentation = useMemo(
    () =>
      buildTrainingManagementActivityPresentation(
        {
          teamSeasonId,
          title: identityTitle,
          facilityVenueName: facilityVenueName ?? null,
        },
        tenantClubName,
      ),
    [teamSeasonId, identityTitle, facilityVenueName, tenantClubName],
  );

  const scheduleLine = useMemo(() => {
    const timeRange =
      formatSportingActivityTimeRange({ startLabel: startTime, endLabel: endTime }) ?? startTime;
    try {
      const dateLabel = new Intl.DateTimeFormat(locale, {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: timezone,
      }).format(new Date(`${date}T12:00:00`));
      return `${dateLabel} · ${timeRange}`;
    } catch {
      return `${date} · ${timeRange}`;
    }
  }, [date, startTime, endTime, locale, timezone]);

  async function handleSave() {
    if (pending || submitted || saving || !canManage) return;
    if (!startTime || !endTime) {
      toast.danger(t("validationTimesRequired"));
      return;
    }
    if (startTime >= endTime) {
      toast.danger(t("validationStartBeforeEnd"));
      return;
    }

    setSaving(true);
    try {
      const { payload, cycleRequested } = attachCycleBaseline({
        date,
        startsAt: startTime,
        endsAt: endTime,
      });
      const res = await fetch(`/api/training-sessions/${sessionId}/reschedule`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json",...(direct?{"x-sce-move":"direct"}:{}) },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;

      if (!res.ok) {
        throw new Error(data?.error ?? t("saveError"));
      }

      if (res.status===200 && direct){toast.success("Training verschoben.");window.location.reload();return}
      if (res.status !== 202) applyMutationCollaboration(data, cycleRequested);

      setSubmitted(true);
      toast.success("Angefragt · Der bisherige Termin bleibt bis zur Freigabe gültig.");
      if (res.status !== 202) router.refresh();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : t("saveError"), {
        duration: 6000,
      });
    } finally {
      setSaving(false);
    }
  }

  function handleUseSeriesDefault() {
    setDate(originalDate);
    setStartTime(originalStartTime);
    setEndTime(originalEndTime);
  }

  return (
    <div className="space-y-3" data-testid="training-session-edit-form">
      <SportingActivityFormIdentitySummary
        activityKind="TRAINING"
        typeLabel="TRAINING"
        title={identityTitle}
        presentation={identityPresentation}
        startTimeLabel={startTime}
        endTimeLabel={endTime}
        scheduleLine={scheduleLine}
      />
      {submitted && <p role="status" className="rounded-xl bg-[var(--surface-2)] p-3 text-sm">Verschiebung angefragt · Der bisherige Termin bleibt gültig. <a className="underline" href="/dashboard/training">Anfragen ansehen</a></p>}
      {canManage && !submitted && <TrainingMoveSuggestions onLoad={loaded} initial={initialSuggestions} key={sessionId} sessionId={sessionId} value={{date,startsAt:startTime,endsAt:endTime}} choose={slot=>{setDate(slot.date);setStartTime(slot.startsAt);setEndTime(slot.endsAt)}} />}
      <div className="space-y-0.5">
        <h2
          id="training-session-edit-datetime-heading"
          className="text-sm font-semibold tracking-tight text-[var(--foreground)]"
        >
          {t("dateTimeHeading")}
        </h2>
      </div>

      <div
        className={cn(TRAINING_SESSION_EDIT_DATETIME_GRID_CLASS, "[&_input]:min-h-11")}
        data-testid="training-session-edit-datetime-fields"
      >
        <label className="block min-w-0 space-y-1">
          <span className="text-xs font-medium text-[var(--text-2)]">{t("fieldDate")}</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            disabled={!canManage || pending || submitted || saving}
            data-testid="training-session-edit-date"
            className={TRAINING_SESSION_EDIT_DATE_INPUT_CLASS}
          />
        </label>

        <label className="block min-w-0 w-full max-w-40 space-y-1">
          <span className="text-xs font-medium text-[var(--text-2)]">{t("fieldStart")}</span>
          <SceClockField
            value={startTime}
            onChange={(clockText) => setStartTime(clockText)}
            disabled={!canManage || pending || submitted || saving}
            data-testid="training-session-edit-start-time"
            className={cn(TRAINING_FORM_COMPACT_TIME_INPUT_CLASS, "min-h-11 disabled:cursor-not-allowed")}
          />
        </label>

        <label className="block min-w-0 w-full max-w-40 space-y-1">
          <span className="text-xs font-medium text-[var(--text-2)]">{t("fieldEnd")}</span>
          <SceClockField
            value={endTime}
            onChange={(clockText) => setEndTime(clockText)}
            disabled={!canManage || pending || submitted || saving}
            data-testid="training-session-edit-end-time"
            className={cn(TRAINING_FORM_COMPACT_TIME_INPUT_CLASS, "min-h-11 disabled:cursor-not-allowed")}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
        <span data-testid="training-session-edit-series-standard">
          <span className="text-[var(--muted)]">{t("seriesStandard")}:</span> {seriesStandardLine}
        </span>
        {isRescheduled ? (
          <span
            className="inline-flex h-5 items-center rounded-full border border-[var(--blue)]/30 bg-[var(--blue)]/10 px-2 text-[0.65rem] font-medium text-[var(--blue)]"
            data-testid="training-session-edit-rescheduled-badge"
          >
            Abweichend
          </span>
        ) : null}
      </div>

      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={pending || submitted || saving || !date || (date===effectiveDate && startTime===effectiveStartTime && endTime===effectiveEndTime)}
            data-testid="training-session-edit-save"
            className="fca-button-primary inline-flex h-auto min-h-11 max-w-full items-center whitespace-normal gap-1.5 px-3 py-1.5 text-sm"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {t("saving")}
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {submitted || pending ? "Angefragt" : direct?"Direkt verschieben":"Verschiebung anfragen"}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleUseSeriesDefault}
            disabled={pending || submitted || saving}
            data-testid="training-session-edit-use-default"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-[var(--text-2)] transition hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("useSeriesDefault")}
          </button>
        </div>
      )}
    </div>
  );
}
