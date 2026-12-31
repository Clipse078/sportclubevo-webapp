"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/Button";

type PlacementSettings = {
  orgUnitId: string;
  orgUnitName: string;
  overrideCategoryId: string | null;
  inheritedCategoryName: string | null;
  categories: { id: string; name: string; archived: boolean }[];
};

export default function TeamPlacementMembershipDefaultControl({
  teamId, teamSeasonId,
}: {
  teamId: string;
  teamSeasonId: string;
}) {
  const [opened, setOpened] = useState(false);
  const endpoint = `/api/teams/${encodeURIComponent(teamId)}/team-seasons/${encodeURIComponent(teamSeasonId)}/org-units`;
  return (
    <details
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] md:col-span-2"
      onToggle={event => { if (event.currentTarget.open) setOpened(true); }}
    >
      <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold">
        Mitgliedschaftsvorschlag
      </summary>
      {opened && <PlacementEditor endpoint={endpoint} />}
    </details>
  );
}

function PlacementEditor({ endpoint }: { endpoint: string }) {
  const fieldId = useId();
  const [settings, setSettings] = useState<PlacementSettings | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [requestVersion, setRequestVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [denied, setDenied] = useState(false);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (controller.signal.aborted) return;
        if (response.status === 403) {
          setDenied(true);
          return;
        }
        if (!response.ok) throw new Error("Der Mitgliedschaftsvorschlag konnte nicht geladen werden.");
        const body = await response.json();
        if (controller.signal.aborted) return;
        setSettings(body.settings ?? null);
        setCategoryId(body.settings?.overrideCategoryId ?? "");
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Laden fehlgeschlagen.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, requestVersion]);

  const override = settings?.categories.find(category => category.id === settings.overrideCategoryId);
  const effectiveName = settings?.overrideCategoryId ? (override && !override.archived ? override.name : null) : settings?.inheritedCategoryName;
  const changed = settings !== null && (categoryId || null) !== settings.overrideCategoryId;

  function reload() {
    setError("");
    setNotice("");
    setSettings(null);
    setStale(false);
    setLoading(true);
    setRequestVersion(version => version + 1);
  }

  async function save() {
    if (!settings || !changed || saving || stale) return;
    setSaving(true);
    setError("");
    setNotice("");
    const requestedCategoryId = categoryId || null;
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "membership-default",
          orgUnitId: settings.orgUnitId,
          categoryId: requestedCategoryId,
          expectedCategoryId: settings.overrideCategoryId,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409 || response.status === 403) setStale(true);
        throw new Error(body?.error ?? "Der Mitgliedschaftsvorschlag konnte nicht gespeichert werden.");
      }
      if (body?.overrideCategoryId !== requestedCategoryId) {
        setStale(true);
        throw new Error("Das Speichern wurde nicht bestätigt. Bitte neu laden.");
      }
      setSettings(current => current && { ...current, overrideCategoryId: requestedCategoryId });
      setNotice("Mitgliedschaftsvorschlag gespeichert.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-[var(--border)] px-4 py-3">
      {loading && <p role="status" className="text-sm text-[var(--muted)]">Mitgliedschaftsvorschlag wird geladen…</p>}
      {denied && <p className="text-sm text-[var(--muted)]">Für diese Einstellung ist die Mitgliedschaftsverwaltung erforderlich.</p>}
      {!settings && !loading && !denied && !error && (
        <p className="text-sm text-[var(--muted)]">Es ist keine aktive primäre Organisationseinheit zugeordnet.</p>
      )}
      {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
      {notice && <p role="status" className="text-sm text-[var(--muted)]">{notice}</p>}
      {settings && (
        <>
          <div data-testid="effective-membership-default" className="rounded-lg bg-[var(--surface-2)] p-3 text-sm">
            <p className="font-semibold">{effectiveName ?? "Kein wirksamer Vorschlag"}</p>
            <p className="text-xs text-[var(--muted)]">{settings.overrideCategoryId ? override?.archived ? "Team-Override archiviert · kein automatischer Rückfall" : "Team-Override" : "Standard der primären Organisationseinheit"}{changed ? " · ungespeicherte Auswahl unten" : ""}</p>
          </div>
          <label htmlFor={fieldId} className="block text-sm font-semibold">
            <span className="sr-only">Mitgliedschaftstyp für </span>{settings.orgUnitName}
          </label>
          <select
            id={fieldId}
            aria-describedby={fieldId + "-description"}
            value={categoryId}
            disabled={saving || stale}
            onChange={event => { setCategoryId(event.target.value); setNotice(""); }}
            className="fca-input min-h-11 w-full min-w-0 max-w-full text-base sm:text-sm"
          >
            <option value="">
              {settings.inheritedCategoryName ? `Einheit übernehmen · ${settings.inheritedCategoryName}` : "Einheit übernehmen · kein Vorschlag"}
            </option>
            {settings.categories.map(category => (
              <option value={category.id} key={category.id} disabled={category.archived}>
                {category.name}{category.archived ? " (archiviert)" : ""}
              </option>
            ))}
          </select>
          <p id={fieldId + "-description"} className="text-xs text-[var(--muted)]">
            Gilt für die primäre Organisationseinheit dieser Saison.
          </p>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {(stale || (!settings && error)) && (
          <Button type="button" variant="secondary" size="sm" className="min-h-11" onClick={reload}>
            Neu laden
          </Button>
        )}
        {settings && (
          <Button type="button" variant="primary" size="sm" className="min-h-11" disabled={!changed || saving || stale} onClick={() => void save()}>
            {saving ? "Speichert…" : "Vorschlag speichern"}
          </Button>
        )}
      </div>
    </div>
  );
}
