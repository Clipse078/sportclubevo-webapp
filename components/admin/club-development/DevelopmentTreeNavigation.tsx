import Link from "next/link";
import { SceIcon, type SceIconName } from "@/components/design-system/icons/SceIcon";
import { developmentTreeNavigation } from "@/lib/club-development/development-tree-navigation";
import type { Area } from "./DevelopmentDesk";

const icons: Record<string, SceIconName> = {
  "Strategie & Ziele": "goal",
  Übersicht: "dashboard",
  Prioritäten: "tasks",
  Aufgaben: "tasks",
  Umsetzungsphasen: "calendar",
  Sitzungen: "calendar",
};

export default function DevelopmentTreeNavigation({ available, canSeeMeetings, orgUnitId }: {
  available: readonly Area[]; canSeeMeetings: boolean; orgUnitId?: string;
}) {
  const links = developmentTreeNavigation(available, canSeeMeetings, orgUnitId);
  if (links.length < 2) return null;
  return <nav aria-label="Vereinsentwicklung Bereiche" className="mb-3 flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
    {links.map(link => <Link key={link.href} href={link.href} prefetch={false}
      aria-current={link.current ? "page" : undefined}
      className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-[var(--surface)] focus-visible:outline-2 aria-[current=page]:bg-[var(--surface)] aria-[current=page]:font-semibold">
      <SceIcon name={icons[link.label]} artwork="tulip" size={18} />{link.label}
    </Link>)}
  </nav>;
}
