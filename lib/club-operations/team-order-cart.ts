import {teamKitRow,kitTargets} from "./team-kit";
import type {Inventory} from "./inventory";
export type CartArticle={id:string;revision:number;title:string;category:string;gap:number;free:number;maximum:number};
export type CartChoice={id:string;revision:number;quantity:number};
export type CartLine=CartArticle&{quantity:number;missing:number};
export type TeamOrderCart={type:"team-material-cart-v1";orderOwner:string;teamId:string;teamSeasonId:string;cartState:"submitted"|"withdrawn";lines:CartLine[]};
export const cartId=/^cart-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function cartCatalogue(rows:{id:string;revision:number;body:Inventory}[],team:string,season:string):CartArticle[]{
  return rows.flatMap(({id,revision,body})=>{
    // Only explicitly configured kit articles for this exact season are offered.
    if(body.archived||body.sample||body.trackingMode==="consumable"||!kitTargets(body).some(t=>t.teamSeasonId===season))return [];
    const kit=teamKitRow(body,team,season);
    return kit.shortage?[{id,revision,title:[body.title,body.variant,body.serialNumber].filter(Boolean).join(" · "),category:body.category,gap:kit.shortage,free:kit.free,maximum:kit.shortage}]:[];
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
  return v.type==="team-material-cart-v1"&&[v.orderOwner,v.teamId,v.teamSeasonId].every(x=>typeof x==="string"&&/^[-\w]{1,110}$/.test(x))&&["submitted","withdrawn"].includes(v.cartState)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=50&&v.lines.every(l=>l&&typeof l.id==="string"&&typeof l.title==="string"&&positive(l.quantity)&&positive(l.revision)&&Number.isSafeInteger(l.missing)&&l.missing>=0&&l.missing<=l.quantity);
}
