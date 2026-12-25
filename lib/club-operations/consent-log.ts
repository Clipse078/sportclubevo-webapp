// This describes past decisions only. It must never be used as publication authority.
export type Evidence = {
  subjectPersonId:string;actorPersonId:string;tenantId:string;verifiedAt:Date;
  templateVersionId:string;wordingHash:string;validUntil:Date|null;
  actor:{isActive:boolean;tenantId:string};
};
export type ConsentEvent = {
  category:string;sequence:number;decision:string;createdAt:Date;
  templateVersionId:string;wordingHash:string;authority:Evidence;
};
export function historicalSource(event:ConsentEvent, tenant:string, subject:string, linked:Set<string>, now:Date){
  const a=event.authority;
  if(a.tenantId!==tenant || a.actor.tenantId!==tenant || a.subjectPersonId!==subject || !a.actorPersonId ||
    a.templateVersionId!==event.templateVersionId || a.wordingHash!==event.wordingHash ||
    !Number.isFinite(a.verifiedAt.getTime()) || !Number.isFinite(event.createdAt.getTime()) ||
    (a.validUntil && !Number.isFinite(a.validUntil.getTime())) || a.verifiedAt>event.createdAt || event.createdAt>now || !a.actor.isActive ||
    (a.validUntil && a.validUntil<=now))return "Nachweis prüfen";
  if(a.actorPersonId===subject)return "Selbstauskunft";
  return linked.has(a.actorPersonId)?"Vertretung mit Nachweis":"Vertretung prüfen";
}
export function decisionLabel(decision:string){
  switch(decision){
    case "GRANTED":return "Erteilt";
    case "DENIED":return "Abgelehnt";
    case "WITHDRAWN":return "Widerrufen";
    default:return "Unbekannt";
  }
}
