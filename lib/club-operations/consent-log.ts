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
export function historicalSource(event:ConsentEvent, tenant:string, subject:string, linked:ReadonlyMap<string,Date>, now:Date){
  const a=event.authority;
  if(a.tenantId!==tenant || a.actor.tenantId!==tenant || a.subjectPersonId!==subject || !a.actorPersonId ||
    a.templateVersionId!==event.templateVersionId || a.wordingHash!==event.wordingHash ||
    !Number.isFinite(a.verifiedAt.getTime()) || !Number.isFinite(event.createdAt.getTime()) ||
    (a.validUntil && !Number.isFinite(a.validUntil.getTime())) || a.verifiedAt>event.createdAt || event.createdAt>now || !a.actor.isActive ||
    (a.validUntil && a.validUntil<=now))return "Nachweis prüfen";
  if(a.actorPersonId===subject)return "Selbstauskunft";
  // A relationship added after the evidence cannot corroborate an earlier
  // declaration. This is historical attribution only, never permission.
  const since=linked.get(a.actorPersonId);
  return since&&Number.isFinite(since.getTime())&&since<=a.verifiedAt?"Vertretung mit Nachweis":"Vertretung prüfen";
}
export function decisionLabel(decision:string){
  switch(decision){
    case "GRANTED":return "Erteilt";
    case "DENIED":return "Abgelehnt";
    case "WITHDRAWN":return "Widerrufen";
    default:return "Unbekannt";
  }
}
