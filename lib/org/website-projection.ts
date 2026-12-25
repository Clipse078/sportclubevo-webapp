export type PublicUnitSource = {id:string;name:string;parentId:string|null};
export type PublicTeamSource = {
  id:string;displayName:string;websiteVisible:boolean;
  orgUnits:{orgUnitId:string;isPrimary:boolean;displayOrder:number}[];
};
export type Selection = {units:string[];teams:string[]};
export type PublicBranch = {label:string; teams:string[]; children:PublicBranch[]};
export type Conflict = {team:string; reason:string};

// Only labels cross the preview boundary. Do not pass memberships, descriptions,
// photos, contact details or internal route keys to a website consumer.
export function projectStructure(units:PublicUnitSource[],teams:PublicTeamSource[],selected:Selection) {
  const allowed=new Set(selected.units);
  const included=new Set(selected.teams);
  const nodes=new Map(units.map(u=>[u.id,u]));
  const branches=new Map<string,PublicBranch>();
  const roots:PublicBranch[]=[];
  const blocked:string[]=[];
  for(const unit of units){
    if(!allowed.has(unit.id))continue;
    let cursor:PublicUnitSource|undefined=unit;
    const path=new Set<string>();
    while(cursor && allowed.has(cursor.id) && !path.has(cursor.id)){
      path.add(cursor.id);
      if(!cursor.parentId)break;
      cursor=nodes.get(cursor.parentId);
    }
    if(!cursor || cursor.parentId || !allowed.has(cursor.id)){
      blocked.push(unit.name);
      continue;
    }
    branches.set(unit.id,{label:unit.name,teams:[],children:[]});
  }
  for(const unit of units){
    const branch=branches.get(unit.id);
    if(!branch)continue;
    if(unit.parentId)branches.get(unit.parentId)?.children.push(branch);
    else roots.push(branch);
  }
  const conflicts:Conflict[]=[];
  const assignments=new Map<string,{primary:string;secondary:string[];order:number}>();
  for(const team of teams){
    const primary=team.orgUnits.filter(link=>link.isPrimary);
    if(primary.length!==1 || !nodes.has(primary[0].orgUnitId)){
      conflicts.push({team:team.displayName,reason:primary.length>1?"Mehrere Haupteinheiten":"Aktive Haupteinheit fehlt"});
      continue;
    }
    assignments.set(team.id,{primary:primary[0].orgUnitId,order:primary[0].displayOrder,
      secondary:team.orgUnits.filter(link=>!link.isPrimary&&nodes.has(link.orgUnitId)).map(link=>link.orgUnitId)});
  }
  const sorted=teams.slice().sort((a,b)=>(assignments.get(a.id)?.order??0)-(assignments.get(b.id)?.order??0)||a.displayName.localeCompare(b.displayName,"de"));
  for(const team of sorted){
    if(!included.has(team.id))continue;
    const parent=branches.get(assignments.get(team.id)?.primary??"");
    if(!team.websiteVisible||!parent){blocked.push(team.displayName);continue}
    parent.teams.push(team.displayName);
  }
  return {roots,blocked,conflicts,assignments};
}
export function validSelection(selection:Selection,units:PublicUnitSource[],teams:PublicTeamSource[]){
  const visible=new Set(teams.filter(t=>t.websiteVisible).map(t=>t.id));
  const current=new Set(units.map(u=>u.id));
  return selection.units.every(id=>current.has(id)) && selection.teams.every(id=>visible.has(id));
}
export function sameStructure(a:PublicBranch[],b:PublicBranch[]):boolean{
  if(a.length!==b.length)return false;
  return a.every((branch,i)=>branch.label===b[i].label &&
    branch.teams.length===b[i].teams.length && branch.teams.every((name,j)=>name===b[i].teams[j]) &&
    sameStructure(branch.children,b[i].children));
}
