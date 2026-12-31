import {loans,type Inventory} from "./inventory";
import {assertTracking} from "./inventory-tracking";
export type OrderRule={visible:true;limit:number};
export function orderRule(body:Pick<Inventory,"orderRule"|"trackingMode">):OrderRule|null{
  const rule=body.orderRule;
  if(rule===undefined)return null;
  if(!rule||rule.visible!==true||!Number.isSafeInteger(rule.limit)||rule.limit<1||rule.limit>1000||body.trackingMode==="serialized")throw Error("Bestellregel prüfen");
  return rule;
}
export function withOrderRule(body:Inventory,enabled:boolean,limit:number|null){
  if(body.archived||body.sample||body.trackingMode==="serialized")throw Error("Artikel prüfen");
  assertTracking(body);loans(body);
  const next=structuredClone(body);
  if(enabled){
    if(limit===null)throw Error("Bestelllimit prüfen");
    next.orderRule={visible:true,limit};orderRule(next);
  }else{if(limit!==null)throw Error("Bestelllimit prüfen");delete next.orderRule;}
  next.detail="";delete next.movementNote;delete next.batchId;
  return next;
}
