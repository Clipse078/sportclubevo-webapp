import {expect,it} from "vitest";
import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot} from "@/lib/people/import-contacts";
import {proposeGuardianContacts} from "../propose-guardians";
const profile={id:"kid",firstName:"Sam",lastName:"Example",email:null,displayName:null};
const children=new Map([["kid",new Set([JSON.stringify(["SFV:1:PASS","123"])])]]);
function source(name="Example Alex"){
 const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:"",business:""},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians:[{sourceSlot:1,name,email:"alex@example.invalid",phone:""}]});
 return {personId:"kid",source:"SFV:1:PASS",externalPersonId:"123",contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")};
}
it("proposes a draft only for a single distinct source with an unambiguous surname",()=>{
 expect(proposeGuardianContacts([profile],[source()],children)).toEqual([{childId:"kid",child:"Sam Example",firstName:"Alex",lastName:"Example",email:"alex@example.invalid"}]);
 for(const name of ["","Alex Other","Alex Sam Example","Sam Example"])expect(proposeGuardianContacts([profile],[source(name)],children)).toEqual([]);
 expect(proposeGuardianContacts([profile],[source()],new Map())).toEqual([]);
 expect(proposeGuardianContacts([profile],[{...source(),externalPersonId:"456"}],children)).toEqual([]);
 expect(proposeGuardianContacts([profile,{...profile,id:"other",email:"alex@example.invalid"}],[source()],children)).toEqual([]);
 expect(()=>proposeGuardianContacts([profile],[{...source(),fingerprint:"bad"}],children)).toThrow();
});
