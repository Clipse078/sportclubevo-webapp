import {loans,type Inventory} from "./inventory";
import {available} from "./workflows";
import {assertTracking} from "./inventory-tracking";
import type {TeamOrderCart,CartLine} from "./team-order-cart";
export type ReceiptLink={stockRevision:number;reviewStockRevision:number;quantity:number};
export type StockRevision={revision:number;body:Inventory;action:string;changed:Date};
export function validReceiptLink(value:unknown):value is ReceiptLink{
  if(!value||typeof value!=="object")return false;
  const l=value as ReceiptLink;
  return [l.stockRevision,l.reviewStockRevision,l.quantity].every(x=>Number.isSafeInteger(x)&&x>0)&&l.stockRevision>l.reviewStockRevision;
}
/** Recognise only an actual canonical quantity stock receipt, not an edit,
 * inventory count, repair, return, purchase estimate or supplier draft. */
export function receiptDelta(before:StockRevision,after:StockRevision){
  try{
    if(after.revision!==before.revision+1||before.body.archived||after.body.archived||before.body.sample||after.body.sample||assertTracking(before.body)!=="quantity"||assertTracking(after.body)!=="quantity")return 0;
    available(before.body.stock);available(after.body.stock);
    const qty=after.body.stock.total-before.body.stock.total;
    if(!Number.isSafeInteger(qty)||qty<=0||after.action!=="Zugang · "+qty||before.body.stock.repair!==after.body.stock.repair)return 0;
    if(before.body.title!==after.body.title||before.body.variant!==after.body.variant||before.body.category!==after.body.category)return 0;
    const normalize=(item:Inventory)=>loans(item).map(l=>JSON.stringify(l)).sort().join("\n");
    if(normalize(before.body)!==normalize(after.body))return 0;
    return qty;
  }catch{return 0;}
}
export function receiptAllocated(carts:TeamOrderCart[],article:string,stockRevision:number){
  let sum=0;
  for(const cart of carts)for(const line of cart.lines)if(line.id===article)for(const link of line.receiptLinks??[]){
    if(!validReceiptLink(link))throw Error("Wareneingang prüfen");
    if(link.stockRevision===stockRevision)sum+=link.quantity;
    if(!Number.isSafeInteger(sum))throw Error("Wareneingang prüfen");
  }
  return sum;
}
export function receiptCapacity(line:CartLine,stockRevision:number,received:number,allocated:number){
  const review=line.reviewedStockRevision??0;
  const links=line.receiptLinks??[];
  if(!review||stockRevision<=review||!line.reviewedShortage||links.length>=50||links.some(l=>l.stockRevision===stockRevision))return 0;
  const planUsed=links.filter(l=>l.reviewStockRevision===review).reduce((n,l)=>n+l.quantity,0);
  const total=links.reduce((n,l)=>n+l.quantity,0);
  return Math.max(0,Math.min(received-allocated,line.reviewedShortage-planUsed,line.quantity-total));
}
export function attachReceiptEvidence(cart:TeamOrderCart,article:string,stockRevision:number,quantity:number,received:number,allocated:number):TeamOrderCart{
  const line=cart.lines.find(l=>l.id===article);
  if(cart.cartState!=="reviewed"||!line||!line.reviewedStockRevision||!Number.isSafeInteger(quantity)||quantity<1||quantity>receiptCapacity(line,stockRevision,received,allocated))throw Error("Wareneingang prüfen");
  return {...cart,lines:cart.lines.map(l=>l===line?{...l,receiptLinks:[...(l.receiptLinks??[]),{stockRevision,reviewStockRevision:line.reviewedStockRevision!,quantity}]}:l)};
}
