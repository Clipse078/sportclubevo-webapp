import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { exportTeamSeasonCsv } from "./team-season-inventory";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import {loans} from "./inventory";
import {custodyDirectory} from "./season-custody";
import { buildTeamInventory, TEAM_INVENTORY_ARTICLE_LIMIT, TEAM_INVENTORY_TEAM_LIMIT, type TeamInventoryResult, type TeamInventorySource } from "./team-inventory";

/** Existing inventory + tenant-wide team authority; no broader team/coach grant. */
export async function readTeamInventory(ctx: Awaited<ReturnType<typeof inventoryContext>>, audit?: {team:string;season:string}): Promise<TeamInventoryResult> {
  if (!ctx.teams) notFound();
  const result = await prisma.$transaction(async tx => {
    if (!await currentOperationAuthority(tx, ctx.t, ctx.user, { material: true, teams: true,people:ctx.people })) notFound();
    const [teams, rows] = await Promise.all([
      tx.team.findMany({ where: { tenantId: ctx.t }, select: { id: true, name: true, isActive: true },
        orderBy: { id: "asc" }, take: TEAM_INVENTORY_TEAM_LIMIT + 1 }),
      tx.$queryRaw<TeamInventorySource[]>`
        SELECT id, jsonb_build_object('title',body->'title','variant',body->'variant',
          'category',body->'category','location',body->'location','archived',body->'archived',
          'sample',body->'sample','stock',body->'stock','lots',body->'lots') AS body
        FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
          WHERE tenant=${ctx.t} AND kind='stock' ORDER BY id,revision DESC) latest
        ORDER BY id LIMIT ${TEAM_INVENTORY_ARTICLE_LIMIT + 1}`,
    ]);
    const preliminary=buildTeamInventory(teams,rows,ctx.today);
    if(!preliminary.ok)return preliminary;
    const scoped=rows.flatMap(row=>loans(row.body).filter(l=>l.custody&&l.holder.startsWith("team:")));
    const value = scoped.length ? buildTeamInventory(teams,rows,ctx.today,await custodyDirectory(tx,ctx.t,scoped,ctx.people)) :
      {...preliminary,groups:preliminary.groups.map(group=>({...group,items:group.items.map(item=>({...item,legacyQuantity:item.quantity}))}))};
    if(audit&&value.ok){
      const team=value.groups.find(g=>g.id===audit.team);
      if(team&&exportTeamSeasonCsv(team,audit.season,ctx.today)){
        await writeAuditRecord(tx,{tenantId:ctx.t,actorUserId:ctx.user,moduleKey:"material",entityType:"StockReport",entityId:"team",action:"EXPORT_PREPARED",metadataJson:{day:ctx.today,seasonFiltered:Boolean(audit.season)}});
      }
    }
    return value;
  }, { isolationLevel: "RepeatableRead" });
  const current = await inventoryContext();
  if (current.t !== ctx.t || current.user !== ctx.user || !current.teams || current.people!==ctx.people || current.today !== ctx.today ||
      !await currentOperationAuthority(prisma, ctx.t, ctx.user, { material: true, teams: true, people:ctx.people })) notFound();
  return result;
}

/** Scoped cockpit reader: filter latest rows BEFORE projection, never load
 * the entire club's inventory or resolve unrelated custody names for this view. */
export async function readCockpitTeamInventory(ctx:Awaited<ReturnType<typeof inventoryContext>>,teamId:string,auditSeason?:string):Promise<TeamInventoryResult>{
  if(!ctx.teams||!/^[\w-]{1,110}$/.test(teamId))notFound();
  const holder="team:"+teamId;
  const result=await prisma.$transaction(async tx=>{
    if(!await currentOperationAuthority(tx,ctx.t,ctx.user,{material:true,teams:true,people:ctx.people}))notFound();
    const team=await tx.team.findFirst({where:{tenantId:ctx.t,id:teamId},select:{id:true,name:true,isActive:true}});
    if(!team)notFound();
    const rows=await tx.$queryRaw<TeamInventorySource[]>`
      SELECT id,jsonb_build_object('title',body->'title','variant',body->'variant','category',body->'category',
        'location',body->'location','archived',body->'archived','sample',body->'sample','stock',body->'stock','lots',body->'lots') AS body
      FROM (SELECT DISTINCT ON(id) id,body FROM "ClubOperation"
        WHERE tenant=${ctx.t} AND kind='stock' ORDER BY id,revision DESC) latest
      WHERE jsonb_exists(body->'stock'->'loans',${holder}) OR body->'lots' @> jsonb_build_array(jsonb_build_object('holder',${holder}::text))
      ORDER BY id LIMIT ${TEAM_INVENTORY_ARTICLE_LIMIT+1}`;
    const preliminary=buildTeamInventory([team],rows,ctx.today);
    if(!preliminary.ok)return preliminary;
    const scoped=rows.flatMap(row=>loans(row.body).filter(l=>l.holder===holder&&l.custody));
    const resolved=scoped.length?buildTeamInventory([team],rows,ctx.today,await custodyDirectory(tx,ctx.t,scoped,ctx.people)):preliminary;
    if(!resolved.ok)return resolved;
    const group=resolved.groups[0]??{...team,quantity:0,late:0,soon:0,undated:0,items:[]};
    if(!scoped.length)group.items=group.items.map(item=>({...item,legacyQuantity:item.quantity}));
    if(auditSeason!==undefined&&exportTeamSeasonCsv(group,auditSeason,ctx.today)){
      await writeAuditRecord(tx,{tenantId:ctx.t,actorUserId:ctx.user,moduleKey:"material",entityType:"StockReport",entityId:"team",action:"EXPORT_PREPARED",metadataJson:{day:ctx.today,seasonFiltered:Boolean(auditSeason)}});
    }
    return {ok:true as const,groups:[group],unresolvedQuantity:0};
  },{isolationLevel:"RepeatableRead"});
  const current=await inventoryContext();
  if(current.t!==ctx.t||current.user!==ctx.user||!current.teams||current.people!==ctx.people||current.today!==ctx.today||
    !await currentOperationAuthority(prisma,ctx.t,ctx.user,{material:true,teams:true,people:ctx.people}))notFound();
  return result;
}
