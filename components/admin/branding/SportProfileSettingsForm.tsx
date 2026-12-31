"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { recommendedStandings, sportProfileLabel } from "@/lib/tenant-runtime/sport-offer-profile";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { SectionCard } from "@/components/ui/page/SectionCard";
import { SportMeetingRoomGlyph, SportVenueGlyph } from "@/components/design-system/icons/SportProfileGlyph";
import { knownTenantSport, SPORT_CATEGORY_OPTIONS } from "@/lib/tenant-runtime/sport-profile";

export default function SportProfileSettingsForm({ initialSport, canRegisterTeam = false }: { initialSport: string | null; canRegisterTeam?: boolean }) {
  const router = useRouter();
  const field = useId();
  const busy = useRef(false);
  const [saved, setSaved] = useState(initialSport);
  const [choice, setChoice] = useState(initialSport ?? "");
  const [pending, setPending] = useState(false);
  const [receipt, setReceipt] = useState<"saved" | "conflict" | "error" | null>(null);
  const isLegacyChoice = Boolean(choice && !SPORT_CATEGORY_OPTIONS.some(option => option.value === choice));
  const knownSport = knownTenantSport(choice);
  const canSave = !pending && (choice || null) !== saved && !isLegacyChoice;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || busy.current) return;
    busy.current = true;
    setPending(true);
    setReceipt(null);
    const sportCategory = choice || null;
    try {
      const response = await fetch("/api/branding/sport-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedSportCategory: saved, sportCategory }),
      });
      if (response.status === 409) {
        setReceipt("conflict");
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.sportCategory !== sportCategory) {
        setReceipt("error");
        return;
      }
      setSaved(sportCategory);
      setReceipt("saved");
    } catch {
      setReceipt("error");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <SectionCard title="Sportprofil">
      <form onSubmit={submit} className="grid min-w-0 items-start gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <label htmlFor={field} className="block text-sm font-semibold">Sportart des Vereins</label>
          <select id={field} value={choice} disabled={pending}
            className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base"
            onChange={event => { setChoice(event.target.value); setReceipt(null); }}
          >
            {saved && !SPORT_CATEGORY_OPTIONS.some(option => option.value === saved) &&
              <option value={saved}>Bisherige Angabe</option>}
            <option value="">Sportneutral</option>
            {SPORT_CATEGORY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <ul aria-label="Symbole im Sportprofil" className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 rounded-lg bg-[var(--surface-2)] p-3 text-sm">
          <li className="flex min-w-0 items-center gap-2">
            <SportVenueGlyph sport={choice || null} />
            {knownSport === "FOOTBALL" ? "Fussballplatz" : knownSport === "BASKETBALL" ? "Basketballfeld" : "Spielstätte"}
          </li>
          <li className="flex min-w-0 items-center gap-2"><SportMeetingRoomGlyph /> Sitzungszimmer</li>
        </ul>
        <div data-testid="sport-profile-onboarding" className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 md:col-span-2 space-y-2">
          <p className="text-sm font-semibold">Vereinskonfiguration · {sportProfileLabel(choice)}</p>
          <dl className="grid min-w-0 gap-2 sm:grid-cols-3 text-sm">
            <div><dt className="text-xs text-[var(--muted)]">Training</dt><dd>Keine Rangliste als Standard</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Turnierbetrieb</dt><dd>Einzelspiele und Rangliste ausgeblendet</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Ligabetrieb</dt><dd>Rangliste {recommendedStandings(choice, "COMPETITION", false) ? "als Vorschlag aktiv" : "als Vorschlag aus"} · passende Datenquelle nötig</dd></div>
          </dl>
          <p className="text-xs text-[var(--muted)]">Neue Teams bleiben privat, bestehende Teams und Zugriffsrechte werden nicht verändert. Jede Saison kann ihre Vorschläge überschreiben.</p>
          {canRegisterTeam && !canSave && !pending && receipt !== "conflict" && <Link href="/dashboard/teams/register" className="inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold">Team konfigurieren</Link>}
        </div>
        <div className="space-y-2 md:col-span-2">
          <Button type="submit" variant="primary" className="min-h-11" disabled={!canSave || receipt === "conflict"}>
            {pending ? "Sportprofil wird gespeichert …" : "Sportprofil speichern"}
          </Button>
          {receipt === "saved" && <p role="status" className="text-sm">Sportprofil gespeichert.</p>}
          {receipt === "error" && <p role="alert" className="text-sm text-[var(--sce-danger)]">Sportprofil konnte nicht gespeichert werden. Berechtigung prüfen oder erneut versuchen.</p>}
          {receipt === "conflict" && <div className="space-y-1">
            <p role="alert" className="text-sm text-[var(--sce-danger)]">Das Vereinsprofil wurde geändert.</p>
            <Button type="button" variant="secondary" className="min-h-11" onClick={() => { router.refresh(); setReceipt(null); }}>Neu laden</Button>
          </div>}
        </div>
      </form>
    </SectionCard>
  );
}
