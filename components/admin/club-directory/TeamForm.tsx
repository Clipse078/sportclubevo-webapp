"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

type TeamFormProps = {
  mode: "create" | "edit";
  clubId: string;
  teamId?: string;
  defaultValues?: {
    name?: string;
    shortName?: string;
    alternativeName?: string;
    categoryLabel?: string;
  };
};

const fieldClass =
  "min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base sm:text-sm text-[var(--foreground)] placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--sce-color-focus)]";
const labelClass = "block text-sm font-semibold text-[var(--foreground)] mb-1.5";

export default function TeamForm({ mode, clubId, teamId, defaultValues }: TeamFormProps) {
  const fieldId = useId();
  const router = useRouter();
  const [name, setName] = useState(defaultValues?.name ?? "");
  const [shortName, setShortName] = useState(defaultValues?.shortName ?? "");
  const [alternativeName, setAlternativeName] = useState(defaultValues?.alternativeName ?? "");
  const [categoryLabel, setCategoryLabel] = useState(defaultValues?.categoryLabel ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Name ist erforderlich.");
      return;
    }
    setLoading(true);
    try {
      const url =
        mode === "edit"
          ? `/api/club-directory/teams/${teamId}`
          : `/api/club-directory/clubs/${clubId}/teams`;
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          shortName: shortName || null,
          alternativeName: alternativeName || null,
          categoryLabel: categoryLabel || null,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error ?? "Fehler beim Speichern.");
        return;
      }

      router.push(`/dashboard/vereine/${clubId}`);
      router.refresh();
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <section className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
        <h3 className="mb-5 text-[1.05rem] font-semibold text-[var(--foreground)]">Teamdaten</h3>
        <div className="grid min-w-0 gap-4 md:grid-cols-2 [&>div]:min-w-0">
          <div className="md:col-span-2">
            <label htmlFor={fieldId + "-name"} className={labelClass}>Name *</label>
            <input
              id={fieldId + "-name"}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z.B. SV Muttenz B1"
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor={fieldId + "-shortName"} className={labelClass}>Kurzname</label>
            <input
              id={fieldId + "-shortName"}
              type="text"
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="z.B. B1"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor={fieldId + "-alternativeName"} className={labelClass}>Alternativname</label>
            <input
              id={fieldId + "-alternativeName"}
              type="text"
              value={alternativeName}
              onChange={(e) => setAlternativeName(e.target.value)}
              placeholder="Optional"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor={fieldId + "-categoryLabel"} className={labelClass}>Kategorie / Altersgruppe</label>
            <input
              id={fieldId + "-categoryLabel"}
              type="text"
              value={categoryLabel}
              onChange={(e) => setCategoryLabel(e.target.value)}
              placeholder="z.B. Junioren B, Herren 1"
              className={fieldClass}
            />
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-between [&>button]:h-auto [&>button]:min-h-11 [&>button]:justify-center [&>button]:whitespace-normal [&>button]:py-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]"
        >
          Abbrechen
        </button>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--sce-primary)] px-6 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 hover:bg-[var(--sce-primary-hover)]"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === "create" ? "Team erstellen" : "Änderungen speichern"}
        </button>
      </div>
    </form>
  );
}
