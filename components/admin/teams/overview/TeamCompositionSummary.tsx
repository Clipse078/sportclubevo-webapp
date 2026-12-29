import TeamOverviewOperationalLinks from "./TeamOverviewOperationalLinks";
import Link from "next/link";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { UserRound, ChevronRight } from "lucide-react";
import { SectionCard } from "@/components/ui/page";

type Props = {
  players?: React.ReactNode;
  coaches?: React.ReactNode;
  seasonLabel?: string;
  teamId: string;
  showAttendance?: boolean;
  playerCount: number;
  trainerCount: number;
};

type CountItemProps = {
  label: string;
  value: number;
  href: string;
  icon: React.ReactNode;
  children?: React.ReactNode;
};

function CountItem({ label, value, href, icon, children }: CountItemProps) {
  return (
    <Link
      href={href}
      className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-3 py-3 transition-colors hover:bg-[var(--surface-2)]"
      aria-label={`${label}: ${value} — Details öffnen`}
    >
      <div className="text-[var(--sce-primary)]">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
        <p
          className="text-lg font-semibold text-[var(--foreground)]"
          data-testid={`team-${label.toLowerCase()}-count`}
        >
          {value}
        </p>
      </div>
      <div className="ml-auto flex -space-x-2 [&>span]:rounded-full [&>span]:ring-2 [&>span]:ring-white" aria-hidden="true">{children}</div>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-[var(--muted)]" />
    </Link>
  );
}

export default function TeamCompositionSummary({
  teamId,
  players, coaches, seasonLabel, showAttendance,
  playerCount,
  trainerCount,
}: Props) {
  const basePath = `/dashboard/teams/${teamId}`;

  return (
    <SectionCard title="Team" description={seasonLabel ? "Aktive Personen · " + seasonLabel.replace(/^Season /, "Saison ") : "Zusammensetzung der aktuellen Saison."}>
      <div
        className="grid gap-2 sm:grid-cols-2"
        data-testid="team-composition-summary"
      >
        <CountItem
          label="Spieler"
          value={playerCount}
          href={`${basePath}/kader`}
          icon={<ProductDomainSceIcon name="people" size={16} />}
        >{players}</CountItem>
        <CountItem
          label="Staff"
          value={trainerCount}
          href={`${basePath}/trainerteam`}
          icon={<UserRound className="h-4 w-4" />}
        >{coaches}</CountItem>
      </div>
      <TeamOverviewOperationalLinks teamId={teamId} showAttendance={showAttendance} />
    </SectionCard>
  );
}
