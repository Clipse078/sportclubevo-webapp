import { completeSheet, type ResponseSheet } from "./templates";
import { book, type Inventory } from "./inventory";
import { decide, type RequestState, type RequestRecord } from "./workflows";

export type MaterialRequest = {
  article: string; title: string; team: string; teamName: string; quantity: number; due: string;
};
export type Application = RequestRecord & {
  title:string; category:string; note:string; reason:string; material?:MaterialRequest; sheet?:ResponseSheet; assignedReviewer?:string; archived?:boolean;
};
export function visibleTo(record:RequestRecord, actor:string) {
  return Boolean(actor) && (record.owner===actor || (record.reviewer===actor && record.state!=="draft"));
}
export function decideRequest(record:Application, actor:string, target:RequestState, reason:string,
  today:string, item?:Inventory) {
  if(record.archived)throw Error("Zuerst den Entwurf wiederherstellen");
  const state=decide(record,actor,target,reason);
  if(record.assignedReviewer && record.assignedReviewer!==record.reviewer)throw Error("Zuweisung prüfen");
  if(record.sheet && (target==="submitted" || target==="approved") && !completeSheet(record.sheet))
    throw Error("Formular ausfüllen und bestätigen");
  const m=record.material;
  const request={...record,state,reason};
  if(!m || (state!=="approved" && state!=="submitted"))return {request};
  if(!item || m.title!==articleLabel(item))throw Error("Artikel geändert");
  const issued=book(item,"issue",m.quantity,"team:"+m.team,m.due,today);
  // Submission checks availability but does not reserve or issue stock.
  return state==="approved"?{request,issued}:{request};
}
export const articleLabel=(item:Pick<Inventory,"title"|"variant"|"location">)=>[item.title,item.variant,item.location].filter(Boolean).join(" · ");

export function reviewChoice(data:FormData) {
  const decisions=data.getAll("decision");
  if(decisions.length!==1 || typeof decisions[0]!=="string" || !["approved","returned","rejected"].includes(decisions[0]))
    throw Error("Entscheidung fehlt");
  const reason=data.get("reason");
  if(data.getAll("reason").length!==1 || typeof reason!=="string" || !reason.trim() || reason.length>500 || reason.includes("\0"))throw Error("Begründung prüfen");
  return decisions[0];
}

export type StockOffer = {id:string;name:string;free:number};
export function issuePreview(m:MaterialRequest,today:string,offer?:StockOffer,team?:{id:string;name:string}){
  if(!offer||offer.id!==m.article||offer.name!==m.title)
    return {ready:false,message:"Artikel geändert oder archiviert. Bitte Ergänzung anfordern."};
  if(!team||team.id!==m.team||team.name!==m.teamName)
    return {ready:false,message:"Team geändert oder inaktiv. Bitte Ergänzung anfordern."};
  if(m.due<today)
    return {ready:false,message:"Rückgabefrist verstrichen. Bitte ein neues Datum anfordern."};
  if(!Number.isSafeInteger(offer.free)||offer.free<0||!Number.isSafeInteger(m.quantity)||m.quantity<1)
    return {ready:false,message:"Bestand und Menge prüfen."};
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
