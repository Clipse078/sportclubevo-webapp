import Link from "next/link";

type Screen1AcceptancePreviewNavProps = {
  active:
    | "mixed"
    | "simple-match"
    | "richer-match"
    | "small-tournament"
    | "tournament"
    | "dense"
    | "teamname";
};

const SCENARIOS = [
  { key: "simple-match", href: "/infoboard/screen-1/preview/simple-match", label: "A Simple" },
  { key: "richer-match", href: "/infoboard/screen-1/preview/richer-match", label: "B Richer" },
  { key: "small-tournament", href: "/infoboard/screen-1/preview/small-tournament", label: "C Small T." },
  { key: "tournament", href: "/infoboard/screen-1/preview/tournament", label: "D 4-Team" },
  { key: "mixed", href: "/infoboard/screen-1/preview", label: "F Mixed" },
  { key: "dense", href: "/infoboard/screen-1/preview/dense", label: "G Dense" },
  { key: "teamname", href: "/infoboard/screen-1/preview/teamname", label: "H Teamname" },
] as const;

/**
 * Unobtrusive scenario switcher for the Screen 1 acceptance preview routes.
 * Fixed in the corner so the 1920×1080 board layout stays representative.
 */
export function Screen1AcceptancePreviewNav({
  active,
}: Screen1AcceptancePreviewNavProps) {
  return (
    <details className="fixed right-2 top-2 z-[9999] w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white text-sm text-slate-900 shadow-sm">
      <summary className="min-h-11 cursor-pointer rounded-xl px-4 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
        Vorschau · {SCENARIOS.find(scenario => scenario.key === active)?.label}
      </summary>
      <nav aria-label="Vorschau-Szenarien" className="grid max-h-[65vh] grid-cols-2 gap-1 overflow-y-auto border-t border-slate-200 p-2">
        {SCENARIOS.map((scenario) => (
          <Link
            key={scenario.key}
            href={scenario.href}
            className="flex min-h-11 min-w-0 items-center rounded-lg px-3 [overflow-wrap:anywhere] text-sm font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=page]:bg-[var(--sce-primary,#a3501a)] aria-[current=page]:text-white"
            aria-current={active === scenario.key ? "page" : undefined}
          >
            {scenario.label}
          </Link>
        ))}
      </nav>
    </details>
  );
}
