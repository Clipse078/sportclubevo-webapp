import {rootedOrgUnits} from "./active-unit-tree";
export type PublicUnitSource = {id:string;name:string;parentId:string|null};
export type PublicTeamSource = {
  id:string;displayName:string;websiteVisible:boolean;ownershipConflict?:boolean;
  orgUnits:{orgUnitId:string;isPrimary:boolean;displayOrder:number}[];
};
export type Selection = {units:string[];teams:string[]};
export type PublicBranch = {label:string; teams:string[]; children:PublicBranch[]};
export type Conflict = {team:string; reason:string};

// Reject common contact values even when pasted into otherwise public labels.
// A second reviewer must still check for personal names and contextual details.
export function publicLabel(label:string) {
  const value=label.normalize("NFKC").trim();
  if(!value || /[<>@\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value))return false;
  if(/(?:https?:|www\.|mailto:|tel:|\b[\w-]+\.[a-z]{2,}(?:[/?#]|\b))/iu.test(value))return false;
  return !/(?:\p{Nd}[\s()+./-]*){7}/u.test(value);
}

// Only compare siblings that actually enter the label-only public tree.
// An identically named team in a different section has a distinct path.
function duplicateLabels(labels:string[]) {
  const seen=new Map<string,string>();
  const repeated=new Set<string>();
  for(const label of labels){
    const key=label.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase();
    const first=seen.get(key);
    if(first)repeated.add(first);
    else seen.set(key,label);
  }
  return Array.from(repeated);
}

// Only labels cross the preview boundary. Do not pass memberships, descriptions,
// photos, contact details or internal route keys to a website consumer.
export function projectStructure(units:PublicUnitSource[],teams:PublicTeamSource[],selected:Selection) {
  const allowed=new Set(selected.units);
  const included=new Set(selected.teams);
  const eligible=rootedOrgUnits(units);
  const nodes=new Map(eligible.map(u=>[u.id,u]));
  const branches=new Map<string,PublicBranch>();
  const roots:PublicBranch[]=[];
  const blocked:string[]=[];
  const children=new Map<string,PublicUnitSource[]>();
  const queue:PublicUnitSource[]=[];
  for(const unit of eligible){
    if(!allowed.has(unit.id)||!publicLabel(unit.name))continue;
    if(!unit.parentId)queue.push(unit);
    else{
      const group=children.get(unit.parentId)??[];
      group.push(unit);
      children.set(unit.parentId,group);
    }
  }
  // Walk from visible roots. Orphans, cycles and descendants of a private
  // parent never enter the chart, irrespective of selection or input order.
  for(let i=0;i<queue.length;i++){
    const unit=queue[i];
    if(branches.has(unit.id))continue;
    const node:PublicBranch={label:unit.name,teams:[],children:[]};
    branches.set(unit.id,node);
    if(unit.parentId)branches.get(unit.parentId)?.children.push(node);
    else roots.push(node);
    for(const child of children.get(unit.id)??[])queue.push(child);
  }
  for(const id of allowed){
    if(!branches.has(id)){
      const name=nodes.get(id)?.name;
      blocked.push(name&&publicLabel(name)?name:"Einheit nicht freigabefähig");
    }
  }
  const conflicts:Conflict[]=[];
  const assignments=new Map<string,{primary:string;secondary:string[];order:number}>();
  for(const team of teams){
    const primary=team.orgUnits.filter(link=>link.isPrimary);
    if(team.ownershipConflict || primary.length!==1 || !nodes.has(primary[0].orgUnitId)){
      conflicts.push({team:team.displayName,reason:team.ownershipConflict?"Ungültige Teamzuordnung":primary.length>1?"Mehrere Haupteinheiten":"Aktive Haupteinheit fehlt"});
      continue;
    }
    assignments.set(team.id,{primary:primary[0].orgUnitId,order:primary[0].displayOrder,
      secondary:team.orgUnits.filter(link=>!link.isPrimary&&nodes.has(link.orgUnitId)).map(link=>link.orgUnitId)});
  }
  const sorted=teams.slice().sort((a,b)=>(assignments.get(a.id)?.order??0)-(assignments.get(b.id)?.order??0)||a.displayName.localeCompare(b.displayName,"de"));
  for(const team of sorted){
    if(!included.has(team.id))continue;
    const parent=branches.get(assignments.get(team.id)?.primary??"");
    if(!publicLabel(team.displayName)){blocked.push("Teamname prüfen");continue}
    if(!team.websiteVisible||!parent){blocked.push(team.displayName);continue}
    parent.teams.push(team.displayName);
  }
  const teamIds=new Set(teams.map(t=>t.id));
  for(const id of included)if(!teamIds.has(id))blocked.push("Team nicht mehr verfügbar");
  const duplicates=duplicateLabels(roots.map(r=>r.label)).map(name=>"Einheit · "+name);
  for(const branch of branches.values()){
    for(const name of duplicateLabels(branch.children.map(c=>c.label)))
      duplicates.push("Einheit · "+branch.label+" › "+name);
    for(const name of duplicateLabels(branch.teams))
      duplicates.push("Team · "+branch.label+" › "+name);
  }
  return {roots,blocked:blocked.concat(duplicates),unavailable:blocked,conflicts,assignments,duplicates};
}
export function validSelection(selection:Selection,units:PublicUnitSource[],teams:PublicTeamSource[]){
  const visible=new Set(teams.filter(t=>!t.ownershipConflict&&t.websiteVisible&&publicLabel(t.displayName)).map(t=>t.id));
  const current=new Set(rootedOrgUnits(units).filter(u=>publicLabel(u.name)).map(u=>u.id));
  return new Set(selection.units).size===selection.units.length &&
    new Set(selection.teams).size===selection.teams.length &&
    selection.units.every(id=>current.has(id)) && selection.teams.every(id=>visible.has(id));
}
export function sameStructure(a:PublicBranch[],b:PublicBranch[]):boolean{
  if(a.length!==b.length)return false;
  return a.every((branch,i)=>branch.label===b[i].label &&
    branch.teams.length===b[i].teams.length && branch.teams.every((name,j)=>name===b[i].teams[j]) &&
    sameStructure(branch.children,b[i].children));
}


// A navigation preview needs only these labels and their hierarchy. The
// website keeps its own URLs and presentation. Never derive paths from IDs.
export function navigationGroups(roots:PublicBranch[]) {
  const groups:{path:string[];teams:string[]}[]=[];
  const stack=roots.slice().reverse().map(node=>({node,path:[node.label]}));
  while(stack.length){
    const {node,path}=stack.pop()!;
    if(node.teams.length)groups.push({path,teams:node.teams.slice()});
    for(let i=node.children.length-1;i>=0;i--){
      const child=node.children[i];
      stack.push({node:child,path:[...path,child.label]});
    }
  }
  return groups;
}

type StoredReview={approved:boolean;selection:Selection;snapshot:PublicBranch[]};
export function reviewedStructure(units:PublicUnitSource[],teams:PublicTeamSource[],review?:StoredReview) {
  if(!review?.approved || !validSelection(review.selection,units,teams))return null;
  const {roots,blocked}=projectStructure(units,teams,review.selection);
  return roots.length&&!blocked.length&&sameStructure(roots,review.snapshot) ? roots : null;
}

// Membership determines visibility. The order of clicks never determines
// publication order and a repeated save must not supersede a valid review.
export function sameSelection(a:Selection,b:Selection) {
  return (["units","teams"] as const).every(key=>{
    const ids=new Set(a[key]);
    return ids.size===a[key].length && ids.size===b[key].length &&
      new Set(b[key]).size===ids.size && b[key].every(id=>ids.has(id));
  });
}

// Offer only the missing chain up to the root. Never include neighbouring
// units, secondary placements or extra teams. An incomplete chain gives no
// suggestion, so the editor cannot accidentally opt in an unrelated branch.
export function missingParents(units:PublicUnitSource[],teams:PublicTeamSource[],choice:Selection){
  const byId=new Map(rootedOrgUnits(units).map(u=>[u.id,u]));
  const included=new Set(choice.units);
  const wanted=new Set(choice.teams);
  const known=new Set<string>();
  const missing:PublicUnitSource[]=[];
  const starts=choice.units.slice();
  for(const team of teams){
    if(!wanted.delete(team.id))continue;
    const main=team.orgUnits.filter(link=>link.isPrimary);
    if(team.ownershipConflict||!team.websiteVisible||!publicLabel(team.displayName)||main.length!==1)return [];
    starts.push(main[0].orgUnitId);
  }
  if(wanted.size)return [];
  for(const start of starts){
    const trail:PublicUnitSource[]=[];
    let id:string|null=start;
    while(id!==null&&!known.has(id)){
      const node:PublicUnitSource|undefined=byId.get(id);
      if(!node||!publicLabel(node.name))return [];
      known.add(id);
      trail.push(node);
      id=node.parentId;
    }
    if(id!==null&&trail.some(node=>node.id===id))return [];
    for(const node of trail.reverse())if(!included.has(node.id))missing.push(node);
  }
  return missing;
}

// Counts only. Removed units or teams may now be private. Never reconstruct
// labels from an old snapshot or pass its identifiers to the preview.
export function selectionCounts(before:Selection,after:Selection){
  function compare(previous:string[],current:string[]){
    const a=new Set(previous), b=new Set(current);
    let shared=0;
    for(const id of a)if(b.has(id))shared++;
    return {added:b.size-shared,removed:a.size-shared};
  }
  return {units:compare(before.units,after.units),teams:compare(before.teams,after.teams)};
}
