"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import TaskDescriptionContent from "@/components/admin/aufgaben/TaskDescriptionContent";
import { storedTaskDescriptionIsEmpty } from "@/lib/tasks/task-description";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type FormEventHandler,
  type ReactNode,
} from "react";
import type { ClubStrategyDocumentReferenceDto } from "@/lib/club-development/club-strategy-service";
import { strategySupportingMaterialCounts } from "@/lib/club-development/initiative-delivery-progress-presentation";
import type { ClubStrategyAuthoringDto, ClubStrategyListItemDto } from "@/lib/club-development/club-strategy-service";
import {
  hasPersistedClubStrategy,
} from "@/lib/club-development/club-strategy-presentation";
import { CD_STRATEGY_AUTHORING_COPY } from "@/lib/club-development/product-copy";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import StrategyAssociationLinkEditor, {
  entityRefsFromAuthoring,
} from "./StrategyAssociationLinkEditor";
import StrategyDocumentReferencesSection from "./StrategyDocumentReferencesSection";
import StrategySupportingMaterialsCard from "./StrategySupportingMaterialsCard";
import TaskDescriptionFormField from "@/components/admin/aufgaben/TaskDescriptionFormField";
import type { StrategyTargetOverview } from "@/lib/club-development/strategy-overview";
import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import type { TaskOrgUnitPickerOption } from "@/lib/tasks/task-org-options";
import { ClubStrategyScopeType } from "@prisma/client";
import ClubStrategyOrgUnitScopePicker from "./ClubStrategyOrgUnitScopePicker";
import {
  defaultClubStrategyOrgScopeSelection,
  parseClubStrategyOrgScopeSelection,
} from "@/lib/club-development/club-strategy-org-scope";

type Props = {
  initial: ClubStrategyAuthoringDto;
  titleInHeading?: boolean;
  strategyProgress: Pick<
    ClubStrategyListItemDto,
    | "publicReference"
    | "goalAchievementPercent"
    | "goalAchievementCaption"
    | "goalAchievementCompletedCount"
    | "goalAchievementTotalCount"
    | "deliveryProgressPercent"
    | "deliveryProgressCaption"
  > | null;
  canManage: boolean;
  targets: StrategyTargetOverview[];
  availableMeetings: import("@/lib/linking/types").EntityRef[];
  availableDecisions: import("@/lib/linking/types").EntityRef[];
  orgUnitOptions: TaskOrgUnitPickerOption[];
};

function initialOrgScopeFromAuthoring(dto: ClubStrategyAuthoringDto): string[] {
  if (dto.scopeOrgUnitIds.length > 0) return [...dto.scopeOrgUnitIds];
  if (dto.scopeType === ClubStrategyScopeType.CLUB) return defaultClubStrategyOrgScopeSelection();
  return [];
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function narrativeSnapshot(dto: ClubStrategyAuthoringDto) {
  return {
    situationText: dto.situationText ?? "",
    alignmentText: dto.alignmentText ?? "",
    periodLabel: dto.periodLabel ?? "",
    periodStartsAt: toDateInputValue(dto.periodStartsAt),
    periodEndsAt: toDateInputValue(dto.periodEndsAt),
    nextReviewAt: toDateInputValue(dto.nextReviewAt),
    responsiblePersonId: dto.responsiblePersonId,
  };
}

export default function StrategyAuthoringPanel({
  initial,
  titleInHeading = false,
  canManage,
  availableMeetings,
  availableDecisions,
  orgUnitOptions,
}: Props) {
  const router = useRouter();
  const persisted = hasPersistedClubStrategy(initial);
  const [editing, setEditing] = useState(canManage && !persisted);

  const strategyId = initial.id;
  const strategyPayloadId = strategyId ? { clubStrategyId: strategyId } : {};
  const [strategyTitle, setStrategyTitle] = useState(
    initial.title?.trim() ||
      (initial.scopeOrgUnitLabels[0] ? `Strategie ${initial.scopeOrgUnitLabels[0]}` : "Strategie"),
  );
  const [orgScope, setOrgScope] = useState<string[]>(() => initialOrgScopeFromAuthoring(initial));
  const [situationText, setSituationText] = useState(initial.situationText ?? "");
  const [alignmentText, setAlignmentText] = useState(initial.alignmentText ?? "");
  const [periodLabel, setPeriodLabel] = useState(initial.periodLabel ?? "");
  const [periodStartsAt, setPeriodStartsAt] = useState(toDateInputValue(initial.periodStartsAt));
  const [periodEndsAt, setPeriodEndsAt] = useState(toDateInputValue(initial.periodEndsAt));
  const [nextReviewAt, setNextReviewAt] = useState(toDateInputValue(initial.nextReviewAt));
  const [responsiblePerson, setResponsiblePerson] = useState<PersonPickerResult | null>(
    initial.responsiblePersonId
      ? {
          id: initial.responsiblePersonId,
          firstName: "",
          lastName: "",
          displayName: initial.responsibleLabel ?? "",
          email: null,
          phone: null,
        }
      : null,
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [pendingSave, startSave] = useTransition();
  const [supportingCounts, setSupportingCounts] = useState(() => strategySupportingMaterialCounts(initial));
  const [documentReferences, setDocumentReferences] = useState(initial.documentReferences);

  useEffect(() => {
    if (!editing) {
      setStrategyTitle(initial.title?.trim() || (initial.scopeOrgUnitLabels[0] ? "Strategie "+initial.scopeOrgUnitLabels[0] : "Strategie"));
      setOrgScope(initialOrgScopeFromAuthoring(initial));
      setSituationText(initial.situationText ?? "");
      setAlignmentText(initial.alignmentText ?? "");
      setPeriodLabel(initial.periodLabel ?? "");
      setPeriodStartsAt(toDateInputValue(initial.periodStartsAt));
      setPeriodEndsAt(toDateInputValue(initial.periodEndsAt));
      setNextReviewAt(toDateInputValue(initial.nextReviewAt));
      setResponsiblePerson(
        initial.responsiblePersonId
          ? {
              id: initial.responsiblePersonId,
              firstName: "",
              lastName: "",
              displayName: initial.responsibleLabel ?? "",
              email: null,
              phone: null,
            }
          : null,
      );
    }
    if (!editing) {
      setSupportingCounts(strategySupportingMaterialCounts(initial));
      setDocumentReferences(initial.documentReferences);
    }
  }, [initial, editing]);

  const handleAssociationsSaved = useCallback(
    (counts: { meetings: number; decisions: number }) => {
      setSupportingCounts((prev) => ({
        ...prev,
        meetings: counts.meetings,
        decisions: counts.decisions,
      }));
    },
    [],
  );

  const handleDocumentReferencesChanged = useCallback(
    (refs: ClubStrategyDocumentReferenceDto[]) => {
      setDocumentReferences(refs);
      const accessible = refs.filter((row) => row.presentation.accessible).length;
      setSupportingCounts((prev) => ({ ...prev, documents: accessible }));
    },
    [],
  );


  const unsavedNarrative = useMemo(() => {
    if (!editing) return false;
    const baseline = narrativeSnapshot(initial);
    return (
      situationText !== baseline.situationText ||
      alignmentText !== baseline.alignmentText ||
      periodLabel !== baseline.periodLabel ||
      periodStartsAt !== baseline.periodStartsAt ||
      periodEndsAt !== baseline.periodEndsAt ||
      nextReviewAt !== baseline.nextReviewAt ||
      (responsiblePerson?.id ?? null) !== baseline.responsiblePersonId
    );
  }, [
    editing,
    initial,
    situationText,
    alignmentText,
    periodLabel,
    periodStartsAt,
    periodEndsAt,
    nextReviewAt,
    responsiblePerson,
  ]);

  const onSave: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    if (!canManage) return;
    setSaveError(null);
    setSaveSuccess(false);
    startSave(async () => {
      const result = await clubDevelopmentFetchJson<{ id: string }>("/api/club-development/club-strategy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...strategyPayloadId,
          ...(!titleInHeading && { title: strategyTitle }),
          situationText,
          alignmentText,
          responsiblePersonId: responsiblePerson?.id ?? null,
          periodLabel,
          periodStartsAt: periodStartsAt || null,
          periodEndsAt: periodEndsAt || null,
          nextReviewAt: nextReviewAt || null,
        }),
      });
      if (!result.ok) {
        setSaveError(result.message);
        return;
      }
      if (strategyId) {
        const parsedScope = parseClubStrategyOrgScopeSelection(orgScope);
        const patchOrgUnitIds = parsedScope.kind === "org_units" ? parsedScope.orgUnitIds : [];
        if (parsedScope.kind === "invalid") {
          setSaveError("Bitte mindestens eine Org-Einheit oder Gesamtverein wählen.");
          return;
        }
        const orgResult = await clubDevelopmentFetchJson("/api/club-development/club-strategies", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clubStrategyId: strategyId, orgUnitIds: patchOrgUnitIds }),
        });
        if (!orgResult.ok) {
          setSaveError(orgResult.message);
          return;
        }
      }
      setSaveSuccess(true);
      setEditing(false);
      router.refresh();
    });
  };

  const strategyEditAside =
    canManage && persisted ? (
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)]"
        onClick={() => {
          setSaveSuccess(false);
          setSaveError(null);
          setEditing((v) => !v);
        }}
        data-testid="strategy-edit-toggle"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        {editing ? CD_STRATEGY_AUTHORING_COPY.cancelEditAction : CD_STRATEGY_AUTHORING_COPY.editAction}
      </button>
    ) : null;
  const empty = storedTaskDescriptionIsEmpty(initial.situationText);
  return (
    <div className="min-w-0 space-y-3" data-testid="strategy-authoring-panel">
      <section className="min-w-0" data-testid="strategy-detail-section">
        {editing && canManage ? (
          <form onSubmit={onSave} className="max-w-3xl space-y-4" data-testid="strategy-narrative-form">
            <TaskDescriptionFormField
              key={`strategy-situation-${strategyId}-${editing}`}
              label="Beschreibung"
              optional
              initialStored={initial.situationText}
              inputId="strategy-situation"
              placeholder="Strategie beschreiben …"
              enableMentions
              mentionScope="tenant"
              compact
              onSerializedChange={setSituationText}
            />
            {!!initial.alignmentText && (
            <TaskDescriptionFormField
              key={`strategy-alignment-${strategyId}-${editing}`}
              label={CD_STRATEGY_AUTHORING_COPY.alignmentLabel}
              optional
              initialStored={initial.alignmentText}
              inputId="strategy-alignment"
              placeholder={CD_STRATEGY_AUTHORING_COPY.alignmentPlaceholder}
              enableMentions
              mentionScope="tenant"
              compact
              onSerializedChange={setAlignmentText}
            />
            )}
            <details className="text-sm">
              <summary className="min-h-10 cursor-pointer py-2 text-[var(--sce-primary)]">
                {titleInHeading ? "Verantwortung und Zeitraum" : "Titel, Verantwortung und Zeitraum"}
              </summary>
              <div className="space-y-3">
            {!titleInHeading && <label className="block text-sm">
              <span className="mb-1 block text-xs text-[var(--muted)]">Titel</span>
              <input
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
                value={strategyTitle}
                onChange={(e) => setStrategyTitle(e.target.value)}
                data-testid="strategy-title-input"
              />
            </label>}
            <ClubStrategyOrgUnitScopePicker
              options={orgUnitOptions}
              selectedScope={orgScope}
              onSelectedScopeChange={setOrgScope}
              disabled={pendingSave}
            />
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <MotionMetaField label={CD_STRATEGY_AUTHORING_COPY.responsibleLabel}>
                <PeoplePicker
                  selected={responsiblePerson}
                  onSelect={setResponsiblePerson}
                  onClearSelected={() => setResponsiblePerson(null)}
                />
              </MotionMetaField>
              <MotionMetaField label={CD_STRATEGY_AUTHORING_COPY.periodLabel}>
                <input
                  value={periodLabel}
                  onChange={(e) => setPeriodLabel(e.target.value)}
                  placeholder={CD_STRATEGY_AUTHORING_COPY.periodPlaceholder}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
                  data-testid="strategy-period-label"
                />
              </MotionMetaField>
              <MotionMetaField label={`${CD_STRATEGY_AUTHORING_COPY.periodStartLabel} – ${CD_STRATEGY_AUTHORING_COPY.periodEndLabel}`}>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={periodStartsAt}
                    onChange={(e) => setPeriodStartsAt(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm"
                  />
                  <input
                    type="date"
                    value={periodEndsAt}
                    onChange={(e) => setPeriodEndsAt(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm"
                  />
                </div>
              </MotionMetaField>
              <MotionMetaField label={CD_STRATEGY_AUTHORING_COPY.nextReviewLabel}>
                <input
                  type="date"
                  value={nextReviewAt}
                  onChange={(e) => setNextReviewAt(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-sm"
                  data-testid="strategy-next-review"
                />
              </MotionMetaField>
            </div>
              </div>
            </details>
            <div className="flex flex-wrap items-end justify-end gap-3">
              {strategyEditAside}
            <MotionSaveStatus
              unsaved={unsavedNarrative}
              saveError={saveError}
              saveSuccess={saveSuccess}
              pendingSave={pendingSave}
            />
            </div>
          </form>
        ) : (
          <div data-testid="strategy-narrative-read" className="space-y-2 text-sm">
            {!empty && <TaskDescriptionContent description={initial.situationText ?? ""}/>}
            {initial.alignmentText && <TaskDescriptionContent description={initial.alignmentText}/>}
            {empty && !initial.alignmentText && !canManage && <p>Noch keine Beschreibung</p>}
            {canManage && <button type="button" data-testid="strategy-edit-toggle"
              className="inline-flex min-h-10 items-center gap-2 text-[var(--sce-primary)] hover:underline"
              onClick={() => { setSaveSuccess(false); setSaveError(null); setEditing(true); }}>
              <Pencil size={15} aria-hidden/>{empty && !initial.alignmentText ? "Beschreibung hinzufügen" : "Beschreibung bearbeiten"}
            </button>}
          </div>
        )}
      </section>
      <StrategyDocumentReferencesSection
        key={strategyId ?? "new-strategy"}
        references={documentReferences}
        clubStrategyId={strategyId}
        canManage={canManage}
        editing={canManage}
        onReferencesChanged={handleDocumentReferencesChanged}
      />
      <StrategySupportingMaterialsCard
        meetingCount={supportingCounts.meetings}
        decisionCount={supportingCounts.decisions}
      >
        <StrategyAssociationLinkEditor
          initialMeetingRefs={entityRefsFromAuthoring(initial.meetingRefs)}
          initialDecisionRefs={entityRefsFromAuthoring(initial.decisionRefs)}
          availableMeetings={availableMeetings}
          availableDecisions={availableDecisions}
          canManage={canManage}
          clubStrategyId={strategyId}
          editing={editing && canManage}
          compact
          onAssociationsSaved={handleAssociationsSaved}
        />
      </StrategySupportingMaterialsCard>
    </div>
  );
}

function MotionMetaField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</p>
      {children}
    </div>
  );
}

function MotionSaveStatus({
  unsaved,
  saveError,
  saveSuccess,
  pendingSave,
}: {
  unsaved: boolean;
  saveError: string | null;
  saveSuccess: boolean;
  pendingSave: boolean;
}) {
  return (
    <div className="space-y-2">
      {unsaved ? (
        <p className="text-xs font-medium text-amber-800" data-testid="strategy-unsaved">
          {CD_STRATEGY_AUTHORING_COPY.unsavedNotice}
        </p>
      ) : null}
      {saveSuccess ? (
        <p className="text-xs font-medium text-emerald-700" data-testid="strategy-save-success">
          {CD_STRATEGY_AUTHORING_COPY.saveSuccess}
        </p>
      ) : null}
      {saveError ? <ClubDevelopmentFormError message={saveError} /> : null}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pendingSave}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--sce-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          data-testid="strategy-save"
        >
          {pendingSave ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {CD_STRATEGY_AUTHORING_COPY.saveAction}
        </button>
      </div>
    </div>
  );
}
