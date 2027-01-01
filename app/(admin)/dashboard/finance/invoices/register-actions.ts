"use server";
import {prisma} from "@/lib/db/prisma";
import {invoiceContext} from "@/lib/finance/invoicing/access";
import {updateRegister} from "@/lib/finance/invoicing/register";
import {InvoiceError} from "@/lib/finance/invoicing/service";

export async function saveRegister(tenantId:string,command:unknown) {
  const {ctx}=await invoiceContext();
  if (ctx.tenantId!==tenantId) return {error:"Verein gewechselt. Bitte neu laden."};
  try {
    const id=await updateRegister(prisma,ctx,command);
    const party=await prisma.clubFinanceParty.findUniqueOrThrow({
      where:{tenantId_id:{tenantId,id}},select:{source:true},
    });
    return {id,key:party.source??"party:"+id};
  }catch(error){
    if(error instanceof InvoiceError)return {error:error.message};
    if((error as {code?:string})?.code==="P2002")
      return {error:"Kontakt oder Rechnungsnummer bereits vorhanden. Auch das Archiv prüfen."};
    return {error:"Speicherung nicht bestätigt. Bitte neu laden und prüfen."};
  }
}
