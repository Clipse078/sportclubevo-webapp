import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export function RegistrationFilter<T extends string>({ label, value, onChange, options, active, resetLabel }: {
  label: string;
  value: T | "";
  onChange: (next: T | "") => void;
  options: { value: T; label: string }[];
  active?: boolean;
  resetLabel?: string;
}) {
  return (
    <div className="relative min-w-0 max-w-full">
      <select
        aria-label={label}
        value={value}
        onChange={event => onChange(event.target.value as T | "")}
        className={cn(
          "h-11 max-w-full cursor-pointer appearance-none truncate rounded-lg border pl-3 pr-8 text-xs font-medium sm:h-9 [field-sizing:content]",
          active || value
            ? "border-[var(--tenant-primary)] bg-[var(--surface)] text-[var(--tenant-primary)]"
            : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]",
        )}
      >
        <option value="">{resetLabel ?? label}</option>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2" />
    </div>
  );
}
