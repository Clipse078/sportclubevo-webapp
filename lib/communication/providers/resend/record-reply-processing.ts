import "server-only";
import { readRecordProviderEvidence } from "./record-provider-read";
import type { CommunicationAttachmentStorage } from "../../attachment-storage";
import { RecordReplyEvidenceError, validRecordReplyManifest } from "./record-reply-evidence";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";
import { normalizeRecipientReplyMailbox, isDirectRecordReply, parseRecipientReplyAddress } from "../../recipient-reply-address";
import { persistVerifiedRecordReply } from "../../record-inbound-persistence";
import { readRecordDocumentProgress, readVerifiedRecordInboundAttachmentContext, type VerifiedRecordInboundAttachmentInput } from "../../record-inbound-attachment-preparation";
import { importVerifiedRecordInboundAttachments } from "../../record-inbound-attachment-import";
import { scanQuarantinedRecordAttachment, type RecordByteScanner } from "../../record-inbound-attachment-scan";
import { isResendAttachmentProviderId } from "./attachment-cdn-scope";
import { normalizeResendEmailReceivedEvent } from "./received-normalization";
import { getResendWebhookEventId, verifyResendWebhookPayload } from "./webhook-verification";

type Dependencies = Pick<VerifiedRecordInboundAttachmentInput, "listReceivedAttachments" | "download"> & {
  storage: CommunicationAttachmentStorage;
  scanner?: RecordByteScanner;
  textOnly?: boolean;
};
type Status = "RECORDED_WITHOUT_FILES" | "IGNORED" | "REVIEW_REQUIRED" | "RETRY" | "RECORDED" | "SCAN_PENDING" | "BLOCKED";

// A scanner can take up to 30 seconds per file. Allow one bounded wave of
// two independent files, not ten sequential timeouts per webhook. All other
// files stay quarantined. Replays re-authorize the complete ordered set.
const SCAN_WAVE_SIZE = 2;
const MAX_RECOVERY_ATTEMPTS = 10;
type DocumentProgress = NonNullable<Awaited<ReturnType<typeof readRecordDocumentProgress>>>;
type PersistedReply = VerifiedRecordInboundAttachmentInput["receipt"];

async function scanPendingWave(
  receipt: PersistedReply,
  progress: Extract<DocumentProgress,{ kind: "LINKED" }>,
  documents: Pick<Dependencies,"storage"|"scanner">,
  offset: number,
): Promise<Status> {
  const {pending, blocked, sponsorId} = progress;
  if (!pending.length) return blocked ? "BLOCKED" : "RECORDED";
  if (!documents.scanner) return "SCAN_PENDING";
  const start = offset % pending.length;
  const wave = [...pending.slice(start), ...pending.slice(0,start)].slice(0,SCAN_WAVE_SIZE);
  const outcomes = await Promise.allSettled(wave.map(attachmentId =>
    scanQuarantinedRecordAttachment({
      tenantId:receipt.tenantId, threadId:receipt.threadId, messageId:receipt.messageId,
      sponsorId, attachmentId,
    }, documents.storage, documents.scanner)
  ));
  if (outcomes.some(result=>result.status==="fulfilled" && result.value==="UNAVAILABLE")) {
    // Association may have changed. Never authorize another file from stale evidence.
    return "REVIEW_REQUIRED";
  }
  if (pending.length > wave.length || outcomes.some(result =>
    result.status==="rejected" || (result.value!=="CLEARED" && result.value!=="BLOCKED")
  )) return "SCAN_PENDING";
  return blocked || outcomes.some(result=>result.status==="fulfilled" && result.value==="BLOCKED")
    ? "BLOCKED" : "RECORDED";
}

/** Internal recovery only, never exposed as an action or route. The trusted
 * caller retains the verified receipt and normalized provider evidence. No
 * provider replay, re-import, delivery, or unbounded job discovery. Rotate
 * the starting file so an outage on one file cannot starve others. */
export async function resumeVerifiedRecordScans(
  source: Pick<VerifiedRecordInboundAttachmentInput, "receipt" | "email">,
  documents: Pick<Dependencies, "storage" | "scanner">,
  attempt: number,
): Promise<Status> {
  if (!Number.isSafeInteger(attempt) || attempt < 1 || attempt > MAX_RECOVERY_ATTEMPTS ||
      !validRecordReplyManifest(source.email.attachments) || !source.email.attachments?.length) {
    return "REVIEW_REQUIRED";
  }
  try {
    // Capture the exact evidence and scan targets before the first await.
    const snapshot = structuredClone({receipt: source.receipt, email: source.email});
    const progress = await readRecordDocumentProgress(snapshot);
    if (progress?.kind !== "LINKED") return "REVIEW_REQUIRED";
    const status = await scanPendingWave(snapshot.receipt, progress, documents, attempt * SCAN_WAVE_SIZE);
    return attempt === MAX_RECOVERY_ATTEMPTS && status === "SCAN_PENDING" ? "REVIEW_REQUIRED" : status;
  } catch {
    return attempt === MAX_RECOVERY_ATTEMPTS ? "REVIEW_REQUIRED" : "RETRY";
  }
}

function managedEvent(event: unknown) {
  if (!event || typeof event !== "object" || !("type" in event) || event.type !== "email.received" ||
      !("data" in event) || !event.data || typeof event.data !== "object") return null;
  const data = event.data as Record<string,unknown>;
  const {cc = [], bcc = []} = data;
  if (!isResendAttachmentProviderId(data.email_id) || !Array.isArray(data.to) ||
      !Array.isArray(cc) || !Array.isArray(bcc) ||
      !isDirectRecordReply({toAddresses:data.to, ccAddresses:cc, bccAddresses:bcc}) ||
      parseRecipientReplyAddress(data.to).kind !== "CAPABILITY") return null;
  return {id:data.email_id, attachments:data.attachments};
}

/** Signed webhook entry point. The trusted
 * caller supplies server-owned adapters and secret, never a parsed client
 * message, sponsor id, scan result, file path or tenant. Return status only.
 * Legacy events stay in the existing handler. Never send mail on receipt. */
export async function processRecordReplyFromResend(
  input: { rawPayload: string; headers: Headers; webhookSecret: string; expectedTenantId?: string },
  documents?: Dependencies,
): Promise<Status> {
  if (Buffer.byteLength(input.rawPayload, "utf8") > 100_000) return "IGNORED";
  const providerEventId = getResendWebhookEventId(input.headers);
  if (!providerEventId || !/^[a-zA-Z0-9_-]{1,200}$/.test(providerEventId)) return "IGNORED";
  let event: unknown;
  try {
    event = verifyResendWebhookPayload(input);
  } catch {
    return "IGNORED";
  }
  return processProviderEnvelope(event,providerEventId,input.expectedTenantId,documents);
}

// Only this module constructs a polling envelope. Never accept request data as a list result.
export async function pollSponsorReply(input:{
  address:string; sender:string; tenantId:string; sentAt:Date;
}, documents?:Dependencies):Promise<Status> {
  const key=process.env.RESEND_RECEIVING_API_KEY?.trim();
  if (!key || !input.tenantId || !Number.isFinite(input.sentAt.getTime()) ||
      !isExternalSideEffectConfigured("inbound-email",["RESEND_RECEIVING_API_KEY","EMAIL_INBOUND_DOMAIN"])) return "IGNORED";
  const route=parseRecipientReplyAddress([input.address]);
  if (route.kind!=="CAPABILITY" || route.address!==input.address ||
      !input.sender || normalizeRecipientReplyMailbox(input.sender)!==input.sender) return "IGNORED";
  const url=new URL("https://api.resend.com/emails/receiving");
  url.searchParams.set("to",route.address);
  url.searchParams.set("start_date",input.sentAt.toISOString());
  try {
    const result=await fetch(url,{headers:{Authorization:"Bearer "+key},cache:"no-store",
      redirect:"error",signal:AbortSignal.timeout(8000)});
    if (!result.ok) return "RETRY";
    const list=await result.json();
    if (list?.object!=="list" || list.has_more!==false || !Array.isArray(list.data)) return "REVIEW_REQUIRED";
    const rows=list.data.filter((row:Record<string,unknown>)=>
      row && typeof row.from==="string" && normalizeRecipientReplyMailbox(row.from)===input.sender &&
      Array.isArray(row.to) && row.to.length===1 && row.to[0]===route.address &&
      Array.isArray(row.cc) && !row.cc.length && Array.isArray(row.bcc) && !row.bcc.length &&
      typeof row.created_at==="string" && Date.parse(row.created_at)>=input.sentAt.getTime() &&
      isResendAttachmentProviderId(row.id) && validRecordReplyManifest(row.attachments));
    if (!rows.length) return "IGNORED";
    // The isolated pilot expects a single reply. Ambiguity requires review.
    if (rows.length!==1) return "REVIEW_REQUIRED";
    const row=rows[0];
    if (row.attachments.length && !documents?.scanner && !documents?.textOnly) return "SCAN_PENDING";
    return await processProviderEnvelope({type:"email.received",data:{...row,email_id:row.id}},
      "resend_poll_"+row.id,input.tenantId,documents,input.sentAt);
  } catch {return "RETRY"}
}

async function processProviderEnvelope(event:unknown,providerEventId:string,expectedTenantId:string|undefined,
  documents?:Dependencies, earliest?:Date):Promise<Status>{
  const signed = managedEvent(event);
  if (!signed) return "IGNORED";
  if (signed.attachments !== undefined && !validRecordReplyManifest(signed.attachments)) return "REVIEW_REQUIRED";

  try {
    // Re-fetch the provider copy and compare its direct recipient, sender,
    // domain authentication and message identity to the signed or API-listed envelope.
    const email = await readRecordProviderEvidence(normalizeResendEmailReceivedEvent({event, providerEventId}));
    if (!email || email.providerMessageId !== signed.id || email.providerEventId !== providerEventId ||
        email.recordReplyEvidence !== "RESEND_DMARC_BOUND" || !Number.isFinite(email.receivedAt.getTime()) || (earliest && email.receivedAt < earliest)) {
      return "REVIEW_REQUIRED";
    }
    const files = email.attachments ?? [];
    if (!validRecordReplyManifest(files)) return "REVIEW_REQUIRED";
    if (signed.attachments !== undefined && (!Array.isArray(signed.attachments) ||
        signed.attachments.length !== files.length ||
        signed.attachments.some((item, index) => item?.id !== files[index]?.id))) return "REVIEW_REQUIRED";
    // Validate both manifests first. In explicit text-only mode retain no HTML,
    // inline content, filenames or download handles, even for signature images.
    if (documents?.textOnly) {
      if (!expectedTenantId || !email.bodyText?.trim() || Buffer.byteLength(email.bodyText)>100_000)
        return "REVIEW_REQUIRED";
      const textReceipt=await persistVerifiedRecordReply({...email,bodyHtml:null,attachments:null},expectedTenantId);
      if (textReceipt.kind!=="PERSISTED" && textReceipt.kind!=="DUPLICATE") return "REVIEW_REQUIRED";
      return files.length ? "RECORDED_WITHOUT_FILES" : "RECORDED";
    }
    const receipt = expectedTenantId === undefined ? await persistVerifiedRecordReply(email) : await persistVerifiedRecordReply(email,expectedTenantId);
    if (receipt.kind !== "PERSISTED" && receipt.kind !== "DUPLICATE") return "REVIEW_REQUIRED";
    if (!files.length) {
      if (receipt.kind === "DUPLICATE" && !await readVerifiedRecordInboundAttachmentContext({email, receipt})) {
        return "REVIEW_REQUIRED";
      }
      return "RECORDED";
    }
    if (!documents) return "REVIEW_REQUIRED";

    const source = {email, receipt};
    let progress = receipt.kind === "PERSISTED" ? {kind:"UNLINKED" as const} :
      await readRecordDocumentProgress(source);
    if (progress?.kind === "UNLINKED") {
      const result = await importVerifiedRecordInboundAttachments({...documents, ...source});
      if (result.kind === "RETRY") return "RETRY";
      // A concurrent worker may have won the link transaction. Only the
      // fresh persisted state can authorize the scan phase.
      progress = await readRecordDocumentProgress(source);
    }
    if (progress?.kind !== "LINKED") return "REVIEW_REQUIRED";
    return await scanPendingWave(receipt, progress, documents, 0);
  } catch (error) {
    if (error instanceof RecordReplyEvidenceError) return "REVIEW_REQUIRED";
    // This may be an uncertain commit. A retry always starts with verified
    // evidence and a duplicate-safe persistence lookup. No private errors.
    return "RETRY";
  }
}
