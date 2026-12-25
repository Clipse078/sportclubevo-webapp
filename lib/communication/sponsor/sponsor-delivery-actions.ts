"use server";

import { sponsorLogos } from "./sponsor-logos";
import { sponsorEmailHtml } from "./sponsor-email-html";
import { sendMail, sendSponsorMail } from "@/lib/email/mailer";
import { communicationAttachmentStorage as storage } from "../attachment-storage";
import { createUploadedAttachment } from "../attachment-service";
import { createRecordTextResendTransport, createRecordDocumentResendTransport } from "../providers/resend/record-text-transport";
import { sponsorDeliveryConfig } from "./sponsor-delivery-config";
import { handleSponsorRecordCommand } from "./sponsor-record-command";
import { recoverSponsorRecordStatus } from "./sponsor-record-status-recovery";
import { resolveScope, type RenderIdentity } from "./sponsor-record-session";
import { scanSponsorRecordUpload } from "./sponsor-record-upload-scan";
import { reviewSponsorRecordDraftAction } from "./sponsor-record-composer-actions";

function branded(tenantId:string, brand: import("./sponsor-email-html").SponsorBrand):typeof sendMail {
 return async message => {
  const recipient = process.env.SCE_SPONSOR_TEST_RECIPIENT?.trim();
  if (recipient && (message.to !== recipient || message.cc || message.bcc)) throw new Error("Test recipient mismatch");
  if (!message.text || message.html !== undefined) throw new Error("Expected reviewed text");
  return sendSponsorMail(tenantId,{...message, text:message.text, html:sponsorEmailHtml(message.text,brand),attachments:[...sponsorLogos(brand),...(message.attachments??[])]});
 };
}

function isTextOnlyRequest(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const ids = (raw as Record<string,unknown>).attachmentIds;
  return Array.isArray(ids) && ids.length === 0;
}

export async function sponsorDeliveryAction(expected: RenderIdentity, sponsorId: string, raw: unknown) {
  const config = sponsorDeliveryConfig(expected?.tenantId);
  const recipient = process.env.SCE_SPONSOR_TEST_RECIPIENT?.trim();
  const emails = (raw as {selectedEmails?:unknown} | null)?.selectedEmails;
  if (recipient && (!Array.isArray(emails) || emails.length !== 1 || emails[0] !== recipient)) return {kind:"REJECTED" as const};
  const scope = await resolveScope(expected,sponsorId);
  if (!config || !scope || (!config.scanner && !isTextOnlyRequest(raw))) return {kind:"REJECTED" as const};
  const {prisma}=await import("@/lib/db/prisma");
  const brand=await prisma.tenant.findFirst({where:{id:scope.tenantId,status:"ACTIVE"},select:{name:true,key:true,logoUrl:true}});
  if (!brand) return {kind:"REJECTED" as const};
  const sendBranded=branded(scope.tenantId,brand);
  return handleSponsorRecordCommand(expected, sponsorId, raw, {
    reviewKey:config.reviewKey, transport:createRecordTextResendTransport(sendBranded),
    ...(config.scanner ? {documents:{storage, sendWithDocuments:createRecordDocumentResendTransport(sendBranded)}} : {}),
  });
}

export async function sponsorRecoveryAction(expected: RenderIdentity, sponsorId: string, raw: unknown) {
  const config = sponsorDeliveryConfig(expected?.tenantId);
  if (!config) return {kind:"UNAVAILABLE" as const};
  return recoverSponsorRecordStatus(expected, sponsorId, raw, config.reviewKey);
}

export async function sponsorUploadAction(expected: RenderIdentity, sponsorId: string, draft: unknown, data: FormData) {
  try {
    const config = sponsorDeliveryConfig(expected?.tenantId);
    if (!config?.scanner || !(data instanceof FormData)) return null;
    const files = data.getAll("document");
    const file = files[0];
    // Keep multipart actions below the Next default request limit.
    if (files.length !== 1 || !(file instanceof File) || !file.size || file.size > 850000) return null;
    const scope = await resolveScope(expected,sponsorId);
    if (!scope) return null;
    const review = await reviewSponsorRecordDraftAction(expected,sponsorId,draft);
    if (!review.ok) return null;
    const row = await createUploadedAttachment({
      tenantId:scope.tenantId, actorUserId:scope.actorUserId,
      filename:file.name, declaredContentType:file.type, buffer:Buffer.from(await file.arrayBuffer()), storage,
    });
    const result = await scanSponsorRecordUpload({
      ...scope, attachmentId:row.id, selectedEmails:review.recipients,
    },storage,config.scanner);
    if (result !== "CLEARED") return null;
    return {id:row.id, filename:row.sanitizedFilename, contentType:row.contentType, sizeBytes:row.sizeBytes};
  } catch { return null; }
}
