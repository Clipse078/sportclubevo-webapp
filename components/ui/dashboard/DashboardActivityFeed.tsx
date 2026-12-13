import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import type { BadgeVariant } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";

export type DashboardActivityItem = {
  key: string;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  timestamp: string;
  tag?: string;
  tagVariant?: BadgeVariant;
};

export type DashboardActivityFeedProps = {
  items: DashboardActivityItem[];
  emptyState?: ReactNode;
  className?: string;
};

export function DashboardActivityFeed({
  items,
  emptyState,
  className,
}: DashboardActivityFeedProps) {
  if (items.length === 0) {
    return emptyState ? <>{emptyState}</> : null;
  }

  return (
    <ul className={cn("divide-y divide-[var(--border)]", className)}>
      {items.map((item) => (
        <li key={item.key} className="flex items-start gap-3 py-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--sce-sand)] text-[var(--sce-primary)]" aria-hidden="true">
            {item.icon}
          </div>
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <p className="text-sm font-semibold leading-snug">{item.title}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-2)]">
              {item.subtitle && <span>{item.subtitle} <span aria-hidden="true" className="ml-1">·</span></span>}
              <span>{item.timestamp}</span>
              {item.tag && <Badge variant={item.tagVariant ?? "default"} size="sm">{item.tag}</Badge>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
