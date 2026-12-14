import type {PrismaClient} from "@prisma/client";
import {normalizeImportContactSnapshot,type PersonImportContactSnapshot} from "./import-contacts";
export type ImportedContactRecord={id:string;createdAt:string;sourceLabel:string;contacts:PersonImportContactSnapshot|null};
export async function readPersonImportContactSnapshots(db:Pick<PrismaClient,"personImportContactSnapshot">,tenantId:string,personId:string):Promise<ImportedContactRecord[]>{
 const records=await db.personImportContactSnapshot.findMany({where:{tenantId,personId,person:{tenantId}},orderBy:[{createdAt:"desc"},{id:"desc"}],take:8,select:{id:true,createdAt:true,source:true,sourceRecordKind:true,contactJson:true}});
 return records.map(record=>{
  let contacts:PersonImportContactSnapshot|null=null;
  try{contacts=normalizeImportContactSnapshot(record.contactJson);}catch{}
  const provider=record.source.split(":")[0],sourceLabel=provider==="CLUBCORNER"?"Clubcorner":provider.slice(0,40);
  return {id:record.id,createdAt:record.createdAt.toISOString(),sourceLabel:sourceLabel+(record.sourceRecordKind==="PLAYER_REGISTER"?" · Spielerregister":record.sourceRecordKind==="MEMBER_DIRECTORY"?" · Mitgliederverzeichnis":""),contacts};
 });
}
