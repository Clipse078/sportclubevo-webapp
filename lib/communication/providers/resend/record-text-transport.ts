import "server-only";
import type {sendMail} from "@/lib/email/mailer";
import type {RecordDeliveryTransport} from "@/lib/communication/record-delivery-dispatch";
import {isRecordDeliveryAttemptId,RECORD_DELIVERY_ATTEMPT_TAG} from "@/lib/communication/record-delivery-plan";
import {normalizeCommunicationRecipientEmail} from "@/lib/communication/known-email-candidates";
import {normalizeRecipientReplyMailbox,parseRecipientReplyAddress} from "@/lib/communication/recipient-reply-address";
import {MAX_EMAIL_BODY_LENGTH,MAX_EMAIL_SUBJECT_LENGTH} from "@/lib/communication/constants";

/** Shared mailer transport adapter. Nothing imports/calls this from any
 * endpoint, cron or UI. A trusted server integration must explicitly pass
 * the existing sendMail service AFTER release gates. No credentials,
 * environment switches, personal mailbox or arbitrary header input.
 *
 * Exact plain-text payload is important: ambiguous receipt recovery validates
 * the independently retrieved text, null HTML, singleton recipient and tag.
 */
export function createRecordTextResendTransport(send:typeof sendMail):RecordDeliveryTransport{
  return async message=>{
    const reply=parseRecipientReplyAddress([message.replyTo]);
    if(!isRecordDeliveryAttemptId(message.idempotencyKey)||
      message.tags.length!==1||message.tags[0].name!==RECORD_DELIVERY_ATTEMPT_TAG||
      message.tags[0].value!==message.idempotencyKey||
      typeof message.from!=="string"||message.from.length>500||/[\p{Cc}\p{Cf}]/u.test(message.from)||
      !normalizeRecipientReplyMailbox(message.from)||
      normalizeCommunicationRecipientEmail(message.to)!==message.to||
      reply.kind!=="CAPABILITY"||reply.address!==message.replyTo||
      typeof message.subject!=="string"||!message.subject.trim()||message.subject.length>MAX_EMAIL_SUBJECT_LENGTH||
      /[\p{Cc}\p{Cf}]/u.test(message.subject)||
      typeof message.text!=="string"||!message.text.trim()||message.text.length>MAX_EMAIL_BODY_LENGTH||message.text.includes("\x00")){
      throw new Error("Invalid reviewed record delivery envelope");
    }
    const result=await send({
      from:message.from,requireExactFrom:true,to:message.to,replyTo:message.replyTo,
      subject:message.subject,text:message.text,idempotencyKey:message.idempotencyKey,
      tags:[{name:RECORD_DELIVERY_ATTEMPT_TAG,value:message.idempotencyKey}],
    });
    if(result.from!==message.from||typeof result.providerMessageId!=="string"||
      !/^[A-Za-z0-9_-]{1,128}$/.test(result.providerMessageId)){
      throw new Error("Record delivery confirmation unavailable");
    }
    return {provider:"resend",providerMessageId:result.providerMessageId};
  };
}
