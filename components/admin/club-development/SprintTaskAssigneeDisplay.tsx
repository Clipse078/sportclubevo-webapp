"use client";
import { PersonAvatar } from "@/components/shared/PersonAvatar";


import type { SprintTaskAssigneeViewModel } from "@/lib/club-development/sprints/sprint-task-assignee";
import { cn } from "@/lib/cn";

type Props = {
  assignees: SprintTaskAssigneeViewModel[];
  className?: string;
  compact?: boolean;
};

export default function SprintTaskAssigneeDisplay({ assignees, className, compact = false }: Props) {
  const labelClass = compact ? "text-xs" : "text-xs";

  return (
    <div className={cn("min-w-0", className)} data-testid="sprint-task-assignees">
      <p className={cn(labelClass, "font-medium text-[var(--text-2)]")}>Verantwortlich</p>
      {assignees.length === 0 ? (
        <p className={cn(labelClass, "mt-1 text-[var(--muted)]")}>Nicht zugewiesen</p>
      ) : (
        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1.5">
          {assignees.map((assignee) => (
            <li key={assignee.userId} className="flex min-w-0 max-w-full items-center gap-1.5">
              <PersonAvatar name={assignee.displayName} imageUrl={assignee.imageUrl} size={compact ? 20 : 24} />
              <span className={cn(labelClass, "min-w-0 text-[var(--text-2)]")}>{assignee.displayName}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}