export type PersonImportContactSnapshot={
 version:1;
 emails:{private:string;business:string};
 phones:{private:string;mobile:string;mobileOwner:string;businessDirect:string;businessSwitchboard:string};
 address:{street:string;additional:string;postalCode:string;city:string;region:string;country:string};
 guardians:{sourceSlot:number;name:string;email:string;phone:string}[];
};
export type ImportContactMode="new-only"|"fill-empty";
export type CanonicalPersonContacts={email:string|null;phone:string|null;street:string|null;houseNumber:string|null;postalCode:string|null;city:string|null;country:string|null};
const clean=(value:unknown,max=500)=>{if(typeof value!=="string"||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error("Invalid import contact data");return value.normalize("NFC").trim();};
export function normalizeImportContactSnapshot(raw:unknown):PersonImportContactSnapshot{
 const object=(value:unknown)=>{if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid import contact data");return value as Record<string,unknown>;};
 const value=object(raw),emails=object(value.emails),phones=object(value.phones),address=object(value.address);
 const email=(input:unknown)=>{const text=clean(input,254);if(text&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))throw Error("Invalid import contact data");return text;};
 const phone=(input:unknown)=>clean(input,100);
 if(value.version!==1||!Array.isArray(value.guardians)||value.guardians.length>2)throw Error("Invalid import contact data");
 return {version:1,emails:{private:email(emails.private),business:email(emails.business)},
  phones:{private:phone(phones.private),mobile:phone(phones.mobile),mobileOwner:clean(phones.mobileOwner,180),businessDirect:phone(phones.businessDirect),businessSwitchboard:phone(phones.businessSwitchboard)},
  address:{street:clean(address.street),additional:clean(address.additional),postalCode:clean(address.postalCode,100),city:clean(address.city),region:clean(address.region),country:clean(address.country)},
  guardians:value.guardians.map(rawGuardian=>{const g=object(rawGuardian);if(typeof g.sourceSlot!=="number"||![1,2].includes(g.sourceSlot))throw Error("Invalid import contact data");return {sourceSlot:g.sourceSlot,name:clean(g.name,180),email:email(g.email),phone:phone(g.phone)};})};
}
/** Fill only empty canonical values. An existing address is preserved as a unit. */
export function planImportedPersonContacts(snapshot:PersonImportContactSnapshot,options:{isNew:boolean;mode:ImportContactMode;existing:CanonicalPersonContacts;firstName:string;lastName:string}){
 const patch:Partial<CanonicalPersonContacts>={};
 if(!options.isNew&&options.mode!=="fill-empty")return patch;
 const norm=(v:string)=>v.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
 const owner=norm(snapshot.phones.mobileOwner),ownNames=[norm(options.firstName+" "+options.lastName),norm(options.lastName+" "+options.firstName)];
 const email=snapshot.emails.private||snapshot.emails.business;
 const phone=snapshot.phones.private||(!owner||ownNames.includes(owner)?snapshot.phones.mobile:"")||snapshot.phones.businessDirect;
 if(!options.existing.email?.trim()&&email)patch.email=email;
 if(!options.existing.phone?.trim()&&phone)patch.phone=phone;
 if(![options.existing.street,options.existing.houseNumber,options.existing.postalCode,options.existing.city,options.existing.country].some(v=>v?.trim())){
  for(const key of ["street","postalCode","city","country"] as const)if(snapshot.address[key])patch[key]=snapshot.address[key];
 }
 return patch;
}
export const emptyCanonicalContacts=():CanonicalPersonContacts=>({email:null,phone:null,street:null,houseNumber:null,postalCode:null,city:null,country:null});
