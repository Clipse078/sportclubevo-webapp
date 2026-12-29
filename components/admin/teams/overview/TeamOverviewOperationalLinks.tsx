import Link from "next/link";

type Props = {
  teamId: string;
  showAttendance?: boolean;
};

const OPERATIONAL_LINKS = [
  { key: "anwesenheit", label: "Anwesenheit", href: "/anwesenheit" },
  { key: "teilnahmen", label: "Teilnahmen", href: "/teilnahmen" },
] as const;

export default function TeamOverviewOperationalLinks({ teamId, showAttendance }: Props) {
  const basePath = `/dashboard/teams/${teamId}`;

  return (
    <nav
      aria-label="Weitere operative Bereiche"
      className="mt-2 flex flex-wrap items-center gap-x-5 text-sm"
      data-testid="team-overview-operational-links"
    >
      {OPERATIONAL_LINKS.filter(link => link.key !== "anwesenheit" || showAttendance !== false).map((link) => (
        <Link
          key={link.key}
          href={`${basePath}${link.href}`}
          className="inline-flex min-h-11 items-center font-semibold text-[var(--sce-primary)] hover:underline"
          data-testid={`team-overview-link-${link.key}`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
