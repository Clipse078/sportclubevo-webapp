import type {InvitationMail} from "./invitation-outbox-crypto";
/** Trusted server adapter. The outbox service must authorize and claim the selected delivery first. */
export async function deliverConsentInvitationWithSceMailer(message:InvitationMail&{idempotencyKey:string}){
 const {sendMail}=await import("../email/mailer");
 return sendMail(message);
}
