import "server-only";
import {prisma} from "@/lib/db/prisma";
import {Prisma} from "@prisma/client";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {requireWorkspaceApiActor} from "@/lib/workspace/workspace-api-actor";
import {buildWorkspaceReadWhere} from "@/lib/workspace/access/query-predicate";
import {cleanDevelopmentReferenceVersionWhere} from "@/lib/workspace/reference/clean-reference-version";
import {currentOperationAuthority} from "./mutation-authority";
import {inventoryContext} from "./access";
import {articlePhotoRef,articlePhotoUrl,ARTICLE_PHOTO_MIMES,ARTICLE_PHOTO_MAX_BYTES,isArticlePhotoMime} from "./article-photo";
import type {Inventory} from "./inventory";
type Context=Awaited<ReturnType<typeof inventoryContext>>;
export async function photoPermission(ctx:Context){
  const access=await requireWorkspaceApiActor(PERMISSIONS.WORKSPACE_VIEW,{fresh:true});
  if(!access.ok||access.tenantId!==ctx.t||access.actorUserId!==ctx.user||access.session.user?.id!==ctx.user||access.actor.identity.tenantId!==ctx.t||access.actor.identity.userId!==ctx.user||access.actor.membership.tenantId!==ctx.t||access.actor.graph.tenantId!==ctx.t||!await currentOperationAuthority(prisma,ctx.t,ctx.user,{material:true}))return null;
  if(!access.actor.permissionKeys.includes(PERMISSIONS.WORKSPACE_VIEW))return null;
  return buildWorkspaceReadWhere(access.actor);
}
export function photoVersionWhere(t:string){
  return {...cleanDevelopmentReferenceVersionWhere(t),mimeType:{in:[...ARTICLE_PHOTO_MIMES]},sizeBytes:{gt:0,lte:ARTICLE_PHOTO_MAX_BYTES}};
}
export async function readArticlePhotoViews(ctx:Context,articleIds:string[],needPicker=false){
  const result:Record<string,{src:string;name:string}>={};
  if(!articleIds.length||articleIds.length>100)return {enabled:false,photos:result};
  const rows=await prisma.$queryRaw<{id:string;body:Pick<Inventory,"photo">}[]>`SELECT DISTINCT ON(id) id,jsonb_build_object(\'photo\',body->\'photo\') AS body FROM "ClubOperation" WHERE tenant=${ctx.t} AND kind='stock' AND id IN (${Prisma.join(articleIds)}) ORDER BY id,revision DESC`;
  if(!needPicker&&!rows.some(r=>articlePhotoRef(r.body.photo)))return {enabled:false,photos:result};
  const access=await photoPermission(ctx);
  if(!access)return {enabled:false,photos:result};
  const refs=rows.flatMap(r=>{const ref=articlePhotoRef(r.body.photo);return ref&&access.documentIds.includes(ref.documentId)?[{article:r.id,...ref}]:[]});
  if(!refs.length)return {enabled:true,photos:result};
  const versions=await prisma.workspaceDocumentVersion.findMany({where:{...photoVersionWhere(ctx.t),id:{in:refs.map(r=>r.versionId)}},select:{id:true,documentId:true,mimeType:true,sizeBytes:true,document:{select:{name:true}}}});
  const fresh=await photoPermission(ctx);if(!fresh)return {enabled:false,photos:result};
  const byId=new Map(versions.map(v=>[v.id,v]));
  for(const ref of refs){
    const v=byId.get(ref.versionId);
    if(!v||v.documentId!==ref.documentId||!fresh.documentIds.includes(ref.documentId)||!isArticlePhotoMime(v.mimeType,v.sizeBytes))continue;
    Object.defineProperty(result,ref.article,{value:{src:articlePhotoUrl(ref),name:v.document.name},enumerable:true,configurable:true});
  }
  return {enabled:true,photos:result};
}
