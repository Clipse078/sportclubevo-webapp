import type { Prisma } from "@prisma/client";
import { reviewerLabels } from "../reviewer-labels";
import type { InventoryLot } from "./inventory";
import type { CustodyChoice, SeasonChoice } from "./inventory-batch";

type Db=Prisma.TransactionClient;
export async function activeCustodySeasons(db:Db,tenant:string,team:string):Promise<SeasonChoice[]>{
  const rows=await db.teamSeason.findMany({where:{teamId:team,team:{tenantId:tenant,isActive:true},status:"ACTIVE"},select:{id:true,season:{select:{name:true,startDate:true}}},orderBy:[{season:{startDate:"desc"}},{id:"asc"}],take:51});
  if(rows.length>50)return [];
  return rows.map(r=>({id:r.id,name:r.season.name}));
}
/** The allocation's season is scoped to its actual team, and a custodian
 * label is returned only with independently verified people authority. */
export async function custodyDirectory(db:Db,tenant:string,lots:InventoryLot[],people:boolean){
  const scoped=lots.filter(l=>l.custody);
  if(scoped.length>20000)throw Error("Saisonbestand zu gross");
  const seasonIds=[...new Set(scoped.map(l=>l.custody!.teamSeasonId))];
  const personIds=[...new Set(scoped.map(l=>l.custody!.personId))];
  const [seasons,persons]=await Promise.all([
    seasonIds.length?db.teamSeason.findMany({where:{id:{in:seasonIds},team:{tenantId:tenant}},select:{id:true,teamId:true,season:{select:{name:true}}}}):[],
    people&&personIds.length?db.person.findMany({where:{tenantId:tenant,id:{in:personIds}},select:{id:true,firstName:true,lastName:true,isActive:true}}):[],
  ]);
  const seasonMap=new Map(seasons.map(s=>[s.id,s]));
  const names=new Map(reviewerLabels(persons.map(p=>({id:p.id,name:p.firstName+" "+p.lastName+(!p.isActive?" · inaktiv":"")})),"Person").map(p=>[p.id,p.name]));
  return (lot:InventoryLot):CustodyChoice|null=>{
    const c=lot.custody;if(!c)return null;
    const season=seasonMap.get(c.teamSeasonId);
    return {id:c.id,due:lot.due,quantity:lot.quantity,season:season?.teamId===lot.holder.slice(5)?season.season.name:"Saison nicht verfügbar",...(season?.teamId===lot.holder.slice(5)?{teamSeasonId:season.id}:{}),custodian:people?names.get(c.personId)??"Person nicht verfügbar":"Verantwortung geschützt"};
  };
}

/** The same explicit destination predicate for direct and approval-based issues. */
export async function activeCustodyAssignment(db:Db,tenant:string,team:string,seasonId:string,personId:string){
  if(![team,seasonId,personId].every(id=>typeof id==="string"&&/^[\w-]{1,110}$/.test(id)))return null;
  const [season,person]=await Promise.all([
    db.teamSeason.findFirst({where:{id:seasonId,teamId:team,team:{tenantId:tenant,isActive:true},status:"ACTIVE"},select:{id:true,season:{select:{name:true}}}}),
    db.person.findFirst({where:{id:personId,tenantId:tenant,isActive:true},select:{id:true,firstName:true,lastName:true}}),
  ]);
  return season&&person?{season:season.season.name,person:{id:"person:"+person.id,name:[person.firstName,person.lastName].join(" ").trim()}}:null;
}
