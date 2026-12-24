import type {ConsentTemplateWording} from "./template-version";
import type {ConsentAudienceBasis} from "./audience";
export type VerifiedConsentFormView={
 sessionKey:string;wordingHash:string;tenantName:string;expiresAt:string;
 subject:{name:string;imageUrl?:string|null};responder:{name:string;imageUrl?:string|null};
 basis?:ConsentAudienceBasis;
 currentAnswer?:"GRANTED"|"DENIED"|"WITHDRAWN"|null;
 wording:ConsentTemplateWording;withdrawalOnly:boolean;
};
