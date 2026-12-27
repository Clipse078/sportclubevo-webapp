"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import type { RequirementPersonOption } from "@/lib/requirements/person-search";
import { previewRequirementDraftAudienceAction } from "@/app/(admin)/dashboard/aufgaben/requirement-actions";
import type { RequirementAudienceSelection } from "@/lib/requirements/types";
import {
  normalizeRequirementAudienceSelection,
  requirementAudienceSelectionHasContent,
} from "@/lib/requirements/requirement-audience-selection";
import type {
  RequirementAudienceComposition,
  RequirementAudienceConnector,
  RequirementAudienceTermType,
} from "@/lib/requirements/requirement-audience-composition-model";
import { SceRecipientSelector } from "@/components/sce/recipient/SceRecipientSelector";
import { SCE_RECIPIENT_SELECTOR_REQUIREMENT } from "@/lib/sce/recipient/sce-recipient-selector-config";
import { SceSelectorEntityIcon } from "@/components/sce/list-selector/SceSelectorEntityIcon";
import type { SceSelectorPick } from "@/lib/sce/list-selector/types";
import { sceSelectorPickKey } from "@/lib/sce/list-selector/types";

export type { RequirementAudienceSelection };

type KnownLabels = {
  teams: Record<string, string>;
  orgUnits: Record<string, string>;
  roles: Record<string, string>;
  targetGroups: Record<string, string>;
};

const EMPTY_KNOWN_PERSONS: RequirementPersonOption[] = [];

type StructuralExpansionMeta = Record<string, { personCount?: number }>;

type Props = {
  value: RequirementAudienceSelection;
  onChange: (value: RequirementAudienceSelection) => void;
  knownLabels?: KnownLabels;
  initialKnownPersons?: RequirementPersonOption[];
  disabled?: boolean;
};

function termKindLabel(type: RequirementAudienceTermType): string {
  if (type === "ORG_UNIT") return "Organisation";
  if (type === "TEAM") return "Team";
  if (type === "ROLE") return "Rolle";
  if (type === "TARGET_GROUP") return "Zielgruppe";
  return "Person";
}

function resolveLabel(
  type: RequirementAudienceTermType,
  id: string,
  labels: KnownLabels,
  knownPersons: Record<string, RequirementPersonOption>,
): string {
  if (type === "PERSON") return knownPersons[id]?.displayName ?? id;
  if (type === "TEAM") return labels.teams[id] ?? id;
  if (type === "ORG_UNIT") return labels.orgUnits[id] ?? id;
  if (type === "ROLE") return labels.roles[id] ?? id;
  return labels.targetGroups[id] ?? id;
}

export default function RequirementAudienceBuilder({
  value,
  onChange,
  knownLabels,
  initialKnownPersons = EMPTY_KNOWN_PERSONS,
  disabled,
}: Props) {
  const [pickedLabels, setLabels] = useState<KnownLabels>({ teams: {}, orgUnits: {}, roles: {}, targetGroups: {} });
  const labels: KnownLabels = {
    teams: { ...pickedLabels.teams, ...knownLabels?.teams },
    orgUnits: { ...pickedLabels.orgUnits, ...knownLabels?.orgUnits },
    roles: { ...pickedLabels.roles, ...knownLabels?.roles },
    targetGroups: { ...pickedLabels.targetGroups, ...knownLabels?.targetGroups },
  };
  const [structuralMeta, setStructuralMeta] = useState<StructuralExpansionMeta>({});
  const [includePickerOpen, setIncludePickerOpen] = useState(false);
  const [excludePickerOpen, setExcludePickerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [nextConnector, setNextConnector] = useState<RequirementAudienceConnector>("AND");
  const [pickedPersons, setKnownPersons] = useState<Record<string, RequirementPersonOption>>({});
  const knownPersons = { ...pickedPersons };
  for (const person of initialKnownPersons) {
    knownPersons[person.personId] = person;
  }

  const [previewState, setPreviewState] = useState<{
    audience: RequirementAudienceSelection;
    includePersonRows: boolean;
    attempt: number;
    resolvedTotal: number;
    persons: Array<{ personId: string; displayName: string; secondary: string | null }>;
    loading: boolean;
    error: string | null;
  } | null>(null);

  const normalized = useMemo(() => normalizeRequirementAudienceSelection(value), [value]);
  const composition = normalized.composition;

  const hasAudiences = requirementAudienceSelectionHasContent(normalized);

  // The rendered data belongs to this exact audience and display mode. Do not
  // show a previous private recipient list while a new authority check is pending.
  const preview = previewState?.audience === normalized && previewState.includePersonRows === previewOpen && previewState.attempt === previewAttempt
    ? previewState
    : { resolvedTotal: 0, persons: [], loading: hasAudiences, error: null };

  useEffect(() => {
    if (!hasAudiences) return undefined;
    let cancelled = false;
    const key = { audience: normalized, includePersonRows: previewOpen, attempt: previewAttempt };
    const loading = { ...key, resolvedTotal: 0, persons: [], loading: true, error: null };
    const handle = setTimeout(async () => {
      try {
        const result = await previewRequirementDraftAudienceAction(normalized, {
          includePersonRows: previewOpen,
        });
        if (cancelled) return;
        if (!result.ok) {
          setPreviewState({ ...loading, loading: false, error: result.message });
          return;
        }
        setPreviewState({
          ...key,
          resolvedTotal: result.preview.resolvedTotal,
          persons: previewOpen ? result.preview.persons : [],
          loading: false,
          error: null,
        });
      } catch {
        if (!cancelled) {
          setPreviewState({ ...loading, loading: false, error: "Empfänger konnten nicht geprüft werden. Bitte erneut versuchen." });
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [normalized, hasAudiences, previewOpen, previewAttempt]);

  function patchComposition(nextComposition: RequirementAudienceComposition | null) {
    onChange(
      normalizeRequirementAudienceSelection({
        ...value,
        composition: nextComposition,
      }),
    );
  }

  function applyIncludePicks(picks: SceSelectorPick[]) {
    if (picks.length === 0) {
      setIncludePickerOpen(false);
      return;
    }

    const base =
      composition ??
      ({
        version: 1,
        conditions: [],
        excludePersonIds: normalized.excludePersonIds,
      } satisfies RequirementAudienceComposition);

    const nextConditions = [...base.conditions];
    const nextLabels = { ...pickedLabels };
    const nextKnownPersons = { ...pickedPersons };
    const nextStructuralMeta = { ...structuralMeta };

    for (const pick of picks) {
      if (
        pick.type !== "PERSON" &&
        pick.type !== "TEAM" &&
        pick.type !== "ORG_UNIT" &&
        pick.type !== "ROLE" &&
        pick.type !== "TARGET_GROUP"
      ) {
        continue;
      }

      nextConditions.push({
        connector: nextConditions.length === 0 ? undefined : nextConnector,
        term: { type: pick.type, id: pick.id },
      });

      if (pick.type === "PERSON") {
        nextKnownPersons[pick.id] = {
          personId: pick.id,
          firstName: pick.label.split(" ")[0] ?? pick.label,
          lastName: pick.label.split(" ").slice(1).join(" "),
          displayName: pick.label,
          email: pick.description ?? null,
        };
      }
      if (pick.type === "TEAM") {
        nextLabels.teams = { ...nextLabels.teams, [pick.id]: pick.label };
        const count = pick.metadata?.expansionPersonCount;
        if (typeof count === "number") {
          nextStructuralMeta[`TEAM:${pick.id}`] = { personCount: count };
        }
      }
      if (pick.type === "ORG_UNIT") {
        nextLabels.orgUnits = { ...nextLabels.orgUnits, [pick.id]: pick.label };
        const count = pick.metadata?.expansionPersonCount;
        if (typeof count === "number") {
          nextStructuralMeta[`ORG_UNIT:${pick.id}`] = { personCount: count };
        }
      }
      if (pick.type === "ROLE") {
        nextLabels.roles = { ...nextLabels.roles, [pick.id]: pick.label };
        const count = pick.metadata?.expansionPersonCount;
        if (typeof count === "number") {
          nextStructuralMeta[`ROLE:${pick.id}`] = { personCount: count };
        }
      }
      if (pick.type === "TARGET_GROUP") {
        nextLabels.targetGroups = { ...nextLabels.targetGroups, [pick.id]: pick.label };
        const count = pick.metadata?.expansionPersonCount;
        if (typeof count === "number") {
          nextStructuralMeta[`TARGET_GROUP:${pick.id}`] = { personCount: count };
        }
      }
    }

    setLabels(nextLabels);
    setKnownPersons(nextKnownPersons);
    setStructuralMeta(nextStructuralMeta);
    patchComposition({ ...base, conditions: nextConditions });
    setIncludePickerOpen(false);
  }

  function applyExcludePicks(picks: SceSelectorPick[]) {
    const personIds = picks.filter((p) => p.type === "PERSON").map((p) => p.id);
    if (personIds.length === 0) {
      setExcludePickerOpen(false);
      return;
    }

    const base =
      composition ??
      ({
        version: 1,
        conditions: [],
        excludePersonIds: [],
      } satisfies RequirementAudienceComposition);

    const nextKnownPersons = { ...pickedPersons };
    for (const pick of picks) {
      if (pick.type !== "PERSON") continue;
      nextKnownPersons[pick.id] = {
        personId: pick.id,
        firstName: pick.label.split(" ")[0] ?? pick.label,
        lastName: pick.label.split(" ").slice(1).join(" "),
        displayName: pick.label,
        email: pick.description ?? null,
      };
    }
    setKnownPersons(nextKnownPersons);

    patchComposition({
      ...base,
      excludePersonIds: [...new Set([...base.excludePersonIds, ...personIds])],
    });
    setExcludePickerOpen(false);
  }

  function removeCondition(index: number) {
    if (!composition) return;
    const next = composition.conditions.filter((_, i) => i !== index);
    if (next.length > 0 && next[0]) {
      next[0] = { ...next[0], connector: undefined };
    }
    patchComposition({ ...composition, conditions: next });
  }

  function setConditionConnector(index: number, connector: RequirementAudienceConnector) {
    if (!composition || index === 0) return;
    const next = composition.conditions.map((row, i) =>
      i === index ? { ...row, connector } : row,
    );
    patchComposition({ ...composition, conditions: next });
  }

  function removeExclude(personId: string) {
    if (!composition) return;
    patchComposition({
      ...composition,
      excludePersonIds: composition.excludePersonIds.filter((id) => id !== personId),
    });
  }

  const committedIncludeKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const row of composition?.conditions ?? []) {
      keys.add(sceSelectorPickKey(row.term.type, row.term.id));
    }
    return keys;
  }, [composition]);

  const committedExcludeKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const id of composition?.excludePersonIds ?? []) {
      keys.add(sceSelectorPickKey("PERSON", id));
    }
    return keys;
  }, [composition]);

  const compositionJson = composition ? JSON.stringify(composition) : "";

  return (
    <section className="space-y-4" data-testid="requirement-audience-builder">
      <div>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">Empfänger</h3>
        <p className="mt-0.5 text-xs text-[var(--text-2)]">
          Wer soll die Anforderung bestätigen? Nur Personen bestätigen individuell — Teams,
          Organisationen, Rollen und Zielgruppen legen fest, welche Personen gemeint sind.
        </p>
      </div>

      <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-1)]/40 p-3">
        {(composition?.conditions ?? []).length === 0 ? (
          <p className="text-xs text-[var(--muted)]">Noch keine Empfängerregeln.</p>
        ) : (
          <ul className="space-y-1">
            {(composition?.conditions ?? []).map((row, index) => {
              const label = resolveLabel(row.term.type, row.term.id, labels, knownPersons);
              const count = structuralMeta[`${row.term.type}:${row.term.id}`]?.personCount;
              const expansionHint =
                typeof count === "number"
                  ? count === 1
                    ? "Erweiterung: 1 Person"
                    : `Erweiterung: ${count} Personen`
                  : row.term.type !== "PERSON"
                    ? "Erweiterung: Personen"
                    : null;
              return (
                <li key={`${row.term.type}:${row.term.id}:${index}`} className="space-y-1">
                  {index > 0 ? (
                    <div className="flex justify-center py-0.5">
                      <label className="sr-only" htmlFor={`requirement-audience-connector-${index}`}>
                        Verknüpfung zur vorherigen Bedingung
                      </label>
                      <select
                        id={`requirement-audience-connector-${index}`}
                        className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-2)]"
                        value={row.connector ?? "OR"}
                        disabled={disabled}
                        onChange={(event) =>
                          setConditionConnector(
                            index,
                            event.target.value === "AND" ? "AND" : "OR",
                          )
                        }
                        data-testid={`requirement-audience-connector-${index}`}
                      >
                        <option value="AND">UND</option>
                        <option value="OR">ODER</option>
                      </select>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-start gap-2">
                    <span
                      className="inline-flex max-w-full flex-col gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 py-1.5 pl-2 pr-1 text-xs"
                      data-testid={`requirement-recipient-chip-${sceSelectorPickKey(row.term.type, row.term.id)}`}
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <SceSelectorEntityIcon type={row.term.type} size={16} />
                        <span className="min-w-0 truncate font-medium text-[var(--foreground)]">
                          {label}
                        </span>
                        <span className="text-[var(--muted)]">·</span>
                        <span className="text-[var(--text-2)]">{termKindLabel(row.term.type)}</span>
                        {!disabled ? (
                          <button
                            type="button"
                            className="ml-auto inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--surface-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                            aria-label={`${label} entfernen`}
                            onClick={() => removeCondition(index)}
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ) : null}
                      </span>
                      {expansionHint ? (
                        <span className="pl-5 text-[10px] leading-tight text-[var(--muted)]">
                          {expansionHint}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {!disabled ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="inline-flex items-center gap-1 text-[10px] text-[var(--muted)]">
              Verknüpfung für nächste Regel
              <select
                className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-xs"
                value={nextConnector}
                onChange={(event) =>
                  setNextConnector(event.target.value === "OR" ? "OR" : "AND")
                }
                data-testid="requirement-audience-next-connector"
              >
                <option value="AND">UND</option>
                <option value="OR">ODER</option>
              </select>
            </label>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border)] px-2 py-1 text-xs font-medium text-[var(--primary)] hover:bg-[var(--surface-2)]"
              onClick={() => setIncludePickerOpen(true)}
              data-testid="requirement-recipient-add"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Empfänger hinzufügen
            </button>
          </div>
        ) : null}
      </div>

      {(composition?.excludePersonIds.length ?? 0) > 0 || !disabled ? (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-2)]">
            AUSGESCHLOSSEN
          </h4>
          <div className="flex flex-wrap gap-2">
            {(composition?.excludePersonIds ?? []).map((personId) => (
              <span
                key={personId}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-2)]/60 py-1 pl-2 pr-1 text-xs"
              >
                <SceSelectorEntityIcon type="PERSON" size={16} />
                <span>{knownPersons[personId]?.displayName ?? personId}</span>
                {!disabled ? (
                  <button
                    type="button"
                    className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--surface-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                    aria-label="Ausschluss entfernen"
                    onClick={() => removeExclude(personId)}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
              </span>
            ))}
            {!disabled ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border)] px-2 py-1 text-xs font-medium text-[var(--primary)] hover:bg-[var(--surface-2)]"
                onClick={() => setExcludePickerOpen(true)}
                data-testid="requirement-audience-exclude-add"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Ausschluss
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {hasAudiences ? (
        <div
          className="space-y-3 rounded-lg border-2 border-[var(--primary)]/25 bg-[var(--surface-2)]/50 p-4 shadow-sm"
          data-testid="requirement-audience-result-panel"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-2)]">
            Ergebnis
          </p>
          {preview.loading ? (
            <p role="status" className="text-sm text-[var(--text-2)]">Empfänger werden berechnet…</p>
          ) : preview.error ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-[var(--destructive)]">{preview.error}</p>
              <button
                type="button"
                className="inline-flex min-h-10 items-center rounded-md border border-[var(--border)] px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                onClick={() => setPreviewAttempt((attempt) => attempt + 1)}
              >
                Erneut prüfen
              </button>
            </div>
          ) : (
            <>
              <p
                className="text-2xl font-bold tabular-nums text-[var(--foreground)]"
                data-testid="requirement-audience-preview"
              >
                {preview.resolvedTotal}{" "}
                {preview.resolvedTotal === 1 ? "Person" : "Personen"}
              </p>
              {preview.resolvedTotal === 0 ? (
                <div className="space-y-2">
                  <p className="text-sm text-[var(--text-2)]">
                    Diese Auswahl enthält aktuell keine Personen.
                  </p>
                  <p
                    className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-100"
                    data-testid="requirement-audience-zero-warning"
                  >
                    Mit dieser Kombination muss aktuell niemand bestätigen.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-[var(--text-2)]">
                  {preview.resolvedTotal === 1
                    ? "1 Person muss diese Anforderung individuell bestätigen."
                    : `${preview.resolvedTotal} Personen müssen diese Anforderung individuell bestätigen.`}
                </p>
              )}
            </>
          )}
          {previewOpen || preview.loading || preview.resolvedTotal > 0 ? (
            <button
              type="button"
              className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-[var(--primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
              aria-expanded={previewOpen}
              onClick={() => { setPreviewOpen((open) => !open); setPreviewAttempt((attempt) => attempt + 1); }}
              data-testid="requirement-audience-preview-toggle"
            >
              {previewOpen ? "Personen ausblenden" : "Personen anzeigen"}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${previewOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
          ) : null}
          {previewOpen && !preview.loading && !preview.error && preview.persons.length > 0 ? (
            <ul
              className="max-h-48 space-y-1 overflow-y-auto border-t border-[var(--border)]/60 pt-2 text-sm"
              data-testid="requirement-audience-preview-list"
            >
              {preview.persons.map((person) => (
                <li
                  key={person.personId}
                  className="flex justify-between gap-2 border-t border-[var(--border)]/40 pt-1 first:border-t-0 first:pt-0"
                >
                  <span>{person.displayName}</span>
                  {person.secondary ? (
                    <span className="truncate text-xs text-[var(--muted)]">{person.secondary}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <SceRecipientSelector
        profile={SCE_RECIPIENT_SELECTOR_REQUIREMENT}
        open={includePickerOpen}
        onOpenChange={setIncludePickerOpen}
        mode="multiple"
        committedKeys={committedIncludeKeys}
        onConfirm={applyIncludePicks}
        disabled={disabled}
        testIdPrefix="requirement-recipient-selector"
      />

      <SceRecipientSelector
        profile={{
          ...SCE_RECIPIENT_SELECTOR_REQUIREMENT,
          sourceTypes: ["PERSON"],
          dialogTitle: "Person ausschliessen",
          dialogDescription: "Diese Person soll die Anforderung nicht erhalten.",
          addButtonLabel: "Ausschluss hinzufügen",
        }}
        open={excludePickerOpen}
        onOpenChange={setExcludePickerOpen}
        mode="multiple"
        committedKeys={committedExcludeKeys}
        onConfirm={applyExcludePicks}
        disabled={disabled}
        testIdPrefix="requirement-exclude-selector"
      />

      <input type="hidden" name="audiencePersonIds" value={normalized.personIds.join(",")} />
      <input type="hidden" name="audienceTeamIds" value={normalized.teamIds.join(",")} />
      <input type="hidden" name="audienceOrgUnitIds" value={normalized.orgUnitIds.join(",")} />
      <input type="hidden" name="audienceRoleIds" value={normalized.roleIds.join(",")} />
      <input type="hidden" name="audienceTargetGroupIds" value={normalized.targetGroupIds.join(",")} />
      <input type="hidden" name="audienceExcludePersonIds" value={normalized.excludePersonIds.join(",")} />
      <input type="hidden" name="audienceCompositionJson" value={compositionJson} />
    </section>
  );
}
