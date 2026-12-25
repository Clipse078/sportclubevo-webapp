import "server-only";
import { containsReplyRoute } from "./record-route-privacy";
import { normalizeRecipientReplyMailbox } from "./recipient-reply-address";
import type { Prisma } from "@prisma/client";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { resolveTenantEmailSender } from "@/lib/communication/email-sender-service";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";

import { moduleIdentity } from "./platform-module-identity";

export function usesSponsorPlatformSender(tenantId:string) {
  return !!tenantId && process.env.SCE_SPONSOR_PLATFORM_TENANT?.split(",").includes(tenantId) === true &&
    process.env.SCE_SPONSOR_DELIVERY_TENANT?.split(",").includes(tenantId) === true &&
    /^[^<>\r\n]+<[^<>\s@]+@mail\.sportclubevo\.com>$/.test(process.env.EMAIL_FROM?.trim() ?? "") &&
    process.env.SCE_SPONSOR_DELIVERY_ENV === process.env.VERCEL_ENV &&
    ["preview","production"].includes(process.env.VERCEL_ENV ?? "") &&
    (process.env.VERCEL_ENV !== "preview" || !!process.env.SCE_SPONSOR_TEST_RECIPIENT?.trim());
}

type VerifiedRecordSender = {
  moduleRevision?: string;
  senderIdentityId: string;
  formattedFrom: string;
  displayName: string;
  emailAddress: string;
};

/**
 * Record-message pilot uses a verified club identity, not a linked personal
 * mailbox or an implicit platform fallback. Provider authorization is resolved
 * outside the DB transaction; no provider requests inside a mutation.
 */
export async function resolveVerifiedRecordSender(tenantId: string): Promise<VerifiedRecordSender> {
  const scoped = process.env.SCE_SPONSOR_DELIVERY_TENANT?.split(",").includes(tenantId);
  let identity;
  if (scoped) {
    const {prisma}=await import("@/lib/db/prisma");
    const {checkModuleSender}=await import("./module-sender");
    const tenant=await prisma.tenant.findFirst({
      where:{id:tenantId,status:"ACTIVE"},
      select:{id:true,key:true,name:true,moduleSenders:{where:{moduleKey:"sponsoring"},take:1}}
    });
    if (!tenant) throw new CommunicationServiceError("SEND_FORBIDDEN","Verein nicht verfügbar.");
    const row=tenant.moduleSenders[0];
    if (!row && usesSponsorPlatformSender(tenantId)) {
      const {getSenderDomainAuthorization} = await import("@/lib/email/mailer");
      const alias=moduleIdentity(tenant,"sponsoring");
      const authorization = alias ? await getSenderDomainAuthorization(alias.emailAddress) : "INVALID_ALIAS";
      if (!alias || containsReplyRoute(alias.formattedFrom) ||
          normalizeRecipientReplyMailbox(alias.formattedFrom)!==alias.emailAddress ||
          authorization !== "VERIFIED") {
        if(process.env.VERCEL_ENV==="preview") console.warn("SCE sponsor sender check",authorization);
        throw new CommunicationServiceError("SEND_FORBIDDEN","Plattformabsender nicht bestätigt.");
      }
      return alias;
    }
    if (!row?.enabled || await checkModuleSender(row)!=="READY") {
      throw new CommunicationServiceError("SEND_FORBIDDEN","Bitte den Sponsoring-Absender unter Kommunikation prüfen.");
    }
    identity={...row,providerStatus:"VERIFIED",source:"TENANT",senderIdentityId:row.revision,
      formattedFrom:row.displayName+" <"+row.emailAddress+">"};
  }
  const sender = identity ?? await resolveTenantEmailSender(tenantId);
  if (sender.providerStatus !== "VERIFIED" || sender.source !== "TENANT" ||
      !sender.senderIdentityId || !sender.displayName ||
      /[\p{Cc}\p{Cf}<>"\\]/u.test(sender.displayName) ||
      !sender.emailAddress || normalizeCommunicationRecipientEmail(sender.emailAddress) !== sender.emailAddress ||
      sender.formattedFrom !== `${sender.displayName} <${sender.emailAddress}>` ||
      containsReplyRoute(sender.formattedFrom) || normalizeRecipientReplyMailbox(sender.formattedFrom) !== sender.emailAddress) {
    throw new CommunicationServiceError("SEND_FORBIDDEN", "Für Nachrichten ist ein verifizierter Vereinsabsender erforderlich.");
  }
  return {
    ...(identity?{moduleRevision:identity.revision}:{}),
    senderIdentityId: sender.senderIdentityId, formattedFrom: sender.formattedFrom,
    displayName: sender.displayName, emailAddress: sender.emailAddress,
  };
}

/**
 * Match the exact currently active tenant-wide default within the reservation
 * or claim transaction. The review-time verified sender is server-owned;
 * changed identities, archive, ambiguous defaults and fallback fail closed.
 * The shared mailer independently verifies provider authorization on send.
 */
export async function isCurrentRecordSender(
  db: Pick<Prisma.TransactionClient, "tenantCommunicationSenderIdentity">,
  tenantId: string,
  sender: VerifiedRecordSender,
): Promise<boolean> {
  if (sender.senderIdentityId.startsWith("sce-module-")) {
    if (!usesSponsorPlatformSender(tenantId) || sender.moduleRevision) return false;
    const tenant = await (db as Prisma.TransactionClient).tenant.findFirst({
      where:{id:tenantId,status:"ACTIVE",moduleSenders:{none:{moduleKey:"sponsoring"}}},
      select:{id:true,key:true,name:true}
    });
    const alias = tenant && moduleIdentity(tenant,"sponsoring");
    return !!alias && alias.senderIdentityId===sender.senderIdentityId &&
      alias.displayName===sender.displayName && alias.emailAddress===sender.emailAddress &&
      alias.formattedFrom===sender.formattedFrom;
  }
  if (sender.moduleRevision) {
    const tx=db as Prisma.TransactionClient;
    const row=await tx.tenantModuleSender.findFirst({where:{tenantId,moduleKey:"sponsoring",enabled:true,
      revision:sender.moduleRevision,displayName:sender.displayName,emailAddress:sender.emailAddress}});
    return !!row && row.revision===sender.senderIdentityId &&
      sender.formattedFrom===row.displayName+" <"+row.emailAddress+">";
  }
  const rows = await db.tenantCommunicationSenderIdentity.findMany({
    where: { tenantId, status: "ACTIVE", isDefault: true },
    take: 2,
    select: { id: true, tenantId: true, scopeKind: true, displayName: true, emailAddress: true },
  });
  if (rows.length !== 1) return false;
  const row = rows[0]!;
  return row.tenantId === tenantId && row.scopeKind === "TENANT_WIDE" &&
    row.id === sender.senderIdentityId && row.displayName === sender.displayName &&
    row.emailAddress === sender.emailAddress &&
    sender.formattedFrom === `${row.displayName} <${row.emailAddress}>`;
}
