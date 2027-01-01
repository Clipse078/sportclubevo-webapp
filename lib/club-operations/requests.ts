import { completeSheet, type ResponseSheet } from "./templates";
import { book, loans, validCustody, type Inventory } from "./inventory";
import { assertTracking, type TrackingMode } from "./inventory-tracking";
import { available, decide, reserveStock, releaseStock, type RequestState, type RequestRecord } from "./workflows";

export type MaterialRequest = {
  article: string; title: string; team: string; teamName: string; quantity: number; due: string; teamSeasonId?:string; personId?:string; allocationId?:string; reservationId?:string; shortage?:{reservedAtSubmission:number;missingAtSubmission:number};
};
export type Application = RequestRecord & {
  title:string; category:string; note:string; reason:string; material?:MaterialRequest; sheet?:ResponseSheet; assignedReviewer?:string; archived?:boolean;
};
export function visibleTo(record:RequestRecord, actor:string) {
  return Boolean(actor) && (record.owner===actor || (record.reviewer===actor && record.state!=="draft"));
}
type RequestDecision = {request:Application;issued?:Inventory;reservationChange?:{item:Inventory;action:"reserved"|"released";quantity:number}};
export function decideRequest(record:Application, actor:string, target:RequestState, reason:string,
  today:string, item?:Inventory, allocationId="", requestId="", reviewedShortage?:number):RequestDecision {
  if(record.archived)throw Error("Zuerst den Entwurf wiederherstellen");
  const state=decide(record,actor,target,reason);
  if(record.assignedReviewer && record.assignedReviewer!==record.reviewer)throw Error("Zuweisung prüfen");
  if(record.sheet && (target==="submitted" || target==="approved") && !completeSheet(record.sheet))
    throw Error("Formular ausfüllen und bestätigen");
  const m=record.material;
  const request={...record,state,reason};
  if(!m)return {request};
  if(m.reservationId && m.reservationId!==requestId)throw Error("Reservierung prüfen");
  const heldQuantity=reservationQuantity(m);
  const clearReservation=()=> {
    const material={...m};
    delete material.reservationId;
    delete material.shortage;
    return material;
  };
  const snapshot=(stock:Inventory["stock"]):Inventory=>{
    if(!item)throw Error("Artikel geändert");
    const next={...item,stock,detail:"",movementNote:""};
    delete next.batchId;
    assertTracking(next);
    return next;
  };
  if(["returned","rejected","withdrawn"].includes(state)){
    if(!m.reservationId)return {request:{...request,material:clearReservation()}};
    if(!item||item.sample)throw Error("Reservierung prüfen");
    return {request:{...request,material:clearReservation()},
      reservationChange:{item:snapshot(releaseStock(item.stock,requestId,heldQuantity)),action:"released",quantity:heldQuantity}};
  }
  if(state!=="approved"&&state!=="submitted")return {request};
  if(!item || item.sample || m.title!==articleLabel(item))throw Error("Artikel geändert");
  const tracking=assertTracking(item);
  if(tracking==="consumable"||(tracking==="serialized"&&m.quantity!==1))throw Error("Bestandsart und Menge prüfen");
  const custody={id:allocationId,teamSeasonId:m.teamSeasonId,personId:m.personId};
  if(!validCustody(custody))throw Error("Saison und verantwortliche Person erforderlich");
  if(state==="submitted"){
    if(!requestId||m.reservationId||m.shortage||item.archived||
      !Number.isSafeInteger(m.quantity)||m.quantity<1||m.quantity>9999999||
      !/^[\w-]{1,110}$/.test(m.team)||!/^[\w-]{1,110}$/.test(requestId)||Object.hasOwn(Object.prototype,requestId)||
      Object.hasOwn(item.stock.reservations??{},requestId))throw Error("Reservierung prüfen");
    const free=available(item.stock);
    const missing=Math.max(0,m.quantity-free);
    if(missing ? reviewedShortage!==missing : reviewedShortage!==undefined)throw Error("Fehlmenge erneut prüfen");
    // Validate the real item and intended custody even when there is no stock to hold.
    const date=new Date(m.due+"T00:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(m.due)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==m.due||m.due<today)
      throw Error("Rückgabefrist prüfen");
    loans(item);
    const quantity=m.quantity-missing;
    const material={...m,...(missing?{shortage:{reservedAtSubmission:quantity,missingAtSubmission:missing}}:{}),
      ...(quantity?{reservationId:requestId}:{})};
    if(!quantity)return {request:{...request,material}};
    // No issue or supplier order is created; only the available amount is held.
    return {request:{...request,material},reservationChange:{item:snapshot(reserveStock(item.stock,requestId,quantity)),action:"reserved",quantity}};
  }
  // Legacy submitted requests may have no hold. Do not consume another request's reservation.
  if(!m.reservationId&&requestId&&Object.hasOwn(item.stock.reservations??{},requestId))throw Error("Reservierung prüfen");
  const bookingItem=m.reservationId?snapshot(releaseStock(item.stock,requestId,heldQuantity)):item;
  const issued=book(bookingItem,"issue",m.quantity,"team:"+m.team,m.due,today,"","","","",custody);
  return {request:{...request,material:{...clearReservation(),allocationId}},issued};
}
// The immutable submission split must agree with the requested total and hold.
export function reservationQuantity(m:MaterialRequest):number {
  if(!m.shortage)return m.reservationId?m.quantity:0;
  const {reservedAtSubmission:held,missingAtSubmission:missing}=m.shortage;
  if(!Number.isSafeInteger(held)||held<0||!Number.isSafeInteger(missing)||missing<1||
    held+missing!==m.quantity||Boolean(held)!==Boolean(m.reservationId))throw Error("Fehlmenge prüfen");
  return held;
}
export const articleLabel=(item:Pick<Inventory,"title"|"variant"|"location"|"serialNumber">)=>[item.title,item.variant,item.serialNumber,item.location].filter(Boolean).join(" · ");

export function reviewChoice(data:FormData) {
  const decisions=data.getAll("decision");
  if(decisions.length!==1 || typeof decisions[0]!=="string" || !["approved","returned","rejected"].includes(decisions[0]))
    throw Error("Entscheidung fehlt");
  const reason=data.get("reason");
  if(data.getAll("reason").length!==1 || typeof reason!=="string" || !reason.trim() || reason.length>500 || reason.includes("\0"))throw Error("Begründung prüfen");
  return decisions[0];
}

export type StockOffer = {id:string;name:string;free:number;trackingMode?:TrackingMode;reservedForRequest?:number};
export function issuePreview(m:MaterialRequest,today:string,offer?:StockOffer,team?:{id:string;name:string}){
  if(!offer||offer.id!==m.article||offer.name!==m.title)
    return {ready:false,message:"Artikel geändert oder archiviert. Bitte Ergänzung anfordern."};
  if(!team||team.id!==m.team||team.name!==m.teamName)
    return {ready:false,message:"Team geändert oder inaktiv. Bitte Ergänzung anfordern."};
  if(offer.trackingMode==="consumable"||(offer.trackingMode==="serialized"&&m.quantity!==1))return {ready:false,message:"Bestandsart und Menge prüfen."};
  if(m.due<today)
    return {ready:false,message:"Rückgabefrist verstrichen. Bitte ein neues Datum anfordern."};
  if(!Number.isSafeInteger(offer.free)||offer.free<0||!Number.isSafeInteger(m.quantity)||m.quantity<1)
    return {ready:false,message:"Bestand und Menge prüfen."};
  if(m.shortage){
    let held:number;
    try{held=reservationQuantity(m)}catch{return {ready:false,message:"Fehlmenge und Reservierung prüfen."}}
    if((offer.reservedForRequest??0)!==held)return {ready:false,message:"Reservierung stimmt nicht mit dem Antrag überein."};
    const free=offer.free+held-m.quantity;
    return free<0?{ready:false,message:held+" reserviert · Es fehlen "+(-free)+" Stück. Beschaffung prüfen."}:
      {ready:true,message:held+" reserviert · Fehlmenge jetzt verfügbar · nach Ausgabe "+free+" frei."};
  }
  if(m.reservationId){
    if(offer.reservedForRequest!==m.quantity)return {ready:false,message:"Reservierung stimmt nicht mit dem Antrag überein."};
    return {ready:true,message:m.quantity+" für diesen Antrag reserviert · nach Ausgabe "+offer.free+" frei."};
  }
  if(offer.free<m.quantity)
    return {ready:false,message:"Nur "+offer.free+" verfügbar. Es fehlen "+(m.quantity-offer.free)+" Stück."};
  return {ready:true,message:offer.free+" verfügbar · nach Ausgabe "+(offer.free-m.quantity)+" frei."};
}

// Archiving is a reversible owner-only change, never a submission or a
// withdrawal of an already submitted response. Preserve the assigned version.
export function changeDraftArchive(record:Application,actor:string,archive:boolean):Application {
  if(!actor||actor!==record.owner||record.state!=="draft"||!!record.archived===archive)
    throw Error("Entwurf prüfen");
  const next={...record};
  if(archive)next.archived=true;
  else delete next.archived;
  return next;
}

// Only labels go to the view. Never compare to an owner's working draft or to
// a submission addressed to another reviewer.
export function changedFields(previous:Application|undefined,current:Application,actor:string):string[]|null {
  if(!previous || !actor || current.state!=="submitted" || previous.state!=="submitted" ||
    current.owner!==previous.owner || current.owner===actor || current.reviewer!==actor ||
    previous.reviewer!==actor)return null;
  const changes:string[]=[];
  if(previous.title!==current.title)changes.push("Betreff");
  if(previous.category!==current.category)changes.push("Kategorie");
  if(previous.note!==current.note)changes.push(current.sheet?"Ergänzung":"Antragstext");
  const a=previous.material,b=current.material;
  if(!a&&b)changes.push("Material hinzugefügt");
  if(a&&!b)changes.push("Material entfernt");
  if(a&&b){
    if(a.article!==b.article||a.title!==b.title)changes.push("Artikel");
    if(a.team!==b.team||a.teamName!==b.teamName)changes.push("Team");
    if(a.teamSeasonId!==b.teamSeasonId)changes.push("Saison");
    if(a.personId!==b.personId)changes.push("Verantwortung");
    if(a.quantity!==b.quantity)changes.push("Menge");
    if(a.due!==b.due)changes.push("Rückgabefrist");
  }
  const before=previous.sheet,after=current.sheet;
  if(before?.template.id!==after?.template.id||before?.template.version!==after?.template.version)return null;
  if(before&&after)after.template.definition.fields.forEach((field,index)=>{
    if(before.answers[index]!==after.answers[index])changes.push("Feld · "+field.label);
  });
  return changes;
}

// A return is posted against a holder and a date, not an individual request.
// Never infer that the units from this approval were returned or lost.
export function inventoryHandoff(m:MaterialRequest,
  item:{id:string;title:string;variant?:string;serialNumber?:string;location:string;held:number|null}|undefined,
  team:{id:string;name:string}|undefined) {
  if(!item || !team || !m.article || item.id!==m.article || articleLabel(item)!==m.title ||
    !m.team || team.id!==m.team || team.name!==m.teamName || item.held===null ||
    !Number.isSafeInteger(item.held) || item.held<0)return null;
  return {held:item.held,href:"/vereinsleitung/material?item="+encodeURIComponent(item.id)+"#inventory"};
}

