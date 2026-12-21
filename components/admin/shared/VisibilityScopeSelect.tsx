import { Eye, EyeOff, Lock } from "lucide-react";

export type VisibilityScopeValue = "ORGANISATION" | "RESTRICTED" | "PRIVATE";

type VisibilityScopeSelectProps = {
  value: VisibilityScopeValue;
  onChange: (value: VisibilityScopeValue) => void;
  className?: string;
};

const OPTIONS: Array<{
  value: VisibilityScopeValue;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  colors: string;
}> = [
  {
    value: "ORGANISATION",
    label: "Organisation",
    description: "Sichtbar für alle angemeldeten Vereinsmitglieder.",
    icon: Eye,
    colors: "border-[var(--border)] text-[var(--text-2)] bg-[var(--surface-2)]",
  },
  {
    value: "RESTRICTED",
    label: "Eingeschränkt",
    description: "Nur für ausgewählte Rollen oder Personen. Allowlist-Konfiguration folgt.",
    icon: EyeOff,
    colors: "border-amber-200 text-amber-700 bg-amber-50",
  },
  {
    value: "PRIVATE",
    label: "Privat",
    description: "Nur du und explizit erlaubte Personen können diesen Eintrag sehen.",
    icon: Lock,
    colors: "border-rose-200 text-rose-700 bg-rose-50",
  },
];

export default function VisibilityScopeSelect({
  value,
  onChange,
  className = "",
}: VisibilityScopeSelectProps) {
  return (
    <div role="group" aria-label="Sichtbarkeit" className={`min-w-0 space-y-2 ${className}`}>
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            aria-pressed={active}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`flex min-h-11 w-full min-w-0 items-start gap-3 rounded-2xl border px-3 py-3 text-left [overflow-wrap:anywhere] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:px-4 ${
              active
                ? `${opt.colors} shadow-sm`
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-slate-300 hover:bg-[var(--surface-2)]"
            }`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "" : "text-[var(--muted)]"}`} />
            <span className="min-w-0">
              <span className={`block text-sm font-semibold ${active ? "" : "text-[var(--foreground)]"}`}>
                {opt.label}
              </span>
              <span className={`mt-1 block text-xs leading-relaxed ${active ? "" : "text-[var(--text-2)]"}`}>
                {opt.description}
              </span>
            </span>
            {active ? (
              <span className="ml-auto shrink-0 mt-0.5 h-4 w-4 rounded-full border-2 border-current flex items-center justify-center">
                <span className="h-2 w-2 rounded-full bg-current" />
              </span>
            ) : (
              <span className="ml-auto shrink-0 mt-0.5 h-4 w-4 rounded-full border-2 border-slate-300" />
            )}
          </button>
        );
      })}
    </div>
  );
}
