import { documentContent } from "./document-content";
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { scanBytes,validScannerId,type RecordByteScanner } from "@/lib/communication/record-attachment-scanner";
import { writePrivateDocumentChange } from "./document-change";
import { MAX_SPONSOR_PDF_BYTES } from "./private-document-form";
import { currentDocumentGrant, documentAccess } from "./document-access";

// Trusted server integration only. Never accept a verdict, service destination
// or scanner identity from an upload, form action or browser callback.
export async function scanPendingSponsorDocument(
  sponsor:string, documentId:string, scanner:RecordByteScanner|null, expectedProvider:string
) {
  if(!scanner || !validScannerId(expectedProvider) || scanner.providerId!==expectedProvider)return "unavailable";
  const access=await documentAccess();
  if(!access)return "unavailable";
  const tenant=access.tenant.id;
  const [file]=await prisma.$queryRaw<{payload:Uint8Array;digest:string}[]>`
    SELECT d.payload,d.digest FROM "SponsorPrivateDocument" d
    JOIN "SponsorOrganisation" s ON s.id=d.sponsor AND s."tenantId"=d.tenant
    WHERE d.tenant=${tenant} AND d.sponsor=${sponsor} AND d.id=${documentId}
      AND s.status='ACTIVE' AND d.archived IS NULL AND d.scan='PENDING' AND octet_length(d.payload) BETWEEN 8 AND 3145728`;
  if(!file || file.payload.byteLength<8 || file.payload.byteLength>MAX_SPONSOR_PDF_BYTES || !await currentDocumentGrant(tenant,access.userId))return "unavailable";
  let result;
  try {
    const format=await documentContent(file.payload);
    if(!format)return "unavailable";
    result=await scanBytes(scanner,expectedProvider,file.payload,format.mime,file.digest);
  } catch {
    return "pending";
  }
  if(result!=="CLEAN" && result!=="INFECTED" && result!=="UNSCANNABLE")return "pending";
  const state=result==="CLEAN"?"CLEAN":"REJECTED";
  // Re-check scope and the exact payload after the asynchronous inspection.
  // A remote check may outlive an administrator's grant. Bypass only
  // the React request memo, never the membership and role query.
  try {
    const changed=await writePrivateDocumentChange(tenant,access.userId,documentId,state==="CLEAN"?"scan_clean":"scan_rejected",tx=>tx.$executeRaw`
      UPDATE "SponsorPrivateDocument" d SET scan=${state},"scannedDigest"=${file.digest}
      FROM "SponsorOrganisation" s
      WHERE d.tenant=${tenant} AND d.sponsor=${sponsor} AND d.id=${documentId}
        AND s.id=d.sponsor AND s."tenantId"=d.tenant AND s.status='ACTIVE'
        AND d.archived IS NULL AND d.scan='PENDING' AND d.digest=${file.digest} AND d.payload=${file.payload}`);
    return changed==="changed"?state:"unavailable";
  } catch {
    // Retry with fresh evidence; never return clearance for a failed commit.
    return "pending";
  }
}
