import type {ConsentAuthorityAnswer,ConsentAuthorityPolicyWording} from "./authority-policy";
import type {ConsentAudienceBasis} from "./audience";
import type {VerifiedConsentFormView} from "./form-view";
import type {ConsentInvitationAnswers} from "./invitation-submission";
import type {SealedConsentReceipt} from "./receipt-core";
/** Public DTOs contain no mailbox session token, proof ID, IP or private audit metadata. */
export type PublicConsentDeclarationView={sessionKey:string;expiresAt:string;subjectName:string;responderName:string;basis:ConsentAudienceBasis;policyVersionId:string;policyWordingHash:string;wording:ConsentAuthorityPolicyWording};
export type PublicConsentState=
 |{stage:"EMAIL_REQUIRED"}
 |{stage:"DECLARATION";view:PublicConsentDeclarationView}
 |{stage:"CHOICES";view:VerifiedConsentFormView}
 |{stage:"REVIEW_REQUIRED"|"DECLINED"|"UNAVAILABLE"};
export type ConsentPublicFlowTransport={
 state:()=>Promise<PublicConsentState>;
 sendCode:()=>Promise<boolean>;
 verifyCode:(code:string)=>Promise<boolean>;
 declare:(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<{ok:true;outcome:"ACCEPTED"|"REVIEW_REQUIRED"|"WAITING_REVIEW"|"DECLINED"}|{ok:false}>;
 submit:(answers:ConsentInvitationAnswers)=>Promise<{ok:true;receipt:SealedConsentReceipt}|{ok:false;reason:"unavailable"|"retry"}>;
};
