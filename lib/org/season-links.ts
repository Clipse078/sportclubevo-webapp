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
