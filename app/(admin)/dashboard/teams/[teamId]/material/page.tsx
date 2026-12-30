import { notFound } from "next/navigation";
import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";
import { inventoryContext } from "@/lib/club-operations/access";
import { readCockpitTeamInventory } from "@/lib/club-operations/team-inventory-reader";
import { TeamInventoryOverview } from "@/lib/club-operations/TeamInventoryOverview";
import { downloadCockpitTeamInventoryReport } from "@/lib/club-operations/inventory-report-actions";

type Props={params:Promise<{teamId:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
export default async function TeamMaterialPage({params,searchParams}:Props){
  const {teamId}=await params;
  const access=await requireTeamCockpitAccess(teamId);
  const ctx=await inventoryContext();
  if(ctx.t!==access.tenantId||ctx.user!==access.viewerId||!ctx.teams)notFound();
  const values=await searchParams;
  const season=typeof values.saison==="string"?values.saison:"";
  if(season&&!/^[\w-]{1,110}$/.test(season))notFound();
  const page=typeof values.seite==="string"&&/^\d{1,5}$/.test(values.seite)?Number(values.seite):1;
  const result=await readCockpitTeamInventory(ctx,teamId);
  return <TeamInventoryOverview result={result} selected={teamId} page={page} today={ctx.today} season={season}
    cockpitPath={"/dashboard/teams/"+encodeURIComponent(teamId)+"/material"} canHandover={ctx.people}
    load={downloadCockpitTeamInventoryReport.bind(null,ctx.t,ctx.user,teamId,season)}/>;
}
