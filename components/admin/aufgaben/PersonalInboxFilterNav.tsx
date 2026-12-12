import Link from "next/link";
import { cn } from "@/lib/cn";
import {
  buildPersonalInboxFilterHref,
  type PersonalInboxFilterParam,
} from "@/lib/personal-actions/aufgaben-scope";
import { SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS } from "@/lib/design-system/sce-form-control-micro-ux";

const FILTER_LABELS: Record<PersonalInboxFilterParam, string> = {
  all: "Alle",
  tasks: "Aufgaben",
  attendance: "Teilnahmen",
  requirements: "Anforderungen",
};

type Props = {
  filter: PersonalInboxFilterParam;
  basePath?: string;
};

/**
 * Secondary local filters inside Meine Aufgaben — visually subordinate to workspace context tabs.
 */
export default function PersonalInboxFilterNav({ filter, basePath = "/dashboard/aufgaben" }: Props) {
  const keys = Object.keys(FILTER_LABELS) as PersonalInboxFilterParam[];

  return (
    <div
      className="w-full min-w-0"
      data-testid="personal-inbox-filter-rail"
      data-personal-inbox-filter-tier="secondary"
    >
      <div
        className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-1 sm:flex sm:w-fit sm:flex-wrap"
        role="navigation"
        aria-label="Persönliche Aufgaben filtern"
        data-testid="personal-inbox-filters"
      >
        {keys.map((key) => {
          const active = filter === key;
          return (
            <Link
              key={key}
              href={buildPersonalInboxFilterHref(key, basePath)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center justify-center rounded-xl px-2 sm:px-4 py-1 text-xs font-medium transition-colors",
                SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS,
                active
                  ? "bg-[var(--surface)] text-[var(--sce-ink-on-sand)] font-semibold shadow-sm"
                  : "text-[var(--text-2)] hover:bg-[var(--surface)]",
              )}
            >
              {FILTER_LABELS[key]}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
