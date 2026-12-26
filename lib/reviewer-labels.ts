export type Reviewer = { id: string; name: string };

// Work only with the authorised projection. Do not look up contact details.
// Reserve real names first so a literal "Konto 1" cannot mimic a generated
// option. Resolve collisions in ID order, independent of query ordering.
export function reviewerLabels(accounts:Reviewer[], kind:"Konto"|"Person"|"Team"|"Einheit"|"Artikel"="Konto") {
  const rows=accounts.map(({id,name})=>({
    id,name:name.normalize("NFC").trim().replace(/\s+/g," ")
  }));
  const key=(name:string)=>name.normalize("NFKC").toLocaleLowerCase("de");
  const suffix=(id:string)=>/^[a-zA-Z0-9_-]{9,120}$/.test(id)?id.slice(-6):"";
  const counts=new Map<string,number>();
  const names=new Map<string,number>();
  for(const {name,id} of rows){
    names.set(key(name),(names.get(key(name))??0)+1);
    const tag=key(suffix(id));
    counts.set(tag,(counts.get(tag)??0)+1);
  }
  const reserved=new Set(names.keys());
  const labels=new Map<string,string>();
  const next=new Map<string,number>();
  const ambiguous=rows.filter(r=>!r.name || names.get(key(r.name))!==1);
  for(const {name,id} of ambiguous.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
    const prefix=(name?name+" · ":"")+kind+" ";
    const tag=suffix(id);
    let n=next.get(key(prefix))??1;
    let label=tag&&counts.get(key(tag))===1?prefix+tag:"";
    while(!label || reserved.has(key(label)))label=prefix+n++;
    next.set(key(prefix),n);
    reserved.add(key(label));
    labels.set(id,label);
  }
  return rows.map(({id,name})=>({id,name:labels.get(id)??name}));
}
