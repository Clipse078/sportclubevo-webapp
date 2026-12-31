import {createHash} from "node:crypto";
export type ReceiptIdentity={cartId:string;articleId:string;stockRevision:number};
export type ReceiptBillReference=ReceiptIdentity&{type:"team-material-receipt-bill-v1";billId:string;approvedAt:string;statusAtMatch:"APPROVED"|"PAID";deliveryReference:string};
export type BillApproval={id:string;status:string;approvedBy:string|null;createdBy:string;approvedAt:Date|null};
const identity=/^[\w-]{1,110}$/;
export function validReceiptIdentity(r:ReceiptIdentity){
  return typeof r.cartId==="string"&&typeof r.articleId==="string"&&identity.test(r.cartId)&&identity.test(r.articleId)&&Number.isSafeInteger(r.stockRevision)&&r.stockRevision>1;
}
export function receiptBillKey(r:ReceiptIdentity){
  if(!validReceiptIdentity(r))throw Error("Wareneingang prüfen");
  return "receipt-bill-"+createHash("sha256").update(JSON.stringify([r.cartId,r.articleId,r.stockRevision])).digest("hex");
}
export function approvedBill(bill:BillApproval):bill is BillApproval&{approvedAt:Date;status:"APPROVED"|"PAID"} {
  return identity.test(bill.id)&&["APPROVED","PAID"].includes(bill.status)&&Boolean(bill.approvedBy&&bill.approvedBy!==bill.createdBy&&bill.approvedAt&&Number.isFinite(bill.approvedAt.getTime()));
}
export function parseBillSelection(raw:unknown){
  if(typeof raw!=="string"||raw.length>180)throw Error("Rechnung prüfen");
  const [id,status,approvedAt,...extra]=raw.split("|");
  if(extra.length||!identity.test(id)||!["APPROVED","PAID"].includes(status)||!approvedAt||!Number.isFinite(Date.parse(approvedAt))||new Date(approvedAt).toISOString()!==approvedAt)throw Error("Rechnung prüfen");
  return {id,status,approvedAt};
}
export function createReceiptBillReference(receipt:ReceiptIdentity,bill:BillApproval,selected:ReturnType<typeof parseBillSelection>,reference:unknown):ReceiptBillReference{
  if(!validReceiptIdentity(receipt)||!approvedBill(bill)||selected.id!==bill.id||selected.status!==bill.status||selected.approvedAt!==bill.approvedAt.toISOString())throw Error("Rechnung oder Wareneingang geändert");
  if(typeof reference!=="string"||reference.trim().length<3||reference.trim().length>100||/[\u0000-\u001f\u007f]/.test(reference))throw Error("Lieferscheinreferenz prüfen");
  return {cartId:receipt.cartId,articleId:receipt.articleId,stockRevision:receipt.stockRevision,type:"team-material-receipt-bill-v1",billId:bill.id,approvedAt:selected.approvedAt,statusAtMatch:bill.status,deliveryReference:reference.trim()};
}
export function validReceiptBillReference(v:unknown):v is ReceiptBillReference {
  if(!v||typeof v!=="object")return false;
  const r=v as ReceiptBillReference;
  return Object.keys(r).length===8&&[r.cartId,r.articleId,r.billId,r.approvedAt,r.deliveryReference].every(x=>typeof x==="string")&&r.type==="team-material-receipt-bill-v1"&&validReceiptIdentity(r)&&identity.test(r.billId)&&["APPROVED","PAID"].includes(r.statusAtMatch)&&Number.isFinite(Date.parse(r.approvedAt))&&r.deliveryReference.length>=3&&r.deliveryReference.length<=100&&!/[\u0000-\u001f\u007f]/.test(r.deliveryReference);
}
