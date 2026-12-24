import "server-only";
import {createHash} from "node:crypto";

/** The normalized, signature-verified provider message identifies one reply.
 * Bind it to one tenant, sponsor thread, recipient capability and sender even
 * when several people reply on the same thread. Webhook retry IDs may vary. */
export function recordInboundIdentity(scope:{tenantId:string;threadId:string},address:string,from:string,providerMessageId:string){
  return "record-inbound-"+createHash("sha256").update(JSON.stringify([
    "resend",scope.tenantId,scope.threadId,address,from,providerMessageId,
  ])).digest("hex");
}

export function recordInboundAttachmentId(scope: {tenantId:string;threadId:string;messageId:string},
  providerMessageId:string, providerAttachmentId:string) {
  return "inbound-"+createHash("sha256").update(JSON.stringify([
    scope.tenantId,scope.threadId,scope.messageId,providerMessageId,providerAttachmentId,
  ])).digest("hex");
}
