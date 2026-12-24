"use server";
import {z} from "zod";
import {prisma} from "@/lib/db/prisma";
import {requireSponsorApiManage} from "@/lib/sponsoring/sponsor-api-access";
import {writeAuditRecord} from "@/lib/audit/audit-record";
import {supportsChannel,channel,placements,safeUrl,channelApproved} from "./model";
import {partners,installed} from "./data";

export async function saveEdition(input:unknown){
 const access=await requireSponsorApiManage();
 if(!access.ok)return "Keine Berechtigung.";
 const {tenantId:tenant,session}=access.ctx;
 const actor=session.user?.id;
 if(!actor||session.user.isImpersonating||session.user.activeTenantId!==tenant)return "Keine Berechtigung.";
 const parsed=z.object({channel,items:placements,version:z.number().int().nonnegative(),mode:z.enum(["draft","now","schedule"]),at:z.string().datetime().nullable()}).safeParse(input);
 if(!parsed.success)return "Bitte Links, Zeiträume und Hauptsponsor prüfen.";
 const {channel:c,items,version,mode,at}=parsed.data;
 if(!supportsChannel(access.ctx.tenantKey,c)||!await installed())return "Platzierung nicht verfügbar.";
 if(c!=="board"&&mode!=="draft"&&!await prisma.tenant.count({where:{id:tenant,status:"ACTIVE",websiteEnabled:true}}))return "Die Vereinswebsite ist deaktiviert.";
 const live=mode==="draft"?null:mode==="now"?new Date():at?new Date(at):null;
 if(mode==="schedule"&&(!live||live.getTime()<=Date.now()))return "Bitte einen Zeitpunkt in der Zukunft wählen.";
 const lookup=new Map((await partners(tenant,items.map(x=>x.id))).map(p=>[p.id,p]));
 for(const x of items){
 const p=lookup.get(x.id);
 if(!p||x.deal&&!p.engagements.some(d=>d.id===x.deal))return "Sponsor oder Engagement nicht verfügbar.";
 if(live&&(!channelApproved(c,p,x.deal)||(c!=="board"&&(!p.logoUrl||!safeUrl(p.logoUrl)||!safeUrl(x.url)))))return p.name+" · Bitte zuerst die Kanal-Freigabe im Sponsorprofil sowie Logo, Link oder Engagement prüfen.";
 }
 try{
 await prisma.$transaction(async tx=>{
 const [head]=await tx.$queryRaw<{v:number}[]>`SELECT COALESCE(MAX(version),0) v FROM "SponsorEdition" WHERE tenant=${tenant} AND channel=${c}`;
 if(head.v!==version)throw new Error("conflict");
 if(live)await tx.$executeRaw`UPDATE "SponsorEdition" SET cancelled=now() WHERE tenant=${tenant} AND channel=${c} AND live>now() AND cancelled IS NULL`;
 await tx.$executeRaw`INSERT INTO "SponsorEdition" (tenant,channel,version,items,actor,live) VALUES (${tenant},${c},${version+1},${JSON.stringify(items)}::jsonb,${actor},${live})`;
 await writeAuditRecord(tx,{tenantId:tenant,actorUserId:actor,moduleKey:"sponsoring",entityType:"SponsorEdition",entityId:c+"-"+(version+1),action:"studio."+mode});
 });
 return "";
 }catch{return "Speichern fehlgeschlagen. Bitte Version prüfen und neu laden.";}
}
