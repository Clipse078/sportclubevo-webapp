import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot} from "../people/import-contacts";
import {normalizedConsentEmail} from "./email-code-core";

type Profile={id:string;firstName:string;lastName:string;displayName:string|null;email:string|null};
type Source={personId:string;contactJson:unknown;fingerprint:string;source:string;externalPersonId:string};
const clean=(v:string)=>v.normalize("NFC").trim().replace(/\s+/gu," ").toLowerCase();
const nameKey=(s:string)=>clean(s).split(" ").sort().join(" ");
export function proposeGuardianContacts(profiles:Profile[],sources:Source[],children:Map<string,Set<string>>){
 const emails=new Map<string,Set<string>>(),names=new Map<string,Set<string>>();
 const add=(m:Map<string,Set<string>>,k:string,id:string)=>{
  if(!k)return;
  const owners=m.get(k)??new Set<string>();owners.add(id);m.set(k,owners);
 };
 const known=new Set<string>();
 for(const p of profiles){
  known.add(nameKey(p.firstName+" "+p.lastName));
  if(p.displayName)known.add(nameKey(p.displayName));
  add(emails,clean(p.email??""),p.id);
 }
 const options=new Map<string,Map<string,{name:string;email:string}>>();
 const hold=new Set<string>();
 for(const row of sources){
  const data=normalizeImportContactSnapshot(row.contactJson);
  if(createHash("sha256").update(JSON.stringify(data)).digest("hex")!==row.fingerprint)throw Error("Contact snapshot mismatch");
  const id=row.personId;
  for(const mail of [data.emails.private,data.emails.business])add(emails,clean(mail),id);
  if(!children.get(id)?.has(JSON.stringify([row.source,row.externalPersonId])))hold.add(id);
  for(const g of data.guardians){
   const name=g.name.trim(),email=normalizedConsentEmail(g.email);
   add(names,nameKey(name),id);
   if(!g.email.trim())continue;
   if(!email||!name){hold.add(id);continue;}
   add(emails,clean(email),id);
   const choices=options.get(id)??new Map<string,{name:string;email:string}>();
   choices.set(JSON.stringify([clean(name),email]),{name,email});options.set(id,choices);
  }
 }
 return profiles.flatMap(p=>{
  const opts=options.get(p.id);
  if(!children.has(p.id)||hold.has(p.id)||opts?.size!==1)return [];
  const [{name,email}]=[...opts.values()],parts=name.split(/\s+/u);
  if(parts.length!==2||parts.some(s=>!/^\p{L}[\p{L}\p{M}'’-]+$/u.test(s))||
     parts.filter(s=>clean(s)===clean(p.lastName)).length!==1||
     known.has(nameKey(name))||names.get(nameKey(name))?.size!==1||emails.get(clean(email))?.size!==1)return [];
  return [{childId:p.id,child:p.firstName+" "+p.lastName,firstName:parts.find(s=>clean(s)!==clean(p.lastName))!,lastName:p.lastName,email}];
 });
}
