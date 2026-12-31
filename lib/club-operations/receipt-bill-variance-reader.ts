import "server-only";
import type {Prisma} from "@prisma/client";
import {notFound} from "next/navigation";
import {prisma} from "@/lib/db/prisma";
import {readFreshRecordSources} from "@/lib/permissions/services/effective-permission-resolver";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {canViewFinanceCommitments} from "@/lib/finance/commitment/finance-commitment-authorization";
import {inventoryContext} from "./access";
import {currentOperationAuthority} from "./mutation-authority";
import {cartId,validOrderCart,type TeamOrderCart} from "./team-order-cart";
import {receiptBillKey,validReceiptIdentity,validReceiptBillReference,approvedBill,type ReceiptIdentity,type ReceiptBillReference} from "./receipt-bill-reference";
import {compareReceiptBillNominalAmounts,eligibleComparisonCommitment} from "./receipt-bill-variance";
const idPattern=/^[\w-]{1,110}$/;
async function authority(db:Prisma.TransactionClient,t:string,user:string){
  if(!await currentOperationAuthority(db,t,user,{material:true,teams:true,people:true}))return false;
  const tenant=await db.tenant.findFirst({where:{id:t,status:"ACTIVE"},select:{key:true}});
  const rights=tenant?await readFreshRecordSources(db,{tenantId:t,tenantKey:tenant.key,userId:user}):null;
  if(!rights||![P.FINANCE_VIEW,P.FINANCE_ADMIN].every(k=>!rights.denied.has(k)&&(rights.tenant.includes(k)||rights.platform.includes(k))))return false;
  return canViewFinanceCommitments({tenantId:t,userId:user,permissionKeys:new Set([...rights.tenant,...rights.platform]),deniedPermissionKeys:rights.denied});
}
export async function canReviewReceiptBillVariance(t:string,user:string){
  const ctx=await inventoryContext();
  return ctx.t===t&&ctx.user===user&&ctx.teams&&ctx.people&&await authority(prisma,t,user);
}
const commitmentSelect={id:true,title:true,partyName:true,externalReference:true,amountMinor:true,currency:true,lifecycleStatus:true,approvalStatus:true,commitmentDate:true,financeYear:{select:{name:true}}} satisfies Prisma.FinanceCommitmentSelect;
async function snapshot(tx:Prisma.TransactionClient,t:string,user:string,receipt:ReceiptIdentity,search:string,commitmentId:string|null){
  if(!await authority(tx,t,user))notFound();
  const key=receiptBillKey(receipt);
  const refs=await tx.$queryRaw<{body:ReceiptBillReference;revision:number}[]>`SELECT body,revision FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${key} AND body->>'type'='team-material-receipt-bill-v1'`;
  if(refs.length!==1||refs[0].revision!==1||!validReceiptBillReference(refs[0].body)||receiptBillKey(refs[0].body)!==key)return null;
  const ref=refs[0].body;
  const [cart]=await tx.$queryRaw<{body:TeamOrderCart}[]>`SELECT body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${receipt.cartId} ORDER BY revision DESC LIMIT 1`;
  if(!cart||!validOrderCart(cart.body)||!["reviewed","completed"].includes(cart.body.cartState))return null;
  const line=cart.body.lines.find(l=>l.id===receipt.articleId&&l.receiptLinks?.some(r=>r.stockRevision===receipt.stockRevision));
  if(!line)return null;
  const scope=await tx.teamSeason.findFirst({where:{id:cart.body.teamSeasonId,teamId:cart.body.teamId,team:{tenantId:t}},select:{team:{select:{name:true}},season:{select:{name:true}}}});
  if(!scope)return null;
  const bill=await tx.clubSupplierBill.findUnique({where:{tenantId_id:{tenantId:t,id:ref.billId}},select:{id:true,status:true,approvedBy:true,createdBy:true,approvedAt:true,number:true,supplierName:true,issuedOn:true,amountMinor:true,currency:true}});
  if(!bill||!approvedBill(bill)||bill.approvedAt.toISOString()!==ref.approvedAt)return null;
  const where={tenantId:t,financeYear:{tenantId:t},lifecycleStatus:{in:["ACTIVE","FULFILLED"]},approvalStatus:{in:["APPROVED","NOT_REQUIRED"]}} satisfies Prisma.FinanceCommitmentWhereInput;
  const [rows,chosen]=await Promise.all([
    tx.financeCommitment.findMany({where:{...where,...(search?{OR:[{title:{contains:search,mode:"insensitive"}},{partyName:{contains:search,mode:"insensitive"}},{externalReference:{contains:search,mode:"insensitive"}}]}:{})},select:commitmentSelect,orderBy:[{commitmentDate:"desc"},{id:"asc"}],take:31}),
    commitmentId?tx.financeCommitment.findFirst({where:{...where,id:commitmentId},select:commitmentSelect}):null
  ]);
  const billsafe={number:bill.number,supplier:bill.supplierName,issuedOn:bill.issuedOn,amountMinor:bill.amountMinor,currency:bill.currency,status:bill.status};
  const current=chosen&&eligibleComparisonCommitment(chosen)?chosen:null;
  return {title:line.title,team:scope.team.name,season:scope.season.name,bill:billsafe,commitments:rows.slice(0,30),truncated:rows.length>30,chosen:current,comparison:current?compareReceiptBillNominalAmounts(bill,current):null};
}
export async function readReceiptBillVariance(t:string,user:string,receipt:ReceiptIdentity,search:string,commitmentId:string|null){
  if(!await canReviewReceiptBillVariance(t,user)||!cartId.test(receipt.cartId)||!validReceiptIdentity(receipt)||search.length>100||commitmentId!==null&&!idPattern.test(commitmentId))notFound();
  const result=await prisma.$transaction(tx=>snapshot(tx,t,user,receipt,search,commitmentId),{isolationLevel:"RepeatableRead"});
  if(!await canReviewReceiptBillVariance(t,user))notFound();
  return result;
}
