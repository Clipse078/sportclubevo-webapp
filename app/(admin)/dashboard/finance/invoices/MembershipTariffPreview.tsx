"use client";

import { lazy, Suspense, useCallback, useId, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import type {
  MembershipTariffMapping,
  MembershipTariffOptions,
  MembershipTariffResult,
} from "@/lib/finance/invoicing/membership-tariff-preview";
import { loadMembershipTariffOptions, loadSavedMembershipTariffMappings, previewMembershipTariffs } from "./membership-tariff-actions";

const LazyLinkManager = lazy(() => import("./MembershipTariffLinkManager").then(module => ({ default: module.MembershipTariffLinkManager })));
const blankMapping: MembershipTariffMapping = { categoryId: "", tariffName: "" };
const fieldClass = "min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2";

function actionError(reason: string) {
  switch (reason) {
    case "denied": return "Sie haben keinen Zugriff auf diese Vorschau.";
    case "changed": return "Mitgliedschaftstypen, Tarife oder das Finanzjahr wurden geändert.";
    case "invalid": return "Bitte prüfen Sie das Datum und die Zuordnungen.";
    case "limit": return "Zu viele Zuordnungen oder Mitgliedschaften für eine Vorschau. Wählen Sie weniger Mitgliedschaftstypen.";
    default: return "Die Vorschau ist derzeit nicht verfügbar.";
  }
}

type PreviewProps = { tenantId: string; defaultDay: string };
export function MembershipTariffPreview(props: PreviewProps) {
  return <ScopedMembershipTariffPreview key={props.tenantId} {...props} />;
}

function ScopedMembershipTariffPreview({ tenantId, defaultDay }: PreviewProps) {
  const formId = useId();
  const requestActive = useRef(false);
  const [options, setOptions] = useState<MembershipTariffOptions>();
  const [result, setResult] = useState<MembershipTariffResult>();
  const [error, setError] = useState<string>();
  const [phase, setPhase] = useState<"idle" | "loading" | "preview" | "saved">("idle");
  const [showSettings, setShowSettings] = useState(false);
  const [notice, setNotice] = useState("");
  const [day, setDay] = useState(defaultDay);
  const [mappings, setMappings] = useState([blankMapping]);
  const [savedSelection, setSavedSelection] = useState(false);
  const [includeFamily, setIncludeFamily] = useState(false);

  const clearDenied = useCallback(() => {
    setShowSettings(false);
    setOptions(undefined);
    setResult(undefined);
    setMappings([blankMapping]);
    setSavedSelection(false);
    setIncludeFamily(false);
    setNotice("");
    setError("denied");
  }, []);

  function resetSavedSelection() {
    setMappings([blankMapping]);
    setSavedSelection(false);
    setNotice("Gespeicherte Zuordnungen für den Stichtag erneut übernehmen.");
  }

  function openPreview() {
    if (showSettings) {
      setResult(undefined);
      if (savedSelection) resetSavedSelection();
    }
    setShowSettings(false);
  }

  async function loadOptions() {
    if (requestActive.current) return;
    requestActive.current = true;
    setPhase("loading");
    setNotice("");
    setError(undefined);
    setResult(undefined);
    setOptions(undefined);
    setMappings([blankMapping]);
    setSavedSelection(false);
    setIncludeFamily(false);
    try {
      const response = await loadMembershipTariffOptions(tenantId);
      if (response.ok) {
        setOptions(response.data);
        setDay(response.data.defaultDay);
        setMappings([blankMapping]);
      } else if (response.reason === "denied") {
        clearDenied();
      } else {
        setError(response.reason);
      }
    } catch {
      setError("unavailable");
    } finally {
      requestActive.current = false;
      setPhase("idle");
    }
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options || phase !== "idle" || requestActive.current) return;
    requestActive.current = true;
    setPhase("preview");
    setNotice("");
    setError(undefined);
    setResult(undefined);
    try {
      const response = await previewMembershipTariffs(tenantId, { revision: options.revision, day, mappings, includeFamily });
      if (response.ok) {
        setResult(response.data);
      } else {
        if (response.reason === "denied") clearDenied();
        else {
          setError(response.reason);
          if (response.reason === "changed") setOptions(undefined);
        }
      }
    } catch {
      setError("unavailable");
    } finally {
      requestActive.current = false;
      setPhase("idle");
    }
  }

  async function loadSaved() {
    if (!options || phase !== "idle" || requestActive.current) return;
    requestActive.current = true;
    setPhase("saved"); setError(undefined); setResult(undefined); setNotice("");
    try {
      const response = await loadSavedMembershipTariffMappings(tenantId, { revision: options.revision, day });
      if (response.ok) {
        setMappings(response.data.length ? response.data : [blankMapping]);
        setSavedSelection(true);
        setNotice(response.data.length ? "Gespeicherte Zuordnungen für den Stichtag übernommen." : "Keine wirksamen gespeicherten Zuordnungen für den Stichtag.");
      } else {
        if (response.reason === "denied") clearDenied();
        else {
          setError(response.reason);
          if (response.reason === "changed") setOptions(undefined);
        }
      }
    } catch { setError("unavailable"); }
    finally { requestActive.current = false; setPhase("idle"); }
  }

  function editMappings(next: MembershipTariffMapping[]) {
    setMappings(next);
    setSavedSelection(false);
    setNotice("");
    setResult(undefined);
    setError(undefined);
  }

  return (
    <details
      className="mb-4 rounded-xl border border-[var(--border)]"
      onToggle={(event) => {
        if (event.currentTarget.open && !options && !error && phase === "idle") void loadOptions();
      }}
    >
      <summary className="min-h-11 cursor-pointer px-4 py-3 font-semibold">Mitgliedschaftstypen und Tarife prüfen</summary>
      <div className="space-y-3 border-t border-[var(--border)] p-4 text-sm">
        {error !== "denied" && <div className="flex flex-wrap gap-2" role="group" aria-label="Mitgliedschaftstarife">
          <Button type="button" variant={!showSettings ? "primary" : "secondary"} className="min-h-11" aria-pressed={!showSettings}
            disabled={phase !== "idle"} onClick={openPreview}>Vorschau</Button>
          <Button type="button" variant={showSettings ? "primary" : "secondary"} className="min-h-11" aria-pressed={showSettings}
            disabled={phase !== "idle"} onClick={() => setShowSettings(true)}>Zuordnungen</Button>
        </div>}
        {showSettings && error !== "denied" ? <Suspense fallback={<p role="status">Zuordnungen werden geladen …</p>}>
          <LazyLinkManager key={tenantId} tenantId={tenantId} day={day} onDenied={clearDenied} />
        </Suspense> : <>
        <p className="text-[var(--muted)]">Aktive Mitgliedschaften zählen. Tarifbedingungen, Familienrabatte und Beträge bleiben unberücksichtigt.</p>
        {phase === "loading" && <p role="status">Auswahl wird geladen …</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{actionError(error)}</p>}
        {!options && error && error !== "denied" && (
          <Button type="button" variant="secondary" onClick={() => void loadOptions()}>Auswahl neu laden</Button>
        )}
        {options && (!options.tariffs.length || !options.categories.length) && (
          <p>Für die Vorschau braucht es aktive Mitgliedschaftstypen und mindestens einen gespeicherten Tarif.</p>
        )}
        {!!options?.tariffs.length && !!options.categories.length && (
          <form onSubmit={preview} className="space-y-3">
            <fieldset disabled={phase !== "idle"} className="min-w-0 space-y-3">
              <legend className="mb-2 font-semibold">Finanzjahr {options.year}</legend>
              <label className="block max-w-52 space-y-1">
                <span>Stichtag</span>
                <input
                  type="date" lang="de-CH" value={day} onChange={(event) => {
                    setDay(event.target.value);
                    if (savedSelection) resetSavedSelection();
                    else setNotice("");
                    setResult(undefined);
                    setError(undefined);
                  }} min={options.firstDay} max={options.lastDay} required className={fieldClass}
                />
              </label>
              {mappings.map((mapping, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <div className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
                    <label htmlFor={`${formId}-category-${index}`}>Mitgliedschaftstyp{mappings.length > 1 ? ` ${index + 1}` : ""}</label>
                    <select id={`${formId}-category-${index}`} required value={mapping.categoryId} className={fieldClass} onChange={(event) => {
                      editMappings(mappings.map((item, i) => i === index ? { ...item, categoryId: event.target.value } : item));
                    }}>
                      <option value="">Typ auswählen</option>
                      {options.categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                  </div>
                  <div className={mappings.length === 1 ? "col-span-2 min-w-0 space-y-1 sm:col-span-1" : "min-w-0 space-y-1"}>
                    <label htmlFor={`${formId}-tariff-${index}`}>Tarif{mappings.length > 1 ? ` ${index + 1}` : ""}</label>
                    <select id={`${formId}-tariff-${index}`} required value={mapping.tariffName} className={fieldClass} onChange={(event) => {
                      editMappings(mappings.map((item, i) => i === index ? { ...item, tariffName: event.target.value } : item));
                    }}>
                      <option value="">Tarif auswählen</option>
                      {options.tariffs.map(({ name }) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </div>
                  {mappings.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11"
                      aria-label={`Zuordnung ${index + 1} entfernen`}
                      onClick={() => editMappings(mappings.filter((_, i) => i !== index))}>
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
              {options.canReviewFamily && <SwitchToggle
                id={`${formId}-family`} label="Familienbeziehungen prüfen"
                description="Prüft aktuell hinterlegte Bezugspersonen, keine Rechnungsempfänger oder Rabatte."
                checked={includeFamily} disabled={phase !== "idle"}
                onChange={checked => { setIncludeFamily(checked); setResult(undefined); setError(undefined); }}
              />}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="min-h-11">Vorschau berechnen</Button>
                <Button type="button" variant="secondary" className="min-h-11" onClick={() => void loadSaved()}>Gespeicherte übernehmen</Button>
                {mappings.length < options.maxMappings && (
                  <Button type="button" variant="secondary" className="min-h-11"
                    onClick={() => editMappings([...mappings, blankMapping])}>Zuordnung hinzufügen</Button>
                )}
              </div>
            </fieldset>
          </form>
        )}
        {phase === "preview" && <p role="status">Vorschau wird berechnet …</p>}
        {phase === "saved" && <p role="status">Gespeicherte Zuordnungen werden geladen …</p>}
        {result && (
          <section className="rounded-lg border border-[var(--border)] p-3" aria-label="Tarifvorschau">
            <p role="status" className="flex flex-wrap gap-x-3 gap-y-1 font-semibold">
              <span>{result.people} {result.people === 1 ? "Person" : "Personen"} in der Auswahl</span>
              <span className={result.conflicts > 0 ? "text-[var(--sce-color-status-warning)]" : "text-[var(--muted)]"}>
                {result.conflicts} mit überschneidenden Grund- oder Befreiungstarifen
              </span>
            </p>
            {result.multiMembershipPeople > 0 && <div className="mt-2 text-[var(--muted)]">
              {result.multiMembershipPeople} mit mehreren Mitgliedschaftstypen
              {result.duplicateMatchPeople > 0 && ` · ${result.duplicateMatchPeople} mit mehrfach passendem Tarif (einmal gezählt)`}
            </div>}
            <ul className="mt-2 divide-y divide-[var(--border)]">
              {result.rows.map((row) => (
                <li key={row.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                  <span className="min-w-0 break-words"><strong>{row.name}</strong> · {row.kind} · {row.period}</span>
                  <span>{row.matches} {row.matches === 1 ? "Zuordnung" : "Zuordnungen"}{row.conflicts > 0 && ` · ${row.conflicts} prüfen`}</span>
                </li>
              ))}
            </ul>
            {result.familyReview && <div className="mt-3 border-t border-[var(--border)] pt-3" aria-label="Familienprüfung">
              <h3 className="font-semibold">Familienbeziehungen</h3>
              {result.familyReview.status === "limit" ? <p role="status" className="mt-1 text-[var(--sce-color-status-warning)]">Zu viele Beziehungen für eine vollständige Familienprüfung. Engere Auswahl verwenden.</p> : <>
                <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-3">
                  <div><dt className="text-[var(--muted)]">Mit Bezugsperson</dt><dd className="text-lg font-semibold tabular-nums">{result.familyReview.linkedPeople}</dd></div>
                  <div><dt className="text-[var(--muted)]">Gemeinsame Bezugspersonen</dt><dd className="text-lg font-semibold tabular-nums">{result.familyReview.sharedContacts}</dd></div>
                  <div><dt className="text-[var(--muted)]">Mehrere Bezugspersonen</dt><dd className={`text-lg font-semibold tabular-nums ${result.familyReview.multipleContacts > 0 ? "text-[var(--sce-color-status-warning)]" : ""}`}>{result.familyReview.multipleContacts}</dd></div>
                </dl>
                <p className="mt-2 text-[var(--muted)]">Gemeinsam: eine eindeutig verknüpfte Bezugsperson mit mindestens zwei ausgewählten Personen (einschliesslich der Bezugsperson, falls ausgewählt). Keine Haushalts- oder Zahlungszuordnung.</p>
              </>}
            </div>}
          </section>
        )}
        </>}
      </div>
    </details>
  );
}
