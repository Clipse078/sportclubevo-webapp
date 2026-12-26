export type Reviewer = { id: string; name: string };

// Disambiguate same-name accounts using only the already authorised roster.
// Never query contact details or place an email address in a reviewer label.
export function reviewerLabels(accounts:Reviewer[]) {
  const rows=accounts.map(({id,name})=>({
    id,name:name.normalize("NFC").trim().replace(/\s+/g," ")
  }));
  const key=(name:string)=>name.toLocaleLowerCase("de");
  const groups=new Map<string,string[]>();
  const suffix=(id:string)=>/^[a-zA-Z0-9_-]{9,120}$/.test(id)?id.slice(-6):"";
  const counts=new Map<string,number>();
  for(const {name,id} of rows){
    const group=groups.get(key(name))??[];
    group.push(id);
    groups.set(key(name),group);
    counts.set(suffix(id),(counts.get(suffix(id))??0)+1);
  }
  const order=new Map<string,number>();
  for(const group of groups.values())group.sort().forEach((id,i)=>order.set(id,i+1));
  return rows.map(({id,name})=>{
    const peers=groups.get(key(name))!;
    if(name&&peers.length===1)return {id,name};
    const tag=suffix(id);
    const label=tag&&counts.get(tag)===1?tag:String(order.get(id));
    return {id,name:(name?name+" · ":"")+"Konto "+label};
  });
}
