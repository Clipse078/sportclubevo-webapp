import type { ReactNode } from "react";

type AdminListItemProps = {
  avatar: ReactNode;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
};

export default function AdminListItem({
  avatar,
  title,
  subtitle,
  meta,
  actions,
}: AdminListItemProps) {
  return (
    <div className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 [overflow-wrap:anywhere] focus-within:border-[var(--sce-primary)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="shrink-0">{avatar}</div>

          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[var(--foreground)]">
              {title}
            </h3>

            {subtitle ? (
              <p className="mt-1 text-sm text-[var(--text-2)]">{subtitle}</p>
            ) : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2 lg:items-end">
          {meta ? <div className="flex min-w-0 flex-wrap items-center gap-2 [&>span]:max-w-full [&>span]:whitespace-normal">{meta}</div> : null}
          {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
        </div>
      </div>
    </div>
  );
}
