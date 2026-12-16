"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { useGuardedComposerCancel } from "@/lib/ux/use-guarded-composer-cancel";
import { useSceComposerFormDirty } from "@/lib/ux/use-sce-composer-form-dirty";
import VisibilityScopeSelect, {
  type VisibilityScopeValue,
} from "@/components/admin/shared/VisibilityScopeSelect";
import AllowlistPanel from "@/components/admin/shared/visibility/AllowlistPanel";
import { sceFormSurfaceClasses } from "@/lib/design-system/sce-composer-form-surface";

export type InitiativeFormSuccessPayload = {
  id: string;
  slug: string;
  title: string;
};

type InitiativeFormProps = {
  mode: "create" | "edit";
  layout?: "page" | "composer";
  /** Inline create: compact primary fields; Freigabe/Sichtbarkeit under progressive disclosure. */
  composerCompact?: boolean;
  /** Prioritäten lens: optional backlog priority and expected outcome. */
  prioritaetenFields?: boolean;
  onSuccess?: (initiative: InitiativeFormSuccessPayload) => void | Promise<void>;
  onCancel?: () => void;
  preselectedTargetTitle?: string | null;
  initiativeId?: string;
  defaultValues?: {
    title?: string;
    summary?: string;
    description?: string;
    status?: string;
    owner?: string;
    ownerPersonId?: string;
    dueDate?: string;
    visibilityScope?: VisibilityScopeValue;
    visibleOrgUnitRefs?: string[];
    visibleRoleRefs?: string[];
    visibleUserRefs?: string[];
    visibleTargetGroupRefs?: string[];
  };
};

const STATUS_OPTIONS = [
  { value: "PLANNED", label: "Geplant" },
  { value: "IN_PROGRESS", label: "In Arbeit" },
  { value: "ON_TRACK", label: "On Track" },
  { value: "ON_HOLD", label: "Pausiert" },
  { value: "COMPLETED", label: "Abgeschlossen" },
  { value: "CANCELLED", label: "Abgesagt" },
] as const;

export default function InitiativeForm({
  mode,
  layout = "page",
  composerCompact = false,
  prioritaetenFields = false,
  onSuccess,
  onCancel,
  initiativeId,
  defaultValues,
  preselectedTargetTitle = null,
}: InitiativeFormProps) {
  const router = useRouter();
  const prefix = useId();

  const [title, setTitle] = useState(defaultValues?.title ?? "");
  const [summary, setSummary] = useState(defaultValues?.summary ?? "");
  const [description, setDescription] = useState(defaultValues?.description ?? "");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [backlogPriority, setBacklogPriority] = useState("0");
  const [showAdvancedComposer, setShowAdvancedComposer] = useState(false);
  const [status, setStatus] = useState(defaultValues?.status ?? "PLANNED");
  const [ownerPerson, setOwnerPerson] = useState<PersonPickerResult | null>(
    defaultValues?.ownerPersonId
      ? {
          id: defaultValues.ownerPersonId,
          firstName: "",
          lastName: "",
          displayName: defaultValues.owner ?? null,
          email: null,
          phone: null,
        }
      : defaultValues?.owner
        ? {
            id: "",
            firstName: "",
            lastName: "",
            displayName: defaultValues.owner,
            email: null,
            phone: null,
          }
        : null,
  );
  const [approvalRequired, setApprovalRequired] = useState(false);
  const [approvalRule, setApprovalRule] = useState<"ALL" | "ONE" | "MAJORITY">("ALL");
  const [approverPersonIds, setApproverPersonIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState(defaultValues?.dueDate ?? "");
  const [visibilityScope, setVisibilityScope] = useState<VisibilityScopeValue>(
    defaultValues?.visibilityScope ?? "ORGANISATION",
  );
  const [visibleOrgUnitRefs, setVisibleOrgUnitRefs] = useState<string[]>(
    defaultValues?.visibleOrgUnitRefs ?? [],
  );
  const [visibleRoleRefs, setVisibleRoleRefs] = useState<string[]>(
    defaultValues?.visibleRoleRefs ?? [],
  );
  const [visibleUserRefs, setVisibleUserRefs] = useState<string[]>(
    defaultValues?.visibleUserRefs ?? [],
  );
  const [visibleTargetGroupRefs, setVisibleTargetGroupRefs] = useState<string[]>(
    defaultValues?.visibleTargetGroupRefs ?? [],
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guardedCancel = useGuardedComposerCancel();

  const formSnapshot = useMemo(
    () => ({
      title,
      summary,
      description,
      expectedOutcome,
      backlogPriority,
      status,
      ownerPerson,
      approvalRequired,
      dueDate,
      visibilityScope,
      visibleOrgUnitRefs,
      visibleRoleRefs,
      visibleUserRefs,
      visibleTargetGroupRefs,
    }),
    [
      title,
      summary,
      description,
      expectedOutcome,
      backlogPriority,
      status,
      ownerPerson,
      approvalRequired,
      dueDate,
      visibilityScope,
      visibleOrgUnitRefs,
      visibleRoleRefs,
      visibleUserRefs,
      visibleTargetGroupRefs,
    ],
  );

  const { resetBaseline } = useSceComposerFormDirty(formSnapshot);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);

    if (!title.trim()) {
      setError("Titel ist erforderlich.");
      return;
    }

    setLoading(true);
    try {
      const ownerLabel = ownerPerson?.displayName
        || [ownerPerson?.firstName, ownerPerson?.lastName].filter(Boolean).join(" ")
        || null;
      const parsedBacklogPriority = Number.parseInt(backlogPriority, 10);
      const payload = {
        title: title.trim(),
        summary: summary.trim() || null,
        description: description.trim() || null,
        expectedOutcome: prioritaetenFields ? expectedOutcome.trim() || null : undefined,
        backlogPriority:
          prioritaetenFields && Number.isFinite(parsedBacklogPriority)
            ? Math.trunc(parsedBacklogPriority)
            : undefined,
        status,
        owner: ownerLabel,
        ownerPersonId: ownerPerson?.id?.trim() || null,
        dueDate: dueDate || null,
        approvalRequired,
        approvalRule,
        approverPersonIds: approvalRequired ? approverPersonIds : [],
        visibilityScope,
        visibleOrgUnitRefs: visibilityScope === "RESTRICTED" ? visibleOrgUnitRefs : [],
        visibleRoleRefs: visibilityScope === "RESTRICTED" ? visibleRoleRefs : [],
        visibleUserRefs: visibilityScope === "RESTRICTED" ? visibleUserRefs : [],
        visibleTargetGroupRefs: visibilityScope === "RESTRICTED" ? visibleTargetGroupRefs : [],
      };

      const url = mode === "edit" ? `/api/initiatives/${initiativeId}` : "/api/initiatives";
      const method = mode === "edit" ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? "Fehler beim Speichern.");
        return;
      }

      const data = await res.json().catch(() => ({}));
      const slug = typeof data?.initiative?.slug === "string" ? data.initiative.slug : "";
      const id = typeof data?.initiative?.id === "string" ? data.initiative.id : initiativeId ?? "";
      if (mode === "create" && !id.trim()) {
        setError("Speichern nicht bestätigt. Prüfe die Aufgabenliste vor einem weiteren Versuch.");
        return;
      }
      const savedTitle =
        typeof data?.initiative?.title === "string" ? data.initiative.title : title.trim();
      resetBaseline();
      if (onSuccess) {
        await onSuccess({ id, slug, title: savedTitle });
        return;
      }
      if (mode === "create" && slug) {
        router.push(`/vereinsleitung/initiativen/${slug}`);
      } else {
        router.push("/vereinsleitung/initiativen?status=saved");
      }
      router.refresh();
    } catch {
      setError("Verbindung unterbrochen. Prüfe die Aufgabenliste vor einem weiteren Versuch.");
    } finally {
      setLoading(false);
    }
  }

  const {
    fieldClass,
    labelClass,
    sectionClass,
    sectionTitleClass,
    errorClass,
    cancelButtonClass,
    submitButtonClass,
  } = sceFormSurfaceClasses(layout);

  const showComposerAdvanced = mode === "create" && layout === "composer" && composerCompact;
  const showExtendedDetails = !showComposerAdvanced || showAdvancedComposer;

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-4 [&_input]:min-w-0 [&_select]:min-w-0 [&_textarea]:min-w-0" data-testid="initiative-form">
      {error ? (
        <div className={errorClass + " !text-red-900"} role="alert">
          {error}
        </div>
      ) : null}

      {preselectedTargetTitle ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-2 text-sm text-[var(--foreground)]">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Verknüpftes Ziel
          </span>
          <p className="mt-0.5 font-medium">{preselectedTargetTitle}</p>
        </div>
      ) : null}

      <section className={sectionClass}>
        <h3 className={sectionTitleClass}>Grunddaten</h3>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 [&>div]:min-w-0">
          <div className="md:col-span-2">
            <label htmlFor={prefix+"-title"} className={labelClass}>Titel *</label>
            <input
              id={prefix+"-title"}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="z.B. Website Relaunch"
              className={fieldClass}
              required
            />
          </div>

          {showExtendedDetails && <div className="md:col-span-2">
            <label htmlFor={prefix+"-summary"} className={labelClass}>Zusammenfassung</label>
            <input
              id={prefix+"-summary"}
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Kurze Zusammenfassung…"
              className={fieldClass}
            />
          </div>}

          {showExtendedDetails ? (
            <div className="md:col-span-2">
              <label htmlFor={prefix+"-description"} className={labelClass}>Beschreibung</label>
              <textarea
                id={prefix+"-description"}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ausführliche Beschreibung…"
                rows={4}
                className={fieldClass}
              />
            </div>
          ) : null}

          {prioritaetenFields ? (
            <>
              <div className="md:col-span-2">
                <label htmlFor={prefix+"-outcome"} className={labelClass}>Erwartetes Ergebnis</label>
                <textarea
                  id={prefix+"-outcome"}
                  value={expectedOutcome}
                  onChange={(e) => setExpectedOutcome(e.target.value)}
                  rows={2}
                  className={fieldClass}
                />
              </div>
              {showExtendedDetails && <div>
                <label htmlFor={prefix+"-priority"} className={labelClass}>Priorität (höher = weiter oben)</label>
                <input
                  id={prefix+"-priority"}
                  type="number"
                  value={backlogPriority}
                  onChange={(e) => setBacklogPriority(e.target.value)}
                  className={fieldClass}
                />
              </div>}
            </>
          ) : null}

          {showExtendedDetails && <div>
            <label htmlFor={prefix+"-status"} className={labelClass}>Status</label>
            <select
              id={prefix+"-status"}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={fieldClass}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>}

          <div>
            <label htmlFor={prefix+"-owner"} className={labelClass}>Verantwortlich</label>
            <PeoplePicker
              inputId={prefix+"-owner"}
              selected={ownerPerson}
              onSelect={setOwnerPerson}
              onClearSelected={() => setOwnerPerson(null)}
              placeholder="Person suchen…"
            />
            {ownerPerson?.id ? null : ownerPerson?.displayName ? (
              <p className="mt-1 text-xs text-[var(--muted)]">
                Bestehender Freitext-Verantwortlicher: {ownerPerson.displayName}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor={prefix+"-due"} className={labelClass}>Fällig bis</label>
            <input
              id={prefix+"-due"}
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={fieldClass}
            />
          </div>
        </div>
        {showComposerAdvanced ? (
          <button
            type="button"
            onClick={() => setShowAdvancedComposer((open) => !open)}
            className="mt-2 min-h-11 text-left text-sm font-medium text-[var(--sce-primary)] hover:underline"
            aria-expanded={showAdvancedComposer}
            data-testid="initiative-form-advanced-toggle"
          >
            {showAdvancedComposer ? "Weitere Angaben einklappen" : "Weitere Angaben · Sichtbarkeit: " + ({ORGANISATION:"Verein", PRIVATE:"Privat", RESTRICTED:"Eingeschränkt"})[visibilityScope]}
          </button>
        ) : null}
      </section>

      {mode === "create" && showExtendedDetails ? (
        <section className={sectionClass}>
          <h3 className={sectionTitleClass}>Freigabe (optional)</h3>
          <div className="flex items-center gap-2 text-sm text-[var(--foreground)]">
            <SwitchThumb
              id={prefix+"-approval"}
              checked={approvalRequired}
              onChange={setApprovalRequired}
              aria-label="Freigabe vor Veröffentlichung erforderlich"
            />
            <label htmlFor={prefix+"-approval"} className="cursor-pointer">
              Freigabe vor Veröffentlichung erforderlich
            </label>
          </div>
          {approvalRequired ? (
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor={prefix+"-rule"} className={labelClass}>Freigaberegel</label>
                <select
                  id={prefix+"-rule"}
                  className={fieldClass}
                  value={approvalRule}
                  onChange={(e) => setApprovalRule(e.target.value as typeof approvalRule)}
                >
                  <option value="ALL">Alle müssen zustimmen</option>
                  <option value="ONE">Eine Zustimmung reicht</option>
                  <option value="MAJORITY">Mehrheit</option>
                </select>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Prüfer werden nach dem Erstellen in der Aufgabe bearbeitet und können eingereicht werden.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {showExtendedDetails ? (
      <section className={sectionClass}>
        <h3 className={sectionTitleClass}>Sichtbarkeit</h3>
        <p className="mb-5 text-[12px] text-[var(--muted)]">
          Wer kann diese Aufgabe sehen? Privat und Eingeschränkt
          verbergen diesen Eintrag für nicht berechtigte Benutzer.
        </p>
        <VisibilityScopeSelect value={visibilityScope} onChange={setVisibilityScope} />
        <AllowlistPanel
          visibilityScope={visibilityScope}
          visibleOrgUnitRefs={visibleOrgUnitRefs}
          visibleRoleRefs={visibleRoleRefs}
          visibleUserRefs={visibleUserRefs}
          visibleTargetGroupRefs={visibleTargetGroupRefs}
          onOrgUnitsChange={setVisibleOrgUnitRefs}
          onRolesChange={setVisibleRoleRefs}
          onUsersChange={setVisibleUserRefs}
          onTargetGroupsChange={setVisibleTargetGroupRefs}
        />
      </section>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between [&>button]:min-h-11 [&>button]:justify-center">
        <button
          type="button"
          onClick={() => guardedCancel(() => (onCancel ? onCancel() : router.back()))}
          className={cancelButtonClass}
          data-testid="initiative-form-cancel"
        >
          Abbrechen
        </button>
        <button type="submit" disabled={loading} className={submitButtonClass}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === "create" ? "Aufgabe erstellen" : "Änderungen speichern"}
        </button>
      </div>
    </form>
  );
}
