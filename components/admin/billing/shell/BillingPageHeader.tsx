import type { ReactNode } from "react";

type BillingPageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Compact title for detail heroes (e.g. invoice number). */
  size?: "default" | "hero";
};

export default function BillingPageHeader({
  title,
  description,
  actions,
  size = "default",
}: BillingPageHeaderProps) {
  const titleClass =
    size === "hero"
      ? "text-[1.75rem] font-bold tracking-tight text-[var(--foreground)] leading-tight sm:text-[2rem]"
      : "text-2xl font-bold tracking-tight text-[var(--foreground)] leading-tight";

  return (
    <header className="flex min-w-0 flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
      <div className="min-w-0 [overflow-wrap:anywhere] md:flex-1 md:basis-72">
        <h1 className={titleClass}>{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-2)] leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
