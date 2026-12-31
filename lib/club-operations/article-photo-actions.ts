"use server";
import {notFound,redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {readFreshRecordSources} from "@/lib/permissions/services/effective-permission-resolver";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {prisma} from "@/lib/db/prisma";
import {inventoryContext} from "./access";
import {currentOperationAuthority,concurrentOperation} from "./mutation-authority";
import {operationFailure} from "./operation-feedback";
import {photoPermission,photoVersionWhere} from "./article-photo-reader";
import {articlePhotoRef,isArticlePhotoMime} from "./article-photo";
import type {Inventory} from "./inventory";
const path="/vereinsleitung/material";
const notices={invalid:"Bild nicht verfügbar oder nicht als sicher geprüft. Es wurde nichts geändert.",stale:"Artikel oder Bild inzwischen geändert. Bitte neu laden."};
export async function searchArticlePhotos(t:string,user:string,term:string){
  const ctx=await inventoryContext();
  if(ctx.t!==t||ctx.user!==user||typeof term!=="string"||term.length>100)return [];
  const access=await photoPermission(ctx);if(!access)return [];
  const rows=await prisma.workspaceDocument.findMany({where:{...access.documentWhere,...(term.trim()?{name:{contains:term.trim(),mode:"insensitive"}}:{}),currentVersion:{is:photoVersionWhere(t)}},select:{id:true,name:true,currentVersion:{select:{id:true,tenantId:true,documentId:true,mimeType:true,sizeBytes:true}}},orderBy:[{updatedAt:"desc"},{id:"asc"}],take:20});
  const fresh=await photoPermission(ctx);if(!fresh)return [];
  return rows.flatMap(r=>r.currentVersion&&r.currentVersion.tenantId===t&&r.currentVersion.documentId===r.id&&fresh.documentIds.includes(r.id)&&isArticlePhotoMime(r.currentVersion.mimeType,r.currentVersion.sizeBytes)?[{documentId:r.id,versionId:r.currentVersion.id,name:r.name}]:[]);
}
export async function saveArticlePhoto(t:string,user:string,article:string,revision:number,data:FormData){
  const ctx=await inventoryContext();
  if(ctx.t!==t||ctx.user!==user||!/^[\w-]{1,110}$/.test(article)||!Number.isSafeInteger(revision)||revision<1)notFound();
  const href=path+"?item="+encodeURIComponent(article);
  const fail=(code:keyof typeof notices)=>operationFailure(data,notices,code,href+"&photoNotice="+code);
  const action=data.get("photoAction"),doc=data.get("documentId"),version=data.get("versionId");
  if(action!=="set"&&action!=="remove")return fail("invalid");
  const ref=action==="set"?articlePhotoRef({documentId:doc,versionId:version}):null;
  if(action==="set"&&!ref)return fail("invalid");
  const access=await photoPermission(ctx);if(!access||ref&&!access.documentIds.includes(ref.documentId))return fail("invalid");
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,t,user,{material:true}))notFound();
      const tenant=await tx.tenant.findUnique({where:{id:t},select:{key:true}});
      const rights=tenant?await readFreshRecordSources(tx,{tenantId:t,tenantKey:tenant.key,userId:user}):null;
      if(!rights||rights.denied.has(PERMISSIONS.WORKSPACE_VIEW)||![...rights.tenant,...rights.platform].includes(PERMISSIONS.WORKSPACE_VIEW))return "stale" as const;
      const [row]=await tx.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id=${article} ORDER BY revision DESC LIMIT 1`;
      if(!row||row.revision!==revision||row.body.archived||row.body.sample)return "stale" as const;
      if(ref){
        const v=await tx.workspaceDocumentVersion.findFirst({where:{...photoVersionWhere(t),id:ref.versionId,documentId:ref.documentId,document:{is:{tenantId:t,status:"ACTIVE",archivedAt:null,trashedAt:null,currentVersionId:ref.versionId}}},select:{id:true,mimeType:true,sizeBytes:true}});
        if(!v||!isArticlePhotoMime(v.mimeType,v.sizeBytes))return "stale" as const;
      }
      const old=articlePhotoRef(row.body.photo);
      if(!ref&&!old||ref&&old?.documentId===ref.documentId&&old.versionId===ref.versionId)return "ok" as const;
      const next={...row.body,detail:""};delete next.batchId;delete next.movementNote;
      if(ref)next.photo=ref;else delete next.photo;
      const count=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${article},'stock',${revision+1},${JSON.stringify(next)}::jsonb,${user},${ref?"Artikelbild verknüpft":"Artikelbild entfernt"}) ON CONFLICT DO NOTHING`;
      return count===1?"ok" as const:"stale" as const;
    },{isolationLevel:"Serializable"});
    if(result!=="ok")return fail(result);
  }catch(error){if(concurrentOperation(error))return fail("stale");throw error;}
  revalidatePath(path);redirect(href+"&photoNotice=saved");
}
