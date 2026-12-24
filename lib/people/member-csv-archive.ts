import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot} from "./import-contacts";
import {MEMBER_CSV_SOURCE} from "./member-import-sources";

type ContactFields={email:string|null;guardianFirstName:string|null;guardianLastName:string|null;guardianEmail:string|null};
/** Store routing evidence in the same transaction as the accepted CSV import.
 * The generated Person ID binds the source row to the subject, never to a shared mailbox.
 * Other contact fields already live in the person record and need not be duplicated.
 */
export function memberCsvArchive(tenantId:string,personId:string,person:ContactFields){
 const identity={tenantId,personId,source:MEMBER_CSV_SOURCE,externalPersonId:personId};
 const name=[person.guardianFirstName,person.guardianLastName].filter(Boolean).join(" ");
 const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:person.email??"",business:""},
  phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},
  address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},
  guardians:person.guardianEmail?[{sourceSlot:1,name:name.length<=180?name:"",email:person.guardianEmail,phone:""}]:[]});
 return {identity,snapshot:{...identity,sourceRecordKind:"MEMBER_DIRECTORY",contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")}};
}
