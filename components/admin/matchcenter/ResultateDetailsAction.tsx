import { ChevronRight } from "lucide-react";
import { SceActionLink } from "@/components/sce/actions/SceActionLink";
import { cn } from "@/lib/cn";
import type { ResultateDetailsNavigation } from "@/lib/matchcenter/resultate-details-navigation";

type Props = {
  navigation: ResultateDetailsNavigation;
  className?: string;
  testId?: string;
};

export default function ResultateDetailsAction({ navigation, className, testId }: Props) {
  return (
    <div
      className={cn("min-w-0 border-t border-[var(--border)]/80 pt-2", className)}
      data-sfv-resultate-details-mode={navigation.mode}
    >
      <SceActionLink
        href={navigation.href}
        variant="secondary"
        size="sm"
        data-sce-action-hierarchy="SECONDARY"
        className={cn(
          "w-full justify-between gap-2 px-3",
          "border-[var(--border)] bg-[var(--surface-1)] text-[var(--foreground)]",
          "hover:bg-[var(--surface-2)]",
        )}
        data-testid={testId}
      >
        <span>{navigation.label}</span>
        <ChevronRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
      </SceActionLink>
    </div>
  );
}