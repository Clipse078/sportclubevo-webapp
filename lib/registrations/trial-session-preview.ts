import type { PrismaClient } from "@prisma/client";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { isOwnAccountMembershipActive, ownAccountMembershipScope, ownAccountActiveMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";
import { prepareTrialWindow } from "./trial-offer-window";

const unavailable = () => new Error("Probetraining nicht verfügbar.");
const validId = (id:string) => typeof id==="string" && !!id.trim() && id.length<=160;
const day = (date:Date) => date.toISOString().slice(0,10);

/** Internal coordinator preview only. The caller supplies a server deadline.
 * No guardian grant, invitation or seat reservation. Before any future offer,
 * the writer must recheck the queue and both occurrences inside its transaction. */
export async function previewTrialSessions(
  db: Pick<PrismaClient, "$transaction" | "tenantMembership">,
  input: { entryId:string; teamSeasonId:string; sessionIds:readonly string[]; expiresAt:Date },
) {
  const session=await getRequestAuthSession();
  const scope=ownAccountMembershipScope(session?.user ?? {});
  const {entryId,teamSeasonId,sessionIds,expiresAt}=input;
  if(!scope || !validId(entryId) || !validId(teamSeasonId) ||
    !Array.isArray(sessionIds) || sessionIds.length!==2 || !sessionIds.every(validId) ||
    sessionIds[0]===sessionIds[1] || !(expiresAt instanceof Date) || !(+expiresAt>Date.now())) throw unavailable();
  const {tenantId,userId}=scope;
  const result = await db.$transaction(async tx=>{
    const membership=await tx.tenantMembership.findFirst({
      where:ownAccountActiveMembershipWhere(scope),select:{tenant:{select:{key:true}}},
    });
    if(!membership)throw unavailable();
    const rights=await readFreshRecordSources(tx,{tenantId,userId,tenantKey:membership.tenant.key});
    if(!rights || ![P.REGISTRATIONS_EDIT,P.TEAMS_VIEW,P.TRAININGS_VIEW].every(key=>
      rights.tenant.includes(key)&&!rights.denied.has(key)))throw unavailable();

    const entry=await tx.waitingListEntry.findFirst({
      where:{id:entryId,tenantId,teamSeasonId,scopeType:"TEAM_SEASON",targetGroupId:null,orgUnitId:null,
        status:{in:["WAITING","CONTACTED"]},resolvedAt:null,
        OR:[{personId:null},{person:{tenantId,isActive:true}}],
        registration:{tenantId,type:"PROBETRAINING",status:"WAITING",archivedAt:null,
          // Match the waiting-list service's one active entry per intake,
          // including other teams. A preview cannot resolve a placement race.
          waitingListEntries:{none:{tenantId,id:{not:entryId},
            status:{notIn:["PLACED","WITHDRAWN","REJECTED","ARCHIVED"]}}}},
        teamSeason:{...currentTeamSeasonWhere(),status:"ACTIVE",team:{tenantId,isActive:true}}},
      select:{id:true,tenantId:true,teamSeasonId:true,registrationId:true,personId:true,scopeType:true,status:true,updatedAt:true,
        teamSeason:{select:{season:{select:{startDate:true,endDate:true}}}},
        registration:{select:{id:true,tenantId:true,type:true,status:true,personId:true,updatedAt:true}}},
    });
    if(!entry?.teamSeason)throw unavailable();
    const sessions=await tx.trainingSession.findMany({
      where:{tenantId,teamSeasonId,id:{in:[...sessionIds]},status:"SCHEDULED",
        trainingSeries:{...trainingSeriesPublishedVisibilityWhere(),tenantId,teamSeasonId,status:"ACTIVE"}},
      select:{id:true,tenantId:true,teamSeasonId:true,status:true,startAt:true,endAt:true,
        overrideStartAt:true,overrideEndAt:true,timezone:true,updatedAt:true,date:true,overrideDate:true,
        trainingSeries:{select:{validFrom:true,validUntil:true}}},
      take:2,
    });
    const season=entry.teamSeason.season;
    const {options}=prepareTrialWindow({tenantId,teamSeasonId,entry,intake:entry.registration,sessions,season,expiresAt},new Date());
    for(const row of sessions){
      const {validFrom,validUntil}=row.trainingSeries;
      if((validFrom && day(row.date)<day(validFrom)) || (validUntil && day(row.date)>day(validUntil))) throw unavailable();
    }
    // Exclude registration identifiers, names, contact details and internal terms.
    return {options:options.map(({id,start,end,timezone,day})=>({id,start,end,timezone,day})),
      expiresAt:expiresAt.toISOString(),reserved:false as const};
  },{isolationLevel:"RepeatableRead"});
  // RepeatableRead cannot see a membership replaced during the read.
  if (!(await isOwnAccountMembershipActive(db, scope))) throw unavailable();
  if (Date.now() >= Date.parse(result.expiresAt)) throw unavailable();
  return result;
}
