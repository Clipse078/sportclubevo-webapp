"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function TeamSeasonActivateButton({ teamId, seasonId, displayName }: { teamId: string; seasonId: string; displayName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function activate() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/teams/${encodeURIComponent(teamId)}/team-seasons/${encodeURIComponent(seasonId)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, status: "ACTIVE", websiteVisible: false, infoboardVisible: false, activatePrivateDraft: true }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Aktivierung fehlgeschlagen.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aktivierung fehlgeschlagen.");
    } finally { setBusy(false); }
  }
  return <div className="space-y-2"><button type="button" disabled={busy} onClick={activate} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium disabled:opacity-50">{busy ? "Wird aktiviert…" : "Privat aktivieren"}</button>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}</div>;
}
