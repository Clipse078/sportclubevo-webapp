import "server-only";
import { recordInboundAttachmentId } from "./record-inbound-identity";
import { verifyStagedAttachment } from "@/lib/communication/attachment-integrity";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import {
  getCommunicationStorageKey,
  type CommunicationAttachmentStorage,
} from "@/lib/communication/attachment-storage";
import {
  prepareVerifiedRecordInboundAttachments, readVerifiedRecordInboundAttachmentContext,
  type VerifiedRecordInboundAttachmentInput,
} from "@/lib/communication/record-inbound-attachment-preparation";

type Prepared = Extract<Awaited<ReturnType<typeof prepareVerifiedRecordInboundAttachments>>, {kind:"PREPARED"}>;
type PlannedFile = Prepared["files"][number] & {
  id: string;
  storageKey: string;
  metadata: {provider:"resend"; inboundMessageId:string; providerMessageId:string; providerAttachmentId:string};
};
type ImportResult = {kind:"QUARANTINED";count:number}|{kind:"NO_FILES"|"UNAVAILABLE"|"RETRY"};
class ImportConflict extends Error {}

function plan(input:VerifiedRecordInboundAttachmentInput, prepared:Prepared):PlannedFile[]{
  return prepared.files.map(file => {
    // Stable reservation across retries; no global filename or sender key.
    const id = recordInboundAttachmentId(input.receipt,input.email.providerMessageId,file.providerAttachmentId);
    return {...file,id,storageKey:getCommunicationStorageKey({
      tenantId:input.receipt.tenantId,attachmentId:id,filename:file.sanitizedFilename,
    }),metadata:{provider:"resend",inboundMessageId:input.receipt.messageId,
      providerMessageId:input.email.providerMessageId,providerAttachmentId:file.providerAttachmentId}};
  });
}

const reservedSelect = {
  id:true,tenantId:true,storageKey:true,originalFilename:true,sanitizedFilename:true,
  contentType:true,sizeBytes:true,checksumSha256:true,sourceType:true,ingestionMetadata:true,
  lifecycleStatus:true,scanStatus:true,createdByUserId:true,sourceDocumentId:true,sourceDocumentVersionId:true,
  _count:{select:{
    messageLinks:true,platformCommunicationLinks:true,communicationCenterMessageLinks:true,
    personalSignatureAssetLinks:true,clubMeldungLinks:true,
  }},
} satisfies Prisma.CommunicationAttachmentSelect;
type Reservation = Prisma.CommunicationAttachmentGetPayload<{select:typeof reservedSelect}>;

function sameReservation(row:Reservation|undefined,tenantId:string,file:PlannedFile){
  if(!row||row.id!==file.id||row.tenantId!==tenantId||row.storageKey!==file.storageKey||
    row.originalFilename!==file.originalFilename||row.sanitizedFilename!==file.sanitizedFilename||
    row.contentType!==file.contentType||row.sizeBytes!==file.sizeBytes||row.checksumSha256!==file.checksumSha256||
    row.sourceType!=="INBOUND"||row.lifecycleStatus!=="STAGED"||row.scanStatus!=="PENDING"||
    row.createdByUserId!==null||row.sourceDocumentId!==null||row.sourceDocumentVersionId!==null||
    Object.values(row._count).some(count=>count!==0))return false;
  const metadata=row.ingestionMetadata;
  if(!metadata||typeof metadata!=="object"||Array.isArray(metadata))return false;
  return Object.keys(metadata).length===Object.keys(file.metadata).length&&
    Object.entries(file.metadata).every(([key,value])=>metadata[key]===value);
}

async function verifyReservations(tx:Prisma.TransactionClient, input:VerifiedRecordInboundAttachmentInput, files:PlannedFile[]){
  const rows=await tx.communicationAttachment.findMany({
    where:{tenantId:input.receipt.tenantId,id:{in:files.map(file=>file.id)}},select:reservedSelect,
  });
  const byId=new Map(rows.map(row=>[row.id,row]));
  if(rows.length!==files.length||!files.every(file=>sameReservation(byId.get(file.id),input.receipt.tenantId,file))){
    throw new ImportConflict("Unexpected attachment reservation");
  }
}

/** Immutable write; on ambiguous failure, recover only after confirming the
 * exact stored content. Never delete a deterministic shared retry object,
 * even if the DB or later object failed. Failed attempts remain inaccessible
 * STAGED rows for audited operator recovery, not published partial files.
 */
async function storeOrVerify(storage:CommunicationAttachmentStorage,file:PlannedFile,batchDeadline:number):Promise<boolean>{
  const budget = Math.min(15_000, batchDeadline - Date.now());
  if (budget <= 0) return false;
  const deadline = Date.now() + budget;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The immutable adapter cannot abort a write. On timeout leave the row
  // staged and allow a later verified replay to recover the exact object.
  // No delayed completion callback can link a file or initiate a read.
  try {
    const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), budget); });
    const result = await Promise.race([
      storage.upload({storageKey:file.storageKey,contentType:file.contentType,buffer:file.buffer}), timeout,
    ]);
    return !!result && Date.now() < deadline && result.storageKey === file.storageKey &&
      result.sizeBytes === file.sizeBytes && result.checksumSha256 === file.checksumSha256;
  } catch {
    // Time spent waiting for the upload also counts against the recovery read.
    clearTimeout(timer);
    try {
      await verifyStagedAttachment(storage, file, deadline - Date.now());
      return Date.now() < deadline;
    } catch { return false; }
  } finally {
    clearTimeout(timer);
  }
}

/** Unwired, trusted server-only import pilot. Caller must supply immutable
 * private storage and authenticated provider retrieval adapters. No public
 * API, transport, scheduled task or scan completion is enabled here.
 *
 * Reservation and final linking each use a serializable transaction with
 * fresh recipient/tenant/record checks. All bytes are immutable and staged
 * before any links. A completed batch is QUARANTINED/PENDING, never READY.
 * Canonical history replaces unimported metadata with locked file rows.
 */
export async function importVerifiedRecordInboundAttachments(
  request:VerifiedRecordInboundAttachmentInput & {storage:CommunicationAttachmentStorage},
):Promise<ImportResult>{
  try{
    const input = {...request, ...structuredClone({receipt:request.receipt,email:request.email})};
    const prepared=await prepareVerifiedRecordInboundAttachments(input);
    if(prepared.kind==="RETRY")return {kind:"RETRY"};
    if(prepared.kind!=="PREPARED")return {kind:"UNAVAILABLE"};
    if(!prepared.files.length)return {kind:"NO_FILES"};
    const files=plan(input,prepared);
    const {receipt}=input;
    const tenantId=receipt.tenantId;
    const recheck=async(tx:Prisma.TransactionClient)=>{
      const context=await readVerifiedRecordInboundAttachmentContext(input,tx);
      if(!context||context.targetId!==prepared.targetId)throw new ImportConflict("Record changed");
    };
    await prisma.$transaction(async tx=>{
      await recheck(tx);
      await tx.communicationAttachment.createMany({
        data:files.map(file=>({
          id:file.id,tenantId,storageKey:file.storageKey,originalFilename:file.originalFilename,
          sanitizedFilename:file.sanitizedFilename,contentType:file.contentType,sizeBytes:file.sizeBytes,
          checksumSha256:file.checksumSha256,sourceType:"INBOUND" as const,ingestionMetadata:file.metadata,
          lifecycleStatus:"STAGED" as const,scanStatus:"PENDING" as const,createdByUserId:null,
        })),skipDuplicates:true,
      });
      await verifyReservations(tx,input,files);
    },{isolationLevel:"Serializable"});

    const batchDeadline = Date.now() + 30_000;
    for (const file of files) {
      if (!await storeOrVerify(input.storage, file, batchDeadline)) return {kind:"RETRY"};
    }

    await prisma.$transaction(async tx=>{
      await recheck(tx);
      await verifyReservations(tx,input,files);
      const changed=await tx.communicationAttachment.updateMany({
        where:{tenantId,id:{in:files.map(file=>file.id)},sourceType:"INBOUND",lifecycleStatus:"STAGED",scanStatus:"PENDING"},
        data:{lifecycleStatus:"QUARANTINED"},
      });
      if(changed.count!==files.length)throw new ImportConflict("Reservation changed");
      const linked=await tx.communicationMessageAttachment.createMany({
        data:files.map((file,sortOrder)=>({tenantId,messageId:receipt.messageId,attachmentId:file.id,sortOrder})),
      });
      if(linked.count!==files.length)throw new ImportConflict("Incomplete linkage");
      await writeAuditRecord(tx,{
        tenantId,actorUserId:null,moduleKey:"communication",entityType:"CommunicationMessage",entityId:receipt.messageId,
        action:"RECORD_INBOUND_ATTACHMENTS_QUARANTINED",
        afterJson:{count:files.length,lifecycleStatus:"QUARANTINED",scanStatus:"PENDING"},
      });
    },{isolationLevel:"Serializable"});
    return {kind:"QUARANTINED",count:files.length};
  }catch(error){
    return {kind:error instanceof ImportConflict?"UNAVAILABLE":"RETRY"};
  }
}
