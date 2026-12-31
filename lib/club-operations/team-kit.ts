import { loans, type Inventory } from "./inventory";
import { available } from "./workflows";
import {assertTracking} from "./inventory-tracking";
export type KitTarget=NonNullable<Inventory["kitTargets"]>[number];
const id=/^[\w-]{1,110}$/;
export function kitTargets(body:Inventory):KitTarget[]{
  const targets=body.kitTargets??[];
  if(!Array.isArray(targets)||targets.length>100)throw Error("Kit-Ziele prüfen");
  const seen=new Set<string>();
  for(const t of targets){
    if(!t||typeof t.teamSeasonId!=="string"||!id.test(t.teamSeasonId)||seen.has(t.teamSeasonId)||
      !Number.isSafeInteger(t.minimum)||!Number.isSafeInteger(t.target)||t.minimum<0||t.target<1||t.target>9999999||t.minimum>t.target)throw Error("Kit-Ziele prüfen");
    seen.add(t.teamSeasonId);
  }
  return targets;
}
export function withKitTarget(body:Inventory,season:string,target:{minimum:number;target:number}|null):Inventory{
  if(body.archived||body.sample||!id.test(season)||assertTracking(body)==="consumable")throw Error("Artikel prüfen");
  if(body.trackingMode==="serialized"&&target&&target.target>1)throw Error("Serienartikel prüfen");
  const next=structuredClone(body);next.kitTargets=kitTargets(next).filter(x=>x.teamSeasonId!==season);
  if(target) next.kitTargets.push({teamSeasonId:season,...target});
  kitTargets(next); loans(next);available(next.stock);
  next.detail="";delete next.batchId;delete next.movementNote;
  return next;
}
export function teamKitRow(body:Inventory,team:string,season:string){
  if(assertTracking(body)==="consumable")throw Error("Verbrauchsmaterial nicht ausleihbar");
  const target=kitTargets(body).find(x=>x.teamSeasonId===season);
  const assigned=loans(body).filter(l=>l.holder==="team:"+team&&l.custody?.teamSeasonId===season).reduce((n,l)=>n+l.quantity,0);
  return {minimum:target?.minimum??0,target:target?.target??0,configured:Boolean(target),assigned,free:available(body.stock),shortage:Math.max(0,(target?.target??0)-assigned)};
}
export type TeamKitRow=ReturnType<typeof teamKitRow>&{id:string;revision:number;title:string};
