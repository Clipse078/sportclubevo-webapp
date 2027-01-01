import { reviewerLabels } from "@/lib/reviewer-labels";
import { inventoryNotices as notices } from "@/lib/club-operations/operation-feedback";
import { notFound } from "next/navigation";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { materialTitleFont } from "./title-font";
import { prisma } from "@/lib/db/prisma";
import {currentOperationAuthority} from "@/lib/club-operations/mutation-authority";
import { InventoryViewNav, TeamInventoryOverview } from "@/lib/club-operations/TeamInventoryOverview";
import { StockBatch } from "@/lib/club-operations/StockBatch";
import { findBatchHolders, readStockBatch, saveStockBatch, readTeamStockBatch, saveTeamStockBatch, readTeamSeasonStockBatch, saveTeamSeasonStockBatch } from "@/lib/club-operations/inventory-batch-actions";
import { inventoryContext } from "@/lib/club-operations/access";
import { readCockpitTeamInventory } from "@/lib/club-operations/team-inventory-reader";
import { isMaterialBatchRequest, type MaterialSearchParams } from "@/lib/club-operations/material-route-mode";

export const dynamic = "force-dynamic";
const path="/vereinsleitung/material";
const button="fca-button-secondary min-h-11";

export default async function Page({searchParams}:{searchParams:Promise<MaterialSearchParams>}){
  const [ctx,params]=await Promise.all([inventoryContext(),searchParams]);
  const {t,user,today}=ctx;
  const pick=(name:string)=>typeof params[name]==="string"?String(params[name]):"";
  const notice=pick("notice");
  if(isMaterialBatchRequest(params)){
    if(!ctx.people&&!ctx.teams)notFound();
    // Resolve live rights before loading any recipient labels.
    if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
    const requestedTeam=pick("team"), sourceSeason=pick("saison");
    if(sourceSeason&&(!requestedTeam||! /^[\w-]{1,110}$/.test(sourceSeason)))notFound();
    if(requestedTeam&&(!ctx.teams||!/^[\w-]{1,110}$/.test(requestedTeam)))notFound();
    const teams=ctx.teams?await prisma.team.findMany({where:{tenantId:t,...(requestedTeam?{id:requestedTeam}:{})},select:{id:true,name:true,isActive:true},orderBy:{name:"asc"}}):[];
    const names=reviewerLabels(teams,"Team");
    if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
    const initialTeam=teams.some(team=>team.id===requestedTeam)?requestedTeam:undefined;
    if(requestedTeam&&!initialTeam)notFound();
    const source=sourceSeason?await prisma.teamSeason.findFirst({where:{id:sourceSeason,teamId:initialTeam,team:{tenantId:t}},select:{season:{select:{name:true}}}}):null;
    if(sourceSeason&&!source)notFound();
    // The locked-team overview never needs other teams or their custody labels.
    // Booking candidates still come from the separately authorised batch action.
    const overview=initialTeam?await readCockpitTeamInventory(ctx,initialTeam):null;
    if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
    const booking=<StockBatch key={JSON.stringify([t,user,initialTeam,pick("modus"),sourceSeason])} teams={teams.map((team,i)=>({...team,name:names[i].name}))} people={initialTeam?false:ctx.people} custodyPeople={ctx.people} today={today} initialTeam={initialTeam} lockedTeam={Boolean(initialTeam)} sourceSeasonName={source?source.season.name||"Ausgewählte Saison":undefined} initialMode={pick("modus")==="ruecknahme"||Boolean(initialTeam&&!teams[0]?.isActive)?"return":pick("modus")==="uebergabe"&&ctx.people?"handover":sourceSeason?"return":"issue"}
      load={initialTeam&&sourceSeason?readTeamSeasonStockBatch.bind(null,t,user,initialTeam,sourceSeason):initialTeam?readTeamStockBatch.bind(null,t,user,initialTeam):readStockBatch.bind(null,t,user)} lookup={findBatchHolders.bind(null,t,user)} save={initialTeam&&sourceSeason?saveTeamSeasonStockBatch.bind(null,t,user,initialTeam,sourceSeason):initialTeam?saveTeamStockBatch.bind(null,t,user,initialTeam):saveStockBatch.bind(null,t,user)}/>;
    const back=initialTeam?path+"?"+new URLSearchParams({sicht:"teams",team:initialTeam,...(sourceSeason?{saison:sourceSeason}:{})}):path+"?sicht=katalog";
    return <SceWorkspaceChrome className={`sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0 ${materialTitleFont.variable}`} density="dense"
      header={{title:"Material & Inventar",primaryAction:<a className={button} href={back}>Zur Übersicht</a>}}>
      <div id="inventory" className="min-w-0 space-y-4 text-sm">
        {Object.hasOwn(notices,notice)&&<div role="alert" className="rounded-xl p-3" data-sce-status-tone="waiting">{notices[notice as keyof typeof notices]}</div>}
        {overview&&initialTeam?<><InventoryViewNav teams showOrders={ctx.teams&&ctx.people} showTeamDemand={ctx.teams}/><div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" data-testid="team-custody-workspace">
          <div id="booking" className="min-w-0 scroll-mt-24 lg:col-start-2 lg:row-start-1">{booking}</div>
          <div className="min-w-0 lg:col-start-1 lg:row-start-1"><TeamInventoryOverview result={overview} selected={initialTeam} season={sourceSeason} today={today} verifiedSeason={source?{id:sourceSeason,name:source.season.name}:undefined} bookingOpen/></div>
        </div></>:booking}
      </div>
    </SceWorkspaceChrome>;
  }
  // The booking route does not need the unrelated stock editing, scanner,
  // supplier, receipt, order, report and catalogue client module graph.
  const { renderMaterialManagement }=await import("./MaterialManagementWorkspace");
  return renderMaterialManagement(ctx,params);
}
