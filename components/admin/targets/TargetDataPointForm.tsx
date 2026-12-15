"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/Dialog";
import { PlusCircle, Loader2 } from "lucide-react";

type TargetDataPointFormProps = {
  targetId: string;
  metricId: string;
  metricLabel: string;
  metricType: "PERCENTAGE" | "NUMERIC" | "CURRENCY" | "BOOLEAN";
  unit?: string | null;
};

export default function TargetDataPointForm({
  targetId,
  metricId,
  metricLabel,
  metricType,
  unit,
}: TargetDataPointFormProps) {
  const fields = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [measuredAt, setMeasuredAt] = useState(
    () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setSuccess(false);

    const numValue =
      metricType === "BOOLEAN" ? (value === "true" ? 1 : 0) : parseFloat(value);

    if (!Number.isFinite(numValue)) {
      setError("Bitte gib einen gültigen Wert ein.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(
        `/api/targets/${targetId}/metrics/${metricId}/datapoints`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            value: numValue,
            note: note.trim() || null,
            measuredAt: measuredAt || null,
          }),
        },
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? "Fehler beim Speichern.");
        return;
      }

      setSuccess(true);
      setValue("");
      setNote("");
      setMeasuredAt(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }));
      setOpen(false);
      router.refresh();
    } catch {
      setError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setLoading(false);
    }
  }

  const unitLabel = unit ?? (metricType === "PERCENTAGE" ? "%" : metricType === "CURRENCY" ? "CHF" : "");

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {success ? (
          <span className="text-[11px] font-medium text-emerald-600">
            ✓ Gespeichert
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => { setSuccess(false); setOpen(true); }}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-2)] transition hover:border-slate-300 hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          Wert erfassen
        </button>
      </div>
      <Dialog
        open={open}
        onClose={() => { if (!loading) setOpen(false); }}
        title="Messwert erfassen"
        description={metricLabel}
        size="standard"
      >
        <form onSubmit={handleSubmit} className="space-y-4 [&_button]:min-h-11 [&_input]:min-h-11">
          {error ? (
            <p className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
              {error}
            </p>
          ) : null}

          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr))]">
            <div>
              <label htmlFor={fields+"-value"} className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                Wert {unitLabel ? `(${unitLabel})` : ""}
              </label>
              {metricType === "BOOLEAN" ? (
                <select id={fields+"-value"}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
                  required
                >
                  <option value="">Wählen…</option>
                  <option value="true">Ja</option>
                  <option value="false">Nein</option>
                </select>
              ) : (
                <input
                  id={fields+"-value"} type="number"
                  step="any"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
                  required
                />
              )}
            </div>

            <div>
              <label htmlFor={fields+"-date"} className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                Datum
              </label>
              <input
                id={fields+"-date"} type="date"
                value={measuredAt}
                onChange={(e) => setMeasuredAt(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
              />
            </div>

            <div>
              <label htmlFor={fields+"-note"} className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                Notiz (optional)
              </label>
              <input
                type="text"
                id={fields+"-note"} value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Kurze Notiz…"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
              />
            </div>
          </div>

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => setOpen(false)}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-[12px] font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sce-primary)] px-4 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60 hover:brightness-90"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Speichern
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
