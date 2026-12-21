import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type BillingPanelProps = {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padding?: "default" | "none";
};

export default function BillingPanel({
  title,
  description,
  actions,
  children,
  className,
  padding = "default",
}: BillingPanelProps) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm",
        padding === "default" && "p-4 sm:p-5",
        className,
      )}
    >
      {title || actions ? (
        <div className={cn("flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] [overflow-wrap:anywhere]", padding === "none" ? "p-4 sm:p-5" : "mb-4 pb-4")}>
          <div className="min-w-0">
            {title ? (
              <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-1 text-sm text-[var(--text-2)]">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="flex min-w-0 max-w-full flex-wrap gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
