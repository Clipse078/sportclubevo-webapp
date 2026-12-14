import type {PrismaClient} from "@prisma/client";
import type {UploadSnapshot} from "./upload-preview";
/** Existing tables only: source preview does not require the pending migration. */
export async function loadClubcornerUploadSnapshot(db:Pick<PrismaClient,"$transaction">,tenantId:string):Promise<UploadSnapshot>{
 return db.$transaction(async tx=>{
  const config=await tx.tenantSfvConfig.findUnique({where:{tenantId},select:{enabled:true,defaultSeasonId:true}});
  if(!config?.enabled)throw Error("SFV configuration required");
  const [teams,mappings,people,memberships,guardianLinks,orgUnits]=await Promise.all([
   tx.teamSeason.findMany({where:{team:{tenantId,isActive:true},season:{isActive:true},status:"ACTIVE"},select:{id:true,teamId:true,displayName:true,team:{select:{tenantId:true,name:true,shortName:true}},season:{select:{name:true}}},orderBy:{id:"asc"}}),
   tx.teamExternalMapping.findMany({where:{tenantId,provider:"SFV",providerIsActive:true,externalSeasonId:config.defaultSeasonId},select:{tenantId:true,provider:true,providerIsActive:true,teamId:true,teamSeasonId:true,externalTeamId:true,externalSeasonId:true,providerTeamName:true}}),
   tx.person.findMany({where:{tenantId},select:{id:true,firstName:true,lastName:true,dateOfBirth:true,imageUrl:true},orderBy:{id:"asc"}}),
   tx.personMembership.findMany({where:{tenantId,person:{tenantId}},select:{id:true,personId:true,membershipType:true,status:true,startsAt:true}}),
   tx.guardianRelationship.findMany({where:{tenantId,childPerson:{tenantId},guardianPerson:{tenantId}},select:{childPersonId:true,guardianPersonId:true,relationshipType:true,isPrimary:true}}),
   tx.orgUnit.findMany({where:{tenantId,status:"ACTIVE",archivedAt:null},select:{id:true,name:true},orderBy:{name:"asc"}}),
  ]);
  return {tenantId,apiSeasonId:config.defaultSeasonId,mappings,guardianLinks,orgUnits,
   memberships:memberships.map(m=>({...m,startsAt:m.startsAt.toISOString().slice(0,10)})),
   teams:teams.map(t=>({id:t.id,teamId:t.teamId,tenantId,displayName:t.displayName,name:t.team.name,shortName:t.team.shortName,seasonName:t.season.name})),
   people:people.map(p=>({id:p.id,firstName:p.firstName,lastName:p.lastName,birthDate:p.dateOfBirth?.toISOString().slice(0,10)??"",imageUrl:p.imageUrl}))};
 },{isolationLevel:"RepeatableRead",timeout:15000});
}

