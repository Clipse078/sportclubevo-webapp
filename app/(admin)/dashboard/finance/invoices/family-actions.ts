"use server";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {prisma} from "@/lib/db/prisma";
import {Prisma} from "@prisma/client";
import {readFreshRecordSources} from "@/lib/permissions/services/effective-permission-resolver";
import {canReviewMembershipFamily} from "@/lib/finance/invoicing/family-access";
import {invoiceContext} from "@/lib/finance/invoicing/access";
import {invoiceAppearance} from "@/lib/finance/invoicing/appearance";
import {authorize,contacts,InvoiceError} from "@/lib/finance/invoicing/service";
import {catalog} from "@/lib/finance/invoicing/pricing";
import {calculateFamily,householdSchema,type Household} from "@/lib/finance/invoicing/household";
import {today,termsSchema,issuerSchema,debtorSchema} from "@/lib/finance/invoicing/model";
import {PERMISSIONS} from "@/lib/permissions/permissions";

async function access(id:string){
  const a=await invoiceContext();
  if(a.ctx.tenantId!==id||!canReviewMembershipFamily(a.ctx)) throw new Error("Zugriff fehlt");
  return a;
}
async function linked(db: Pick<Prisma.TransactionClient,"guardianRelationship">,tenantId:string,ids:string[]){
  const links=await db.guardianRelationship.findMany({
    where:{tenantId,childPersonId:{in:ids},childPerson:{tenantId,isActive:true},guardianPerson:{tenantId,isActive:true}},
    select:{childPersonId:true,guardianPerson:{select:{id:true,firstName:true,lastName:true,street:true,houseNumber:true,postalCode:true,city:true,country:true,email:true,imageUrl:true}}}
  });
  return links
    .filter((l,i)=>links.findIndex(x=>x.guardianPerson.id===l.guardianPerson.id)===i)
    .map(({guardianPerson:p})=>({id:p.id,eligible:ids.filter(id=>id===p.id||links.some(l=>l.childPersonId===id&&l.guardianPerson.id===p.id)).map(id=>"member:"+id),imageUrl:p.imageUrl,debtor:{key:"manual",name:[p.firstName,p.lastName].join(" "),street:p.street??"",houseNumber:p.houseNumber??"",postalCode:p.postalCode??"",city:p.city??"",countryCode:/^(schweiz|switzerland|suisse|svizzera)$/i.test(p.country??"")?"CH":p.country?.toUpperCase()??"",email:p.email??""}}));
}
export async function familyPayers(tenantId:string,keys:string[]){
  const {ctx}=await access(tenantId);
  const list=z.array(z.string().regex(/^member:[\w-]+$/)).min(1).max(10).parse(keys);
  if(new Set(list).size!==list.length||(await contacts(prisma,ctx,list)).length!==list.length)return [];
  const options=await linked(prisma,tenantId,list.map(k=>k.slice(7)));
  const current=await access(tenantId);
  if(current.ctx.userId!==ctx.userId)return [];
  return options;
}

export async function confirmFamily(tenantId:string,input:Household,review:string){
  const {ctx,tenant}=await access(tenantId);
  try{
    const h=householdSchema.parse(input);
    const keys=h.members.map(m=>m.key);
    const issuedOn=today();
    const appearance=await invoiceAppearance(tenant);
    if(h.due<issuedOn||appearance.unavailable)throw new InvoiceError("Fälligkeit oder Vereinslogo prüfen.");
    const {renderClubInvoice}=await import("@/lib/finance/invoicing/pdf");
    const numbers=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "tenantId" FROM "ClubInvoiceProfile" WHERE "tenantId"=${tenantId} FOR UPDATE`;
      const rights=await readFreshRecordSources(tx,{tenantId,tenantKey:tenant.key,userId:ctx.userId});
      if(!rights)throw new InvoiceError("Zugriff fehlt");
      const live={...ctx,permissionKeys:new Set([...rights.platform,...rights.tenant].filter(key=>!rights.denied.has(key))),deniedPermissionKeys:rights.denied};
      authorize(live);
      if(!canReviewMembershipFamily(live))throw new InvoiceError("Zugriff fehlt");
      const [people,options]=await Promise.all([contacts(tx,live,keys),linked(tx,tenantId,keys.map(k=>k.slice(7)))]);
      const payer=options.find(p=>p.id===h.guardian&&keys.every(k=>p.eligible.includes(k)));
      if(!payer)throw new InvoiceError("Familienzuordnung prüfen.");
      const profile=await tx.clubInvoiceProfile.findUniqueOrThrow({where:{tenantId}});
      const years=await tx.financeYear.findMany({where:{tenantId,name:h.season,archivedAt:null,status:"ACTIVE"},select:{id:true}});
      if(years.length!==1)throw new InvoiceError("Aktives Finanzjahr prüfen.");
      const issuer=issuerSchema.parse(profile.issuer);
      const rules=catalog.parse(profile.tariffs);
      if(!live.permissionKeys.has(PERMISSIONS.TEAMS_VIEW)&&rules.some(t=>t.team))throw new InvoiceError("Teamrechte fehlen.");
      const result=calculateFamily(h,people,rules);
      const recipients=result.invoices.map((bill,j)=>{
        const who=options.find(p=>p.id===(h.recipients?.[j]||h.guardian)&&bill.items.every(r=>p.eligible.includes(r.key)));
        if(!who)throw new InvoiceError("Rechnungsempfänger prüfen.");
        return who.debtor;
      });
      if(!result.net||JSON.stringify([recipients,result])!==review)throw new InvoiceError("Daten geändert. Vorschau neu laden.");
      const batch=("Mitgliederbeitrag "+h.season).toLowerCase().replace(/\s+/g," ");
      const previous=await tx.clubInvoice.findMany({where:{tenantId,status:{not:"VOID"},OR:[{batch},{snapshot:{path:["familyYear"],equals:years[0].id}},{snapshot:{path:["terms","service"],equals:h.season}}]},select:{target:true,snapshot:true}});
      if(previous.some(i=>(keys.includes(i.target)&&((i.snapshot as {terms?:{title?:string}}).terms?.title?.toLowerCase().startsWith("mitgliederbeitrag")||!!(i.snapshot as {familyYear?:string}).familyYear))||(i.snapshot as {memberKeys?:string[]}).memberKeys?.some(k=>keys.includes(k))))
        throw new InvoiceError("Bereits fakturiert. Bestehende Rechnungen prüfen.");
      const year=issuedOn.slice(0,4);
      const last=await tx.clubInvoice.findFirst({where:{tenantId,number:{startsWith:year+"-"}},orderBy:{number:"desc"},select:{number:true}});
      let seq=Number(last?.number.slice(-6)??0);
      const created:string[]=[];
      for(const [index,bill] of result.invoices.entries()){
        const debtor=debtorSchema.parse(recipients[index]);
        if(bill.items.length>5||++seq>999999)throw new InvoiceError("Rechnung aufteilen oder Nummernkreis prüfen.");
        const id=randomUUID(),number=year+"-"+String(seq).padStart(6,"0");
        const terms=termsSchema.parse({batch:"Mitgliederbeitrag "+h.season,title:"Mitgliederbeitrag",service:h.season,rate:"none",amountMinor:bill.amount,dueOn:h.due});
        const lines=bill.items.map(r=>({name:r.name+" · "+r.tariff+(r.net<r.gross?" (-"+((r.gross-r.net)/100).toFixed(2)+")":""),amountMinor:r.net,quantity:1}));
        const snapshot={issuer,debtor,terms,lines,familyYear:years[0].id,memberKeys:[...bill.items.map(r=>r.key),...(index===0?result.rows.filter(r=>!r.net).map(r=>r.key):[])],family:h,allocation:bill.items};
        const pdf=await renderClubInvoice(snapshot,tenantId,id,number,issuedOn,appearance);
        await tx.clubInvoice.create({data:{tenantId,id,number,batch,target:bill.items[0].key,snapshot,reference:pdf.reference,amountMinor:bill.amount,issuedOn,dueOn:h.due,pdf:Buffer.from(pdf.pdf),events:{create:{actorId:ctx.userId,kind:"Erstellt",detail:terms.batch+" · "+h.mode}}},select:{id:true}});
        created.push(number);
      }
      return created;
    },{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    return {numbers};
  }catch(e){
    return {error:e instanceof InvoiceError?e.message:"Keine Bestätigung. Finanzjahr, Adresse, Tarif und Rechnungsliste prüfen."};
  }
}
