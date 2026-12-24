import { sponsorDeliveryConfig } from "@/lib/communication/sponsor/sponsor-delivery-config";
import { processRecordReplyFromResend } from "@/lib/communication/providers/resend/record-reply-processing";
import { communicationAttachmentStorage } from "@/lib/communication/attachment-storage";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const tenant = process.env.SCE_SPONSOR_DELIVERY_TENANT;
  const config = tenant && sponsorDeliveryConfig(tenant);
  const webhookSecret = process.env.SCE_SPONSOR_REPLY_WEBHOOK_SECRET;
  const key = process.env.RESEND_RECEIVING_API_KEY;
  if (!tenant || !config || !webhookSecret || !key ||
      !isExternalSideEffectConfigured("inbound-email",["RESEND_RECEIVING_API_KEY","EMAIL_INBOUND_DOMAIN"])) {
    return new Response(null,{status:503});
  }
  if (!request.body || Number(request.headers.get("content-length"))>100000) return new Response(null,{status:413});
  try {
    const reader=request.body.getReader();
    const parts:Buffer[]=[];
    let size=0;
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if(size>100000){await reader.cancel();return new Response(null,{status:413});}
      parts.push(Buffer.from(value));
    }
    const status=await processRecordReplyFromResend({
      rawPayload:Buffer.concat(parts).toString("utf8"),headers:request.headers,webhookSecret,expectedTenantId:tenant,
    },{
      scanner:config.scanner,storage:communicationAttachmentStorage,
      download:(url,init)=>fetch(url,init),
      listReceivedAttachments:async id=>{
        const result=await fetch("https://api.resend.com/emails/receiving/"+encodeURIComponent(id)+"/attachments",{
          headers:{Authorization:"Bearer "+key},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000),
        });
        if(!result.ok) throw new Error("Attachment lookup unavailable");
        return result.json();
      },
    });
    if(status==="RETRY" || status==="SCAN_PENDING") return new Response(null,{status:503});
    if(status==="REVIEW_REQUIRED" || status==="BLOCKED") console.warn("Sponsor reply requires review",status);
    return new Response(null,{status:204});
  } catch { return new Response(null,{status:503}); }
}
