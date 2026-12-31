import {randomUUID} from "node:crypto";
import {canViewTeamMaterial} from "@/lib/club-operations/team-material-access";
import {canUseTeamOrderCart,loadTeamOrderCart,submitTeamOrderCart,withdrawTeamOrderCart} from "@/lib/club-operations/team-order-cart-actions";
import {TeamOrderCartWorkspace} from "@/lib/club-operations/TeamOrderCartWorkspace";
import {TrainerTeamEquipment} from "@/lib/club-operations/TrainerTeamEquipment";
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
  const values=await searchParams;
  const {tenantId,viewerId,team}=access,activeSeason=team.currentTeamSeasonId;
  const [admin,order]=await Promise.all([canViewTeamMaterial(tenantId,viewerId),activeSeason?canUseTeamOrderCart(tenantId,viewerId,team.id,activeSeason):false]);
  const href="/dashboard/teams/"+encodeURIComponent(team.id)+"/material";
  if((!admin||values.sicht==="bedarf")&&order&&activeSeason){
    const data=await loadTeamOrderCart(tenantId,viewerId,team.id,activeSeason);
    if(!await canUseTeamOrderCart(tenantId,viewerId,team.id,activeSeason))notFound();
    const cartToken="cart-"+randomUUID();
    return <div className="space-y-4 min-w-0">{admin&&<a className="fca-button-secondary min-h-11" href={href}>Zum Teambestand</a>}<h2 className="text-lg font-semibold">Materialbedarf</h2>{data?<><TrainerTeamEquipment result={data.equipment}/><TeamOrderCartWorkspace key={activeSeason+":"+cartToken} articles={data.articles} own={data.own} open={data.open} submit={submitTeamOrderCart.bind(null,tenantId,viewerId,team.id,activeSeason,cartToken)} withdraw={withdrawTeamOrderCart.bind(null,tenantId,viewerId,team.id,activeSeason)}/></>:<p role="alert">Materialbedarf nicht verfügbar.</p>}</div>;
  }
  if(!admin)notFound();
  const ctx=await inventoryContext();
  if(ctx.t!==tenantId||ctx.user!==viewerId||!ctx.teams)notFound();
  const season=typeof values.saison==="string"?values.saison:"";
  if(season&&!/^[\w-]{1,110}$/.test(season))notFound();
  const page=typeof values.seite==="string"&&/^\d{1,5}$/.test(values.seite)?Number(values.seite):1;
  const result=await readCockpitTeamInventory(ctx,teamId);
  return <div className="space-y-4 min-w-0">{order&&<a className="fca-button-secondary min-h-11" href={href+"?sicht=bedarf"}>Materialbedarf erfassen</a>}<TeamInventoryOverview result={result} selected={teamId} page={page} today={ctx.today} season={season}
    cockpitPath={"/dashboard/teams/"+encodeURIComponent(teamId)+"/material"} canHandover={ctx.people}
    load={downloadCockpitTeamInventoryReport.bind(null,ctx.t,ctx.user,teamId,season)}/></div>;
}
