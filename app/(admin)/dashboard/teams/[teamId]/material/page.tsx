import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import { resolveTeamMaterialActor } from "@/lib/club-operations/team-material-access";
import { readCockpitTeamInventory } from "@/lib/club-operations/team-inventory-reader";
import TeamMaterialSummary from "@/components/admin/teams/overview/TeamMaterialSummary";

type Props = {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ seite?: string | string[] }>;
};

export default async function TeamMaterialPage({ params, searchParams }: Props) {
  const [{ teamId }, query] = await Promise.all([params, searchParams]);
  const { viewerId, tenantId, tenant } = await requireTeamCockpitAccess(teamId);
  const actor = resolveTeamMaterialActor((await auth())?.user, { viewerId, tenantId, timezone: tenant.timezone });
  if (!actor) notFound();
  const material = await readCockpitTeamInventory({ ...actor, teamId });
  if (!material) notFound();
  const page = typeof query.seite === "string" && /^\d{1,8}$/.test(query.seite) ? Number(query.seite) : 1;
  return <TeamMaterialSummary teamId={teamId} material={material} detail page={page} />;
}
