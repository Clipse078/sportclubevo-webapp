import { available, type Stock } from "./workflows";
import { loans, type InventoryLot } from "./inventory";
import { assertTracking, type TrackingMode } from "./inventory-tracking";
import { articleLabel, reservationQuantity, type MaterialRequest } from "./requests";

export const MATERIAL_QUEUE_LIMIT=500;
export type QueueInput={id:string;changed:Date;title:string;mine:boolean;workflowValid:boolean;material:MaterialRequest};
export type QueueStock={id:string;body:{title:string;location:string;variant?:string|null;serialNumber?:string|null;trackingMode?:TrackingMode|null;archived?:boolean;sample?:boolean;stock:Stock;lots?:InventoryLot[]|null}};
export type QueueTeam={id:string;name:string;isActive:boolean};
export type QueueSeason={id:string;teamId:string;status:string;season:{id:string;name:string}};
export type QueueRow={id:string;title:string;date:string;mine:boolean;teamId:string;teamName:string;seasonId:string;seasonName:string;
  article:string;quantity:number;held:number|null;free:number|null;missing:number|null;status:"ready"|"shortage"|"review"};
export type MaterialQueue={ok:true;rows:QueueRow[]}|{ok:false;reason:"limit"|"integrity"};

export function buildMaterialQueue(input:QueueInput[],stock:QueueStock[],teams:QueueTeam[],seasons:QueueSeason[],today:string):MaterialQueue {
  if(input.length>MATERIAL_QUEUE_LIMIT)return {ok:false,reason:"limit"};
  const stockById=new Map(stock.map(s=>[s.id,s.body]));
  const teamById=new Map(teams.map(t=>[t.id,t]));
  const seasonById=new Map(seasons.map(s=>[s.id,s]));
  try{
    const rows=input.map((r):QueueRow=>{
      const m=r.material;
      if(!m||!Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>9999999||
        ![r.id,m.article,m.team].every(v=>typeof v==="string"&&/^[\w-]{1,110}$/.test(v)))throw Error("Ungültige Anfrage");
      const team=teamById.get(m.team),candidate=seasonById.get(m.teamSeasonId??"");
      const season=team&&candidate?.teamId===team.id?candidate:undefined;
      const item=stockById.get(m.article);
      const row:QueueRow={id:r.id,title:r.title,date:r.changed.toISOString(),mine:r.mine,
        teamId:team?.id??"",teamName:team?.name??"Team nicht verfügbar",
        seasonId:season?.season.id??"",seasonName:season?.season.name??"Saison prüfen",
        article:item?articleLabel({...item,variant:item.variant??undefined,serialNumber:item.serialNumber??undefined}):"Artikel nicht verfügbar",
        quantity:m.quantity,held:null,free:null,missing:null,status:"review"};
      const due=new Date(m.due+"T00:00:00Z");
      if(!r.workflowValid||!item||item.archived||item.sample||!team?.isActive||team.name!==m.teamName||!season||season.status!=="ACTIVE"||
         row.article!==m.title||m.due<today||!/^\d{4}-\d{2}-\d{2}$/.test(m.due)||!Number.isFinite(+due)||due.toISOString().slice(0,10)!==m.due||
         (m.reservationId&&m.reservationId!==r.id))return row;
      const expected=reservationQuantity(m);
      const held=Object.hasOwn(item.stock.reservations??{},r.id)?item.stock.reservations![r.id]:0;
      if(held!==expected)return row;
      // Validate the canonical custody ledger before presenting a quantity as ready.
      // Holder identifiers stay in the server-only snapshot and never reach QueueRow.
      try{const tracking=assertTracking({stock:item.stock,trackingMode:item.trackingMode??undefined,serialNumber:item.serialNumber??undefined});if(tracking==="consumable"||(tracking==="serialized"&&m.quantity!==1))return row;loans({stock:item.stock,lots:item.lots??undefined});}catch{return row;}
      const free=available(item.stock);
      const missing=Math.max(0,m.quantity-held-free);
      return {...row,held,free,missing,status:missing?"shortage":"ready"};
    });
    return {ok:true,rows};
  }catch{return {ok:false,reason:"integrity"}}
}
