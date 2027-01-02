import { AccountAvatar } from "@/components/admin/shared/AccountAvatar";
import Link from "@/components/sce/navigation/IntentLink";
import { cn } from "@/lib/cn";
import { DashboardCompactWelcome } from "./DashboardCompactWelcome";

export type PersonalDashboardCockpitGreetingProps = {
  account?: { initials: string; imageUrl?: string | null };
  greeting: string;
  highlightName?: string;
  contextLine: string;
  /** Tenant identity is already in the phone's persistent header. */
  contextSuffix?: string;
  introLine?: string;
  initialBackgroundImageUrl?: string | null;
  initialBackgroundTransform?: import("@/lib/dashboard/dashboard-hero-position").HeroImageTransform;
  className?: string;
};

/**
 * Keep the greeting independent of the tenant’s sport and logo proportions.
 * SCE-DS2-05B-R4 — dashboard customize control removed from the greeting header.
 */
export function PersonalDashboardCockpitGreeting({
  account,
  greeting,
  highlightName,
  contextLine,
  contextSuffix,
  introLine,
  className,
}: PersonalDashboardCockpitGreetingProps) {
  return (
    <header
      className={cn("sce-dashboard-greeting min-w-0 [overflow-wrap:anywhere] px-0 py-0.5", className)}
      data-testid="personal-dashboard-greeting"
    >
      <div className="flex min-w-0 items-center gap-3">
        {account && (
          <Link href="/dashboard/account" aria-label="Mein Konto" className="hidden shrink-0 rounded-full focus-visible:outline-offset-4 xl:inline-flex">
            <AccountAvatar {...account} size={48} />
          </Link>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <DashboardCompactWelcome greeting={greeting} highlightName={highlightName} className="min-w-0 text-2xl tracking-tight max-sm:truncate max-sm:text-[clamp(1.125rem,5.5vw,1.5rem)] max-sm:leading-[1.25] sm:text-3xl" />
          {introLine ? (
            <p className="hidden max-w-3xl text-sm text-[var(--muted)] xl:block" data-testid="personal-dashboard-intro">{introLine}</p>
          ) : null}
          {contextLine ? (
            <p className="text-[0.8125rem] font-medium leading-snug text-[var(--text-2)]">
              <span data-testid="personal-dashboard-date">{contextLine}</span>
              {contextSuffix ? <span className="hidden sm:inline" data-testid="personal-dashboard-tenant"> · {contextSuffix}</span> : null}
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}
