"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { SectionCard } from "@/components/ui/page/SectionCard";
import { SportMeetingRoomGlyph, SportVenueGlyph } from "@/components/design-system/icons/SportProfileGlyph";
import { knownTenantSport, SPORT_CATEGORY_OPTIONS } from "@/lib/tenant-runtime/sport-profile";

export default function SportProfileSettingsForm({ initialSport }: { initialSport: string | null }) {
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
