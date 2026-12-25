import type { MailAttachment } from "./mailer";
import { platformLogos } from "./platform-logos";
import { copperFooter } from "./templates/copper-light";

// Keep raw text, reviewed sponsor content and already composed invoice MIME unchanged.
export function copperDelivery<T extends {html?:string;attachments?:MailAttachment[]}>(message:T):T {
  const html=message.html;
  if (!html || html.includes("cid:sce-v2@sportclubevo.com") ||
      html.includes("cid:sportclubevo-invoice-email-logo@sportclubevo.com")) return message;
  const files=message.attachments??[];
  const logos=platformLogos();
  if (files.some(file=>logos.some(logo=>logo.cid===file.cid))) throw new Error("Reserved platform content ID");
  const branded=html.replace(/src="https?:\/\/[^"<>\s]+\/images\/branding\/sportclubevo_logo\.png"/gi,'src="cid:sce-v2@sportclubevo.com"');
  const end=branded.toLowerCase().lastIndexOf("</body>");
  const formatted=end<0 ? branded+copperFooter : branded.slice(0,end)+copperFooter+branded.slice(end);
  return {...message,html:formatted,attachments:[...files,...logos]};
}
