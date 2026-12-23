import { createHmac, timingSafeEqual } from "node:crypto";
import type { Snapshot } from "@/lib/finance/invoicing/model";

export const PREVIEW_TTL_MS = 15 * 60_000;
export type PreviewBinding = { tenantId: string; userId: string; requestId: string; workflowVersion: number; day: string; sourceFingerprint: string; snapshot: Snapshot };
function sign(binding:PreviewBinding, expires:number, secret:string) {
  return createHmac("sha256",secret).update("sce-sponsor-invoice-preview-v1\n").update(JSON.stringify({binding,expires})).digest("hex");
}
export function makeInvoicePreviewToken(binding:PreviewBinding,secret:string,now=Date.now()) {
  if(!secret)throw new Error("Vorschau nicht konfiguriert.");
  const expires=now+PREVIEW_TTL_MS;
  return expires+"."+sign(binding,expires,secret);
}
export function verifyInvoicePreviewToken(binding:PreviewBinding,token:string,secret:string,now=Date.now()) {
  if (!secret || !/^\d{13}\.[a-f0-9]{64}$/.test(token)) return false;
  const [expiry,signature]=token.split(".");
  const expires=Number(expiry);
  if(expires<now||expires>now+PREVIEW_TTL_MS)return false;
  return timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(sign(binding,expires,secret),"hex"));
}
