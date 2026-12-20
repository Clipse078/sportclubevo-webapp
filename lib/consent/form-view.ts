import type {ConsentTemplateWording} from "./template-version";
export type VerifiedConsentFormView={
 sessionKey:string;wordingHash:string;tenantName:string;expiresAt:string;
 subject:{name:string;imageUrl?:string|null};responder:{name:string;imageUrl?:string|null};
 currentAnswer?:"GRANTED"|"DENIED"|"WITHDRAWN"|null;
 wording:ConsentTemplateWording;withdrawalOnly:boolean;
};
