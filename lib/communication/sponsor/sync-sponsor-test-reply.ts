import "server-only";
import { prisma } from "@/lib/db/prisma";
import { sponsorDeliveryConfig } from "./sponsor-delivery-config";
import { normalizeRecipientReplyMailbox } from "../recipient-reply-address";
import { resolveRecipientReplyThread } from "../recipient-reply-capability";
import { communicationAttachmentStorage } from "../attachment-storage";
import { pollSponsorReply } from "../providers/resend/record-reply-processing";

// Disabled unless the deployment explicitly selects a single outbound provider receipt.
// Only the server supplies IDs. Never list the account inbox or accept client addresses.
export async function syncSponsorTestReply(): Promise<string> {
  const scope = process.env.SCE_SPONSOR_INBOUND_SCOPE;
  if (scope) {
    if (process.env.VERCEL_ENV !== "production") return "IGNORED";
    const { tenant, sponsor, email, receipts } = JSON.parse(scope);
    if (![tenant,sponsor].every(v=>typeof v==="string" && /^[a-z0-9]{20,40}$/.test(v)) ||
        typeof email !== "string" || !email || normalizeRecipientReplyMailbox(email)!==email ||
        !Array.isArray(receipts) || !receipts.length || receipts.length>3 ||
        !receipts.every(id=>typeof id==="string" && /^[a-f0-9-]{36}$/.test(id)) ||
        new Set(receipts).size!==receipts.length) return "IGNORED";
    const statuses:string[]=[];
    for (const id of receipts) {
      statuses.push(await syncOne(id,tenant,email,sponsor));
    }
    return statuses.join(",");
  }
  return syncOne(process.env.SCE_SPONSOR_SYNC_OUTBOUND_ID,process.env.SCE_SPONSOR_DELIVERY_TENANT,
    normalizeRecipientReplyMailbox(process.env.SCE_SPONSOR_TEST_RECIPIENT??""));
}

async function syncOne(providerMessageId:string|undefined,tenantId:string|undefined,sender:string|null|undefined,sponsor?:string) {
  const key=process.env.RESEND_RECEIVING_API_KEY?.trim();
  if (!providerMessageId || !/^[0-9a-f-]{36}$/i.test(providerMessageId) || !key ||
      !tenantId || tenantId.includes(",") || !sender) return "IGNORED";
  const config=sponsor ? {scanner:null} : sponsorDeliveryConfig(tenantId);
  if (!config) return "IGNORED";
  const rows=await prisma.communicationMessage.findMany({
    where:{providerMessageId,tenantId,provider:"resend",direction:"OUTBOUND",channel:"EMAIL",
      status:{in:["SENT","DELIVERED"]},thread:{targetType:"SPONSOR_ORGANISATION",tenantId,...(sponsor ? {targetId:sponsor} : {})}},
    select:{replyToAddress:true,sentAt:true,threadId:true},take:2,
  });
  const [outbound]=rows;
  if(rows.length!==1 || !outbound?.replyToAddress || !outbound.sentAt) return "IGNORED";
  const address=outbound.replyToAddress;
  const thread=await resolveRecipientReplyThread({provider:"resend",address,fromAddress:sender});
  if(thread?.tenantId!==tenantId || thread.id!==outbound.threadId) return "IGNORED";
  return pollSponsorReply({address,sender,tenantId,sentAt:outbound.sentAt},{
    textOnly:config.scanner===null,scanner:config.scanner??undefined,storage:communicationAttachmentStorage,
    download:(url,init)=>fetch(url,init),
    listReceivedAttachments:async id=>{
      const response=await fetch("https://api.resend.com/emails/receiving/"+encodeURIComponent(id)+"/attachments",{
        headers:{Authorization:"Bearer "+key},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000),
      });
      if(!response.ok) throw new Error("Attachment lookup unavailable");
      return response.json();
    },
  });
}
