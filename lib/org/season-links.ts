export type Link = {orgUnitId:string;isPrimary:boolean;displayOrder:number};
export function linkVersion(links:Link[]) {
  return JSON.stringify(links.map(l=>[l.orgUnitId,l.isPrimary,l.displayOrder]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
export function addLink(existing:Link[],unit:string,primary:boolean,version:string) {
  if(linkVersion(existing)!==version)throw Error("Zuordnung geändert");
  if(!unit || (!primary && existing.filter(l=>l.isPrimary).length!==1))throw Error("Haupteinheit prüfen");
  const match=existing.find(l=>l.orgUnitId===unit);
  if(match && (!primary || (match.isPrimary && existing.filter(l=>l.isPrimary).length===1)))throw Error("Bereits zugewiesen");
  const next=existing.map(l=>({...l,isPrimary:primary?l.orgUnitId===unit:l.isPrimary}));
  if(!match)next.push({orgUnitId:unit,isPrimary:primary,displayOrder:0});
  return next;
}

// Order is local to the selected season's single primary assignment.
export function changeOrder(existing:Link[],unit:string,raw:FormDataEntryValue|null,version:string) {
  const primary=existing.filter(link=>link.isPrimary);
  if(linkVersion(existing)!==version || primary.length!==1 || primary[0].orgUnitId!==unit)
    throw Error("Haupteinheit prüfen");
  if(typeof raw!=="string"||!/^\d{1,6}$/.test(raw))throw Error("Reihenfolge prüfen");
  const displayOrder=Number(raw);
  if(primary[0].displayOrder===displayOrder)throw Error("Bereits gespeichert");
  return existing.map(link=>link.isPrimary?{...link,displayOrder}:link);
}
