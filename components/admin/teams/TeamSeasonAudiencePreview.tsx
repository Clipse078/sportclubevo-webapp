"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

type Props = { teamId: string; teamSeasonId: string; primaryOrgUnitId: string };
type Counts = { total: number; viaGuardian: number };

export default function TeamSeasonAudiencePreview({ teamId, teamSeasonId, primaryOrgUnitId }: Props) {
  const [pending, setPending] = useState(false);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function calculate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setCounts(null);
    setError(null);
    try {
      const query = new URLSearchParams({ primaryOrgUnitId });
      const response = await fetch(
        `/api/teams/${encodeURIComponent(teamId)}/team-seasons/${encodeURIComponent(teamSeasonId)}/audience-preview?${query}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError(response.status === 403
          ? "Für die Zielgruppenvorschau fehlt die Berechtigung."
          : response.status === 404
            ? "Teamzuordnung prüfen und Seite neu laden."
            : "Vorschau vorübergehend nicht verfügbar. Erneut versuchen.");
        return;
      }
      const { total, viaGuardian } = await response.json() as Counts;
      if (!Number.isSafeInteger(total) || total < 0 ||
          !Number.isSafeInteger(viaGuardian) || viaGuardian < 0 || viaGuardian > total) {
        throw new Error("Invalid audience counts");
      }
      if (!controller.signal.aborted) setCounts({ total, viaGuardian });
    } catch {
      if (!controller.signal.aborted) setError("Vorschau vorübergehend nicht verfügbar. Erneut versuchen.");
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2 border-t border-[var(--border)] pt-3">
      <Button type="button" variant="secondary" className="min-h-11 max-w-full whitespace-normal" onClick={calculate} disabled={pending}>
        {pending ? "Vorschau wird berechnet …" : "Team-Zielgruppe prüfen"}
      </Button>
      <p className="text-xs text-[var(--muted)]">Vereinsinformation in der App · Freigegebener Saisonkader und Trainerteam.</p>
      <div role="status" className="text-sm">
        {counts && (
          <>
            <strong>{counts.total} {counts.total === 1 ? "erreichbares Konto" : "erreichbare Konten"}</strong>
            {counts.viaGuardian > 0 && <span> · davon {counts.viaGuardian} über Erziehungsberechtigte</span>}
          </>
        )}
        {pending && <span className="sr-only">Vorschau wird berechnet.</span>}
      </div>
      {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
    </div>
  );
}
