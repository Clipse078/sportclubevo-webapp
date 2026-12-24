import "server-only";
import { safeRecordParent } from "@/lib/communication/record-reply-source";
import type {sendMail} from "@/lib/email/mailer";
import {MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE, MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES, MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES} from "@/lib/communication/attachment-constants";
import type {RecordDocumentDelivery,RecordDocumentPayload,RecordDeliveryTransport} from "@/lib/communication/record-delivery-dispatch";
import {isRecordDeliveryAttemptId,RECORD_DELIVERY_ATTEMPT_TAG} from "@/lib/communication/record-delivery-plan";
import {normalizeCommunicationRecipientEmail} from "@/lib/communication/known-email-candidates";
import {normalizeRecipientReplyMailbox,parseRecipientReplyAddress} from "@/lib/communication/recipient-reply-address";
import {containsReplyRoute} from "@/lib/communication/record-route-privacy";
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
    if ("attachments" in message) throw new Error("A document-capable transport is required");
    return submit(send,message);
  };
}

export function createRecordDocumentResendTransport(send:typeof sendMail):RecordDocumentDelivery["sendWithDocuments"]{
  return async message=>{
    const files=message.attachments;
    if (!Array.isArray(files) || !files.length || files.length>MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE) {
      throw new Error("Invalid document selection");
    }
    let total=0;
    for(const file of files){
      if (!file || !Buffer.isBuffer(file.content) || !file.content.length ||
          file.content.length>MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES ||
          typeof file.filename!=="string" || !file.filename.trim() || file.filename.length>255 || containsReplyRoute(file.filename) ||
          file.filename.trim()!==file.filename || /[\\/\p{Cc}\p{Cf}]/u.test(file.filename) ||
          typeof file.contentType!=="string" || file.contentType.length>200 ||
          !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(file.contentType)) throw new Error("Invalid record document");
      total+=file.content.length;
    }
    if(total>MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES)throw new Error("Document limit exceeded");
    return submit(send,message,files);
  };
}

async function submit(send:typeof sendMail,message:Parameters<RecordDeliveryTransport>[0],files?:readonly RecordDocumentPayload[]):ReturnType<RecordDeliveryTransport>{
    const reply=parseRecipientReplyAddress([message.replyTo]);
    if (message.replyParent !== undefined && (!message.replyParent ||
        safeRecordParent(message.replyParent) !== message.replyParent)) {
      throw new Error("Invalid record reply parent");
    }
    if(!isRecordDeliveryAttemptId(message.idempotencyKey)||
      message.tags.length!==1||message.tags[0].name!==RECORD_DELIVERY_ATTEMPT_TAG||
      message.tags[0].value!==message.idempotencyKey||
      typeof message.from!=="string"||message.from.length>500||/[\p{Cc}\p{Cf}]/u.test(message.from)||
      !normalizeRecipientReplyMailbox(message.from)||
      normalizeCommunicationRecipientEmail(message.to)!==message.to||
      reply.kind!=="CAPABILITY"||reply.address!==message.replyTo||
      typeof message.subject!=="string"||!message.subject.trim()||message.subject.length>MAX_EMAIL_SUBJECT_LENGTH||
      /[\p{Cc}\p{Cf}]/u.test(message.subject)||
      typeof message.text!=="string"||!message.text.trim()||message.text.length>MAX_EMAIL_BODY_LENGTH||message.text.includes("\x00")||
      [message.from,message.to,message.subject,message.text].some(containsReplyRoute)){
      throw new Error("Invalid reviewed record delivery envelope");
    }
    const result=await send({
      from:message.from,requireExactFrom:true,to:message.to,replyTo:message.replyTo,
      subject:message.subject,text:message.text,idempotencyKey:message.idempotencyKey,
      ...(message.replyParent ? {replyThread:{inReplyTo:message.replyParent,references:[message.replyParent]}} : {}),
      tags:[{name:RECORD_DELIVERY_ATTEMPT_TAG,value:message.idempotencyKey}],
      ...(files ? {attachments:files.map(({filename,contentType,content})=>({
        filename,contentType,content,contentDisposition:"attachment" as const,
      }))} : {}),
    });
    if(result.from!==message.from||typeof result.providerMessageId!=="string"||
      !/^[A-Za-z0-9_-]{1,128}$/.test(result.providerMessageId)){
      throw new Error("Record delivery confirmation unavailable");
    }
    return {provider:"resend",providerMessageId:result.providerMessageId};
}
