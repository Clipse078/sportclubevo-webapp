import Link from "next/link";
import { teamRosterPlanningHref } from "@/lib/teams/team-roster-navigation";

export default function TeamRosterStaffNav({ teamId, active, planningSeasonId }: {
  teamId: string;
  active: "squad" | "staff";
  planningSeasonId?: string;
}) {
  const base = "/dashboard/teams/" + encodeURIComponent(teamId);
  const entries = [
    { id: "squad", href: base + "/kader", label: "Spielerkader" },
    { id: "staff", href: base + "/trainerteam", label: "Staff & Trainerzugänge" },
  ];
  return <nav aria-label="Kader & Staff" className="grid min-w-0 grid-cols-2 items-stretch gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 text-sm sm:flex sm:flex-wrap sm:items-center">
    {entries.map(entry => <Link key={entry.id} href={entry.href}
      aria-current={active === entry.id ? "page" : undefined}
      className={"inline-flex h-14 min-w-0 items-center justify-center rounded-lg px-2 text-center leading-tight font-semibold [overflow-wrap:anywhere] sm:h-auto sm:min-h-11 sm:justify-start sm:px-3 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] " +
        (active === entry.id ? "bg-[var(--surface-2)] text-[var(--sce-primary)]" : "text-[var(--text-2)] hover:bg-[var(--surface-2)]")}>
      {entry.label}
    </Link>)}
    {planningSeasonId && <Link href={teamRosterPlanningHref(planningSeasonId, teamId)}
      className="fca-button-secondary col-span-2 h-11 min-h-11 justify-center sm:ml-auto">Kaderplanung</Link>}
  </nav>;
}
