"use server";
import {Prisma} from "@prisma/client";
import {notFound,redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/db/prisma";
import {readFreshRecordSources} from "@/lib/permissions/services/effective-permission-resolver";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {inventoryContext} from "./access";
import {currentOperationAuthority,concurrentOperation} from "./mutation-authority";
import {cartId,validOrderCart,type TeamOrderCart} from "./team-order-cart";
import {receiptDelta,type StockRevision} from "./cart-receipt-evidence";
import {receiptBillKey,validReceiptIdentity,validReceiptBillReference,approvedBill,parseBillSelection,createReceiptBillReference,type ReceiptIdentity,type ReceiptBillReference} from "./receipt-bill-reference";
import {operationFailure} from "./operation-feedback";
const path="/vereinsleitung/material";
const base=path+"?sicht=teambedarf&belege=1";
const notices={invalid:"Bitte freigegebene Rechnung und Lieferscheinreferenz prüfen.",stale:"Rechnung oder Wareneingang geändert oder bereits verknüpft. Bitte neu laden."};
type CartRow={id:string;revision:number;body:TeamOrderCart};
type RefRow={id:string;body:ReceiptBillReference;changed:Date};
const billSelect={id:true,status:true,approvedBy:true,createdBy:true,approvedAt:true,number:true,supplierName:true,issuedOn:true} satisfies Prisma.ClubSupplierBillSelect;
async function authority(db:Prisma.TransactionClient,t:string,user:string){
  if(!await currentOperationAuthority(db,t,user,{material:true,teams:true,people:true}))return false;
  const tenant=await db.tenant.findFirst({where:{id:t,status:"ACTIVE"},select:{key:true}});
  if(!tenant)return false;
  const rights=await readFreshRecordSources(db,{tenantId:t,tenantKey:tenant.key,userId:user});
  return Boolean(rights&&[P.FINANCE_VIEW,P.FINANCE_ADMIN].every(key=>!rights.denied.has(key)&&(rights.tenant.includes(key)||rights.platform.includes(key))));
}
export async function canMatchReceiptBill(t:string,user:string){
  const ctx=await inventoryContext();
  return ctx.t===t&&ctx.user===user&&ctx.teams&&ctx.people&&await authority(prisma,t,user);
}
function matches(r:ReceiptIdentity,v:ReceiptIdentity){
  return r.cartId===v.cartId&&r.articleId===v.articleId&&r.stockRevision===v.stockRevision;
}
function selectionHref(r:ReceiptIdentity){
  return base+"&"+new URLSearchParams({belegCart:r.cartId,belegArtikel:r.articleId,belegZugang:String(r.stockRevision)});
}
async function snapshot(tx:Prisma.TransactionClient,t:string,user:string,selected:ReceiptIdentity|null,search:string){
  if(!await authority(tx,t,user))notFound();
  const carts=await tx.$queryRaw<CartRow[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON(id) id,revision,body,changed FROM "ClubOperation" WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND body->>'cartState' IN ('reviewed','completed') AND EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(body->'lines')='array' THEN body->'lines' ELSE '[]'::jsonb END) l WHERE l ? 'receiptLinks') ORDER BY changed DESC,id LIMIT 201`;
  if(carts.length>200||carts.some(c=>!validOrderCart(c.body)))return null;
  const scopes=await tx.teamSeason.findMany({where:{id:{in:carts.map(c=>c.body.teamSeasonId)},team:{tenantId:t}},select:{id:true,teamId:true,team:{select:{name:true}},season:{select:{name:true}}}});
  const receipts=carts.flatMap(c=>{
    const scope=scopes.find(s=>s.id===c.body.teamSeasonId&&s.teamId===c.body.teamId);
    return !scope?[]:c.body.lines.flatMap(l=>(l.receiptLinks??[]).map(r=>({cartId:c.id,articleId:l.id,stockRevision:r.stockRevision,quantity:r.quantity,cartRevision:c.revision,title:l.title,team:scope.team.name,season:scope.season.name})));
  });
  if(receipts.length>500||receipts.some(r=>!cartId.test(r.cartId)||!validReceiptIdentity(r)))return null;
  const references=receipts.length?await tx.$queryRaw<RefRow[]>`SELECT id,body,changed FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND body->>'type'='team-material-receipt-bill-v1' AND id IN (${Prisma.join(receipts.map(receiptBillKey))})`:[];
  if(references.some(r=>!validReceiptBillReference(r.body)||r.id!==receiptBillKey(r.body))||new Set(references.map(r=>r.id)).size!==references.length)return null;
  const existingBills=await tx.clubSupplierBill.findMany({where:{tenantId:t,id:{in:references.map(r=>r.body.billId)}},select:billSelect});
  const rows=receipts.map(r=>{
    const ref=references.find(x=>matches(x.body,r));
    const bill=ref?existingBills.find(b=>b.id===ref.body.billId):null;
    return {...r,reference:ref?{deliveryReference:ref.body.deliveryReference,changed:ref.changed.toISOString(),number:bill?.number??null,supplier:bill?.supplierName??null,status:bill?.status??"UNAVAILABLE",valid:Boolean(bill&&approvedBill(bill)&&bill.approvedAt.toISOString()===ref.body.approvedAt)}:null};
  });
  const chosen=selected?rows.find(r=>matches(r,selected)):null;
  const bills=chosen&&!chosen.reference?await tx.clubSupplierBill.findMany({where:{tenantId:t,status:{in:["APPROVED","PAID"]},approvedAt:{not:null},...(search?{OR:[{number:{contains:search,mode:"insensitive"}},{supplierName:{contains:search,mode:"insensitive"}}]}:{})},select:billSelect,orderBy:[{approvedAt:"desc"},{id:"asc"}],take:31}):[];
  return {rows,selected:chosen??null,truncated:bills.length>30,bills:bills.slice(0,30).flatMap(b=>approvedBill(b)?[{key:[b.id,b.status,b.approvedAt.toISOString()].join("|"),number:b.number,supplier:b.supplierName,issuedOn:b.issuedOn,status:b.status}]:[])};
}
export async function loadReceiptBillRegister(t:string,user:string,selected:ReceiptIdentity|null,search:string){
  if(!await canMatchReceiptBill(t,user)||selected&&(!cartId.test(selected.cartId)||!validReceiptIdentity(selected))||search.length>100)notFound();
  const result=await prisma.$transaction(tx=>snapshot(tx,t,user,selected,search),{isolationLevel:"RepeatableRead"});
  if(!await canMatchReceiptBill(t,user))notFound();
  return result;
}
export async function saveReceiptBillReference(t:string,user:string,receipt:ReceiptIdentity,cartRevision:number,data:FormData){
  if(!await canMatchReceiptBill(t,user)||!cartId.test(receipt.cartId)||!validReceiptIdentity(receipt)||!Number.isSafeInteger(cartRevision))notFound();
  const href=selectionHref(receipt);
  const fail=(code:keyof typeof notices)=>operationFailure(data,notices,code,href+"&belegNotice="+code);
  const selections=data.getAll("bill"),refs=data.getAll("deliveryReference");
  if(selections.length!==1||refs.length!==1)return fail("invalid");
  let selection:ReturnType<typeof parseBillSelection>;
  try{selection=parseBillSelection(selections[0])}catch{return fail("invalid")}
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await authority(tx,t,user))notFound();
      const [cart]=await tx.$queryRaw<CartRow[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${receipt.cartId} ORDER BY revision DESC LIMIT 1`;
      if(!cart||cart.revision!==cartRevision||!validOrderCart(cart.body)||!["reviewed","completed"].includes(cart.body.cartState))return "stale" as const;
      const scope=await tx.teamSeason.findFirst({where:{id:cart.body.teamSeasonId,teamId:cart.body.teamId,team:{tenantId:t}},select:{id:true}});
      const physical=cart.body.lines.find(l=>l.id===receipt.articleId)?.receiptLinks?.find(r=>r.stockRevision===receipt.stockRevision);
      if(!scope||!physical)return "stale" as const;
      const stock=await tx.$queryRaw<StockRevision[]>`SELECT revision,body,action,changed FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id=${receipt.articleId} AND revision IN (${receipt.stockRevision-1},${receipt.stockRevision}) ORDER BY revision`;
      if(stock.length!==2||receiptDelta(stock[0],stock[1])<physical.quantity)return "stale" as const;
      // Lock the canonical invoice row against a simultaneous void/payment.
      const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "ClubSupplierBill" WHERE "tenantId"=${t} AND id=${selection.id} FOR SHARE`;
      if(locked.length!==1)return "stale" as const;
      const bill=await tx.clubSupplierBill.findUnique({where:{tenantId_id:{tenantId:t,id:selection.id}},select:billSelect});
      if(!bill||!approvedBill(bill)||bill.status!==selection.status||bill.approvedAt.toISOString()!==selection.approvedAt)return "stale" as const;
      let body:ReceiptBillReference;
      try{body=createReceiptBillReference(receipt,bill,selection,refs[0])}catch{return "invalid" as const;}
      // Distinct documentary subtype without owner/reviewer/cartState; never part
      // of the trainer cart or generic form payload. The invoice stays canonical.
      const count=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${receiptBillKey(receipt)},'request',1,${JSON.stringify(body)}::jsonb,${user},'Wareneingang: freigegebene Rechnung referenziert') ON CONFLICT DO NOTHING`;
      return count===1?"ok" as const:"stale" as const;
    },{isolationLevel:"Serializable"});
    if(result!=="ok")return fail(result);
  }catch(error){if(concurrentOperation(error))return fail("stale");throw error;}
  revalidatePath(path);redirect(href+"&belegNotice=linked");
}
