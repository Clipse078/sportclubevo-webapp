import "server-only";
import {prisma} from "@/lib/db/prisma";
import {today} from "@/lib/finance/invoicing/model";
import {supportsChannel,safeUrl,visible,channelApproved,type Channel,type Slot} from "./model";
import {isMissingSponsorVisibilityColumn} from "../sponsor-channel-schema";

export async function installed(){
 const [row]=await prisma.$queryRaw<{ready:boolean}[]>`SELECT to_regclass('public."SponsorEdition"') IS NOT NULL AS ready`;
 return row.ready;
}
export async function partners(tenantId:string,ids?:string[]){
 const where={tenantId,status:"ACTIVE" as const,...(ids?{id:{in:ids}}:{})};
 const select={id:true,name:true,logoUrl:true,engagements:{where:{tenantId},select:{id:true,title:true,firstOn:true,endOn:true,display:true}}} as const;
 try {
 return await prisma.sponsorOrganisation.findMany({where,orderBy:{name:"asc"},select:{...select,websiteVisible:true,infoboardVisible:true}});
 }catch(error){
 if(!isMissingSponsorVisibilityColumn(error))throw error;
 // Studio cannot create new public authorisations while either column is absent.
 const rows=await prisma.sponsorOrganisation.findMany({where,orderBy:{name:"asc"},select});
 return rows.map(row=>({...row,websiteVisible:false,infoboardVisible:false}));
 }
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
 if(!tenant||!await installed())return null;
 const row=await current(tenant.id,c);
 if(!row)return null;
 const lookup=new Map((await partners(tenant.id,row.items.map(x=>x.id))).map(p=>[p.id,p]));
 const day=today();
 return {tenant:tenant.id,version:row.version,items:row.items.flatMap(x=>{
 const p=lookup.get(x.id);
 if(!p?.logoUrl||!channelApproved(c,p,x.deal)||!safeUrl(p.logoUrl)||!safeUrl(x.url)||!visible(x,p,day))return [];
 return [{id:x.id,name:p.name,logo:p.logoUrl,websiteUrl:x.url,scale:x.scale,tier:x.tier}];
 })};
}
