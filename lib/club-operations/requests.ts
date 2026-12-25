import { completeSheet, type ResponseSheet } from "./templates";
import { book, type Inventory } from "./inventory";
import { decide, type RequestState, type RequestRecord } from "./workflows";

export type MaterialRequest = {
  article: string; title: string; team: string; teamName: string; quantity: number; due: string;
};
export type Application = RequestRecord & {
  title:string; category:string; note:string; reason:string; material?:MaterialRequest; sheet?:ResponseSheet; assignedReviewer?:string;
};
export function visibleTo(record:RequestRecord, actor:string) {
  return Boolean(actor) && (record.owner===actor || (record.reviewer===actor && record.state!=="draft"));
}
export function decideRequest(record:Application, actor:string, target:RequestState, reason:string,
  today:string, item?:Inventory) {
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
export const articleLabel=(item:Inventory)=>[item.title,item.variant,item.location].filter(Boolean).join(" · ");

export function reviewChoice(data:FormData) {
  const decisions=data.getAll("decision");
  if(decisions.length!==1 || typeof decisions[0]!=="string" || !["approved","returned","rejected"].includes(decisions[0]))
    throw Error("Entscheidung fehlt");
  const reason=data.get("reason");
  if(data.getAll("reason").length!==1 || typeof reason!=="string" || !reason.trim() || reason.length>500 || reason.includes("\0"))throw Error("Begründung prüfen");
  return decisions[0];
}
