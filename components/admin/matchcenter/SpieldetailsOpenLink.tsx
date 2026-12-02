import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  buildSfvSpieldetailsPageHref,
  type SpieldetailsReturnContext,
} from "@/lib/matchcenter/sfv-spieldetails-href";

type Props = {
  matchId: string;
  returnTo: SpieldetailsReturnContext;
  className?: string;
  testId?: string;
};

export default function SpieldetailsOpenLink({
  matchId,
  returnTo,
  className,
  testId = "sfv-spieldetails-open-link",
}: Props) {
  const href = buildSfvSpieldetailsPageHref(matchId, returnTo);

  return (
    <div className={cn("min-w-0 border-t border-[var(--border)]/80 pt-2", className)}>
      <Link
        href={href}
        className={cn(
          "inline-flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1.5",
          "text-sm font-medium text-[var(--sce-primary)]",
          "hover:bg-[var(--surface-2)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
        )}
        data-testid={testId}
      >
        <span>Spieldetails öffnen</span>
        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
      </Link>
    </div>
  );
}