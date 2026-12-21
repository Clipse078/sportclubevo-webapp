import "server-only";
import {prisma} from "@/lib/db/prisma";
import {today} from "@/lib/finance/invoicing/model";
import {supportsChannel,safeUrl,visible,type Channel,type Slot} from "./model";

export async function installed(){
 const [row]=await prisma.$queryRaw<{ready:boolean}[]>`SELECT to_regclass('public."SponsorEdition"') IS NOT NULL AS ready`;
 return row.ready;
}
export function partners(tenantId:string,ids?:string[]){
 return prisma.sponsorOrganisation.findMany({where:{tenantId,status:"ACTIVE",...(ids?{id:{in:ids}}:{})},orderBy:{name:"asc"},
 select:{id:true,name:true,logoUrl:true,engagements:{where:{tenantId},select:{id:true,title:true,firstOn:true,endOn:true,display:true}}}});
}
export type Edition={version:number;items:Slot[];live:Date|null;cancelled:Date|null;created:Date};
export async function current(tenant:string,c:Channel){
 const [row]=await prisma.$queryRaw<Edition[]>`SELECT version,items,live,created,cancelled FROM "SponsorEdition"
 WHERE tenant=${tenant} AND channel=${c} AND cancelled IS NULL AND live<=now() ORDER BY live DESC,version DESC LIMIT 1`;
 return row;
}
export async function published(key:string,c:Channel){
 if(c==="board"||!supportsChannel(key,c))return null;
 const tenant=await prisma.tenant.findFirst({where:{key,status:"ACTIVE",websiteEnabled:true},select:{id:true}});
 if(!tenant)return null;
 const row=await current(tenant.id,c);
 if(!row)return null;
 const lookup=new Map((await partners(tenant.id,row.items.map(x=>x.id))).map(p=>[p.id,p]));
 const day=today();
 return {tenant:tenant.id,version:row.version,items:row.items.flatMap(x=>{
 const p=lookup.get(x.id);
 if(!p?.logoUrl||!safeUrl(p.logoUrl)||!safeUrl(x.url)||!visible(x,p,day))return [];
 return [{id:x.id,name:p.name,logo:p.logoUrl,websiteUrl:x.url,scale:x.scale,tier:x.tier}];
 })};
}
