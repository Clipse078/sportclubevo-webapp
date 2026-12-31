import {teamKitRow,kitTargets} from "./team-kit";
import {loans,type Inventory} from "./inventory";
import {orderRule} from "./order-rule";
import {assertTracking} from "./inventory-tracking";
import {validReceiptLink,type ReceiptLink} from "./cart-receipt-evidence";
import {available} from "./workflows";
export type CartArticle={id:string;revision:number;title:string;category:string;gap:number|null;free:number;maximum:number;source:"kit"|"catalogue"};
export type CartChoice={id:string;revision:number;quantity:number};
export type CartLine=CartArticle&{quantity:number;missing:number;issued?:number;reviewedShortage?:number;reviewedStockRevision?:number;receiptLinks?:ReceiptLink[]};
export type TeamOrderCart={type:"team-material-cart-v1";orderOwner:string;teamId:string;teamSeasonId:string;cartState:"submitted"|"reviewed"|"completed"|"withdrawn";lines:CartLine[]};
export const cartId=/^cart-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function cartCatalogue(rows:{id:string;revision:number;body:Inventory}[],team:string,season:string):CartArticle[]{
  return rows.flatMap<CartArticle>(({id,revision,body})=>{
    if(body.archived||body.sample)return [];
    const rule=orderRule(body);
    const targeted=body.trackingMode!=="consumable"&&kitTargets(body).some(t=>t.teamSeasonId===season);
    if(!targeted&&!rule)return [];
    const title=[body.title,body.variant,targeted?body.serialNumber:undefined].filter(Boolean).join(" · ");
    if(targeted){
      const kit=teamKitRow(body,team,season),maximum=Math.min(kit.shortage,rule?.limit??kit.shortage);
      return maximum?[{id,revision,title,category:body.category,gap:kit.shortage,free:kit.free,maximum,source:"kit" as const}]:[];
    }
    assertTracking(body);loans(body);
    return rule?[{id,revision,title,category:body.category,gap:null,free:available(body.stock),maximum:rule.limit,source:"catalogue" as const}]:[];
  }).sort((a,b)=>a.title.localeCompare(b.title,"de"));
}
const positive=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0&&n<=9999999;
export function cartLines(catalogue:CartArticle[],choices:CartChoice[]):CartLine[]{
  if(!Array.isArray(choices)||choices.length<1||choices.length>50)throw Error("Warenkorb prüfen");
  const byId=new Map(catalogue.map(a=>[a.id,a]));const seen=new Set<string>();
  return choices.map(c=>{
    if(!c||typeof c.id!=="string"||!/^[-\w]{1,110}$/.test(c.id)||!positive(c.revision)||!positive(c.quantity)||seen.has(c.id))throw Error("Warenkorb prüfen");
    const a=byId.get(c.id);
    if(!a||a.revision!==c.revision||c.quantity>a.maximum)throw Error("Artikel oder Bedarf geändert");
    seen.add(c.id);return {...a,quantity:c.quantity,missing:Math.max(0,c.quantity-a.free)};
  });
}
export function validOrderCart(value:unknown):value is TeamOrderCart{
  if(!value||typeof value!=="object")return false;
  const v=value as TeamOrderCart;
  return v.type==="team-material-cart-v1"&&[v.orderOwner,v.teamId,v.teamSeasonId].every(x=>typeof x==="string"&&/^[-\w]{1,110}$/.test(x))&&["submitted","reviewed","completed","withdrawn"].includes(v.cartState)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=50&&new Set(v.lines.map(l=>l?.id)).size===v.lines.length&&v.lines.every(l=>l&&typeof l.id==="string"&&typeof l.title==="string"&&positive(l.quantity)&&positive(l.revision)&&Number.isSafeInteger(l.missing)&&l.missing>=0&&l.missing<=l.quantity&&Number.isSafeInteger(l.issued??0)&&(l.issued??0)>=0&&(l.issued??0)<=l.quantity&&Number.isSafeInteger(l.reviewedShortage??0)&&(l.reviewedShortage??0)>=0&&(l.reviewedShortage??0)<=l.quantity-(l.issued??0)&&(l.reviewedStockRevision===undefined||positive(l.reviewedStockRevision))&&(l.receiptLinks===undefined||Array.isArray(l.receiptLinks)&&l.receiptLinks.length<=50&&l.receiptLinks.every(validReceiptLink)&&new Set(l.receiptLinks.map(r=>r.stockRevision)).size===l.receiptLinks.length&&l.receiptLinks.reduce((n,r)=>n+r.quantity,0)<=l.quantity))&&(!["submitted","withdrawn"].includes(v.cartState)||v.lines.every(l=>!l.issued&&!l.reviewedShortage&&!l.receiptLinks?.length))&&(v.cartState!=="completed"||v.lines.every(l=>l.issued===l.quantity))&&(v.cartState!=="reviewed"||v.lines.some(l=>(l.issued??0)<l.quantity));
}
