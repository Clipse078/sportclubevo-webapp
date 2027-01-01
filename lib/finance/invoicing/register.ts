import { withoutFields } from "../../shared/without-fields";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { canApproveFinanceCommitments } from "@/lib/finance/commitment/finance-commitment-authorization";
import { authorize, contacts, InvoiceError } from "./service";
import { address, today } from "./model";

const id = z.string().trim().min(1).max(160);
const line = z.string().trim().min(1).max(120).regex(/^[^\x00-\x1f]+$/);
const draft = address.partial().extend({
  name:address.shape.name, email:z.string().trim().email().max(254).or(z.literal("")),
  street:z.string().trim().max(38),postalCode:z.string().trim().max(10),
  houseNumber:z.string().trim().max(8),city:z.string().trim().max(30),countryCode:address.shape.countryCode,
  customer:z.boolean(),supplier:z.boolean(),
});
const command=z.discriminatedUnion("op",[
 z.object({op:z.literal("save"),id:id.optional(),version:z.number().int().positive().optional(),
   source:z.string().regex(/^(member|sponsor):[\w-]+$/).max(160).optional(),record:draft}),
 z.object({op:z.literal("archive"),id,version:z.number().int().positive(),archived:z.boolean()}),
 z.object({op:z.literal("bill"),id,version:z.number().int().positive(),number:line,title:line,
   issuedOn:z.string().date(),dueOn:z.string().date(),currency:z.enum(["CHF","EUR"]),
   amountMinor:z.number().int().positive().max(99999999),evidence:z.string().trim().max(200)}),
 z.object({op:z.literal("approve"),id}),
 z.object({op:z.literal("paid"),id,paidOn:z.string().date(),note:line}),
 z.object({op:z.literal("void"),id,note:line,status:z.enum(["PENDING","APPROVED"])}),
]);
const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
const stale="Eintrag geändert oder nicht verfügbar. Bitte neu laden.";
function check(x:unknown,message=stale):asserts x {if(!x)throw new InvoiceError(message)}

export async function registerData(db:PrismaClient,ctx:FinanceAuthContext,includeBills=true, key?:string) {
  authorize(ctx);
  const where={tenantId:ctx.tenantId};
  const partyWhere = key === undefined ? where : {
    ...where, ...(key.startsWith("party:") ? { id:key.slice(6), source:null } : { source:key }),
  };
  const [parties,bills]=await Promise.all([
    db.clubFinanceParty.findMany({where:partyWhere,orderBy:{name:"asc"}}),
    includeBills ? db.clubSupplierBill.findMany({where:key===undefined ? where : {...where,party:partyWhere},orderBy:[{dueOn:"asc"},{number:"asc"}]}) : [],
  ]);
  return {
    parties:parties.map(({address,...p})=>({
      ...withoutFields(p,"tenantId","updatedAt","updatedBy","identity"),...(address as {street:string;houseNumber:string;city:string;countryCode:string;postalCode:string}),
    })),
    bills:bills.map(({createdBy,createdAt,approvedAt,closedAt,...b})=>({
      ...withoutFields(b,"approvedBy","closedBy","tenantId","normalized"),canApprove:createdBy!==ctx.userId && canApproveFinanceCommitments(ctx),
      createdAt:createdAt.toISOString(),approvedAt:approvedAt?.toISOString(),closedAt:closedAt?.toISOString(),
    })),
  };
}
export type RegisterData=Awaited<ReturnType<typeof registerData>>;

export async function updateRegister(db:PrismaClient,ctx:FinanceAuthContext,input:unknown) {
  authorize(ctx);
  const {tenantId,userId}=ctx;
  const parsed=command.safeParse(input);
  check(parsed.success,"Bitte Pflichtfelder, Beträge, E-Mail und Datumsangaben prüfen.");
  const action=parsed.data;
  if(action.op==="save"){
    const {customer,supplier,email,name,...fields}=action.record;
    check(customer||supplier,"Mindestens eine Rolle auswählen.");
    const existing=action.id ? await db.clubFinanceParty.findUnique({where:{tenantId_id:{tenantId,id:action.id}}}) : null;
    if(action.id)check(existing && action.version===existing.version && !existing.archived);
    const source=existing?.source ?? (existing ? null : action.source ?? null);
    if(source) {
      check(customer,"Verknüpfte Kontakte bleiben Debitoren.");
      const [contact]=await contacts(db,ctx,[source]);
      check(contact && contact.key===source && name===contact.name,"Quelldaten oder Zugriffsrechte prüfen.");
    }
    const identity=source ?? "custom:"+normalize(name);
    check(!await db.clubFinanceParty.count({where:{tenantId,identity,...(existing?{id:{not:existing.id}}:{})}}),"Kontakt bereits vorhanden.");
    const data={name,email,customer,supplier,address:fields,identity,source,updatedBy:userId};
    if(!existing){
      const p=await db.clubFinanceParty.create({data:{tenantId,...data}});
      return p.id;
    }
    return db.$transaction(async tx=>{
      const changed=await tx.clubFinanceParty.updateMany({
        where:{tenantId,id:existing.id,version:existing.version,archived:false},
        data:{...data,version:{increment:1}},
      });
      check(changed.count===1);
      if(!supplier)check(!await tx.clubSupplierBill.count({where:{tenantId,partyId:existing.id}}),"Lieferant mit Belegen kann nicht entfernt werden.");
      if(!customer)check(!await tx.clubInvoice.count({where:{tenantId,target:source??"party:"+existing.id}}),"Debitor mit Rechnungen kann nicht entfernt werden.");
      return existing.id;
    });
  }
  const {id:recordId}=action;
  if(action.op==="archive"||action.op==="bill"){
    return db.$transaction(async tx=>{
      const change=await tx.clubFinanceParty.updateMany({
        where:{tenantId,id:recordId,version:action.version,...(action.op==="bill"?{supplier:true,archived:false}:{archived:!action.archived})},
        data:{version:{increment:1},updatedBy:userId,...(action.op==="archive"?{archived:action.archived}:{})},
      });
      check(change.count===1);
      const p=await tx.clubFinanceParty.findUniqueOrThrow({where:{tenantId_id:{tenantId,id:recordId}}});
      if(action.op==="archive"){
        if(action.archived){
          const outgoing=await tx.clubInvoice.count({where:{tenantId,target:p.source??"party:"+recordId,status:"OPEN"}});
          const incoming=await tx.clubSupplierBill.count({where:{tenantId,partyId:recordId,status:{in:["PENDING","APPROVED"]}}});
          check(!incoming&&!outgoing,"Zuerst offene Rechnungen klären.");
        }
      }else{
        check(action.issuedOn<=today() && action.issuedOn<=action.dueOn,"Rechnungsdatum und Fälligkeit prüfen.");
        const {number,title,issuedOn,dueOn,amountMinor,currency,evidence}=action;
        check(!await tx.clubSupplierBill.count({where:{tenantId,partyId:p.id,normalized:normalize(number).replace(/\s/g,"")}}),"Rechnungsnummer bereits erfasst.");
        await tx.clubSupplierBill.create({data:{
          tenantId,partyId:p.id,supplierName:p.name,createdBy:userId,number,title,issuedOn,dueOn,amountMinor,currency,evidence,
          normalized:normalize(number).replace(/\s/g,""),
        }});
      }
      return recordId;
    });
  }
  const where={tenantId,id:recordId};
  const bill=await db.clubSupplierBill.findFirst({where});
  check(bill);
  const now=new Date();
  if(action.op==="approve"){
    check(canApproveFinanceCommitments(ctx) && bill.createdBy!==userId,"Freigabe durch eine zweite berechtigte Person erforderlich.");
    check((await db.clubSupplierBill.updateMany({where:{...where,status:"PENDING"},data:{status:"APPROVED",approvedAt:now,approvedBy:userId}})).count===1);
  }else{
    if(action.op==="paid")check(action.paidOn>=bill.issuedOn && action.paidOn<=today(),"Zahlungsdatum prüfen.");
    check((await db.clubSupplierBill.updateMany({
      where:{...where,status:action.op==="paid"?"APPROVED":action.status},
      data:{status:action.op==="paid"?"PAID":"VOID",closedBy:userId,closedAt:now,note:action.note,
        ...(action.op==="paid"?{paidOn:action.paidOn}:{})},
    })).count===1);
  }
  return bill.partyId;
}
