import type { Area } from "@/components/admin/club-development/DevelopmentDesk";

export function shouldRenderDevelopmentTree(goals: boolean, initial: Area | undefined, initiativeId?: string) {
  return goals && !initiativeId && (initial === "ziele" || initial === "strategie");
}

const base = "/vereinsleitung/club-entwicklung";
/** Local navigation for the consolidated strategy/goal tree. Only the already
 * authorised areas are eligible, and the validated org filter survives. */
export function developmentTreeNavigation(available: readonly Area[], canSeeMeetings: boolean, orgUnitId?: string) {
  const candidates: { area: Area; label: string }[] = [
    { area: "ziele", label: "Strategie & Ziele" },
  ];
  const links = candidates.filter(({ area }) => available.includes(area)).map(({ area, label }) => {
    const query = new URLSearchParams();
    if (orgUnitId) query.set("orgEinheit", orgUnitId);
    return { label, href: base + (query.size ? "?" + query.toString() : ""), current: area === "ziele" };
  });
  if (canSeeMeetings) links.push({ label: "Sitzungen", href: "/vereinsleitung/meetings", current: false });
  return links;
}
