import { createHmac } from "node:crypto";
import { expect,it } from "vitest";
import {verifyResendWebhookPayload} from "@/lib/communication/providers/resend/webhook-verification";
import {parseVerifiedRecordSentEvent} from "@/lib/communication/providers/resend/record-delivery-receipt";

it("real Standard Webhooks signature binds the signed attempt and rejects payload tampering",()=>{
  const testKey=Buffer.alloc(32,7);
  const webhookSecret="whsec_"+testKey.toString("base64");
  const timestamp=String(Math.floor(Date.now()/1000));
  const id="msg_synthetic";
  const rawPayload=JSON.stringify({type:"email.sent",created_at:new Date().toISOString(),data:{
    email_id:"synthetic-provider",message_id:"<synthetic@fake.example>",
    from:"Club <club@example.com>",to:["sponsor@example.com"],subject:"Test",
    tags:{sce_record_attempt:"record-delivery-"+"a".repeat(64)+"-00"},
  }});
  const sign=(body:string,time:string)=>"v1,"+createHmac("sha256",testKey).update(id+"."+time+"."+body).digest("base64");
  const headers=new Headers({"svix-id":id,"svix-timestamp":timestamp,"svix-signature":sign(rawPayload,timestamp)});
  const verified=verifyResendWebhookPayload({rawPayload,headers,webhookSecret});
  expect(parseVerifiedRecordSentEvent(verified)?.providerMessageId).toBe("synthetic-provider");
  expect(()=>verifyResendWebhookPayload({rawPayload:rawPayload.replace("sponsor@example.com","other@example.com"),headers,webhookSecret})).toThrow();
  const oldTime=String(Number(timestamp)-3600);
  const stale=new Headers({"svix-id":id,"svix-timestamp":oldTime,"svix-signature":sign(rawPayload,oldTime)});
  expect(()=>verifyResendWebhookPayload({rawPayload,headers:stale,webhookSecret})).toThrow();
});
