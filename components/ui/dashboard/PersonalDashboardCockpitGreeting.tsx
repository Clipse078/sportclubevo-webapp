import { AccountAvatar } from "@/components/admin/shared/AccountAvatar";
import Link from "@/components/sce/navigation/IntentLink";
import { cn } from "@/lib/cn";
import { DashboardCompactWelcome } from "./DashboardCompactWelcome";

export type PersonalDashboardCockpitGreetingProps = {
  account?: { initials: string; imageUrl?: string | null };
  greeting: string;
  highlightName?: string;
  contextLine: string;
  introLine?: string;
  initialBackgroundImageUrl?: string | null;
  initialBackgroundTransform?: import("@/lib/dashboard/dashboard-hero-position").HeroImageTransform;
  className?: string;
};

/**
 * The Alpine illustration is decorative. All greeting content remains plain text.
 * SCE-DS2-05B-R4 — dashboard customize control removed from the greeting header.
 */
export function PersonalDashboardCockpitGreeting({
  account,
  greeting,
  highlightName,
  contextLine,
  introLine,
  className,
}: PersonalDashboardCockpitGreetingProps) {
  return (
    <header
      className={cn("sce-alpine-greeting min-w-0 [overflow-wrap:anywhere] px-0 py-0.5", className)}
      data-testid="personal-dashboard-greeting"
    >
      <div className="flex min-w-0 items-center gap-3">
        {account && (
          <Link href="/dashboard/account" aria-label="Mein Konto" className="shrink-0 rounded-full focus-visible:outline-offset-4">
            <AccountAvatar {...account} size={48} />
          </Link>
        )}
        <div className="min-w-0 space-y-1">
          <DashboardCompactWelcome greeting={greeting} highlightName={highlightName} className="min-w-0 text-2xl tracking-tight sm:text-3xl" />
          {introLine ? (
            <p className="text-sm text-[var(--muted)] max-w-3xl">{introLine}</p>
          ) : null}
          {contextLine ? (
            <p className="text-[0.8125rem] font-medium leading-snug text-[var(--text-2)]">
              {contextLine}
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}
