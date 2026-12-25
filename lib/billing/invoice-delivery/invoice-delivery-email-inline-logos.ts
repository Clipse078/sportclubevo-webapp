import type { MailAttachment } from "@/lib/email/mailer";
import { platformLogos } from "@/lib/email/platform-logos";

/** Content-IDs referenced from the invoice delivery HTML (`cid:…`). */
export const INVOICE_DELIVERY_EMAIL_SCE_LOGO_CID =
  "sportclubevo-invoice-email-logo@sportclubevo.com";
export const INVOICE_DELIVERY_EMAIL_TULIP_LOGO_CID =
  "tulip-digital-invoice-email-logo@tulip-digital.ch";

function loadSportClubEvoEmailLogoBytes(): Buffer {
  return platformLogos()[0].content;
}

function loadTulipDigitalEmailLogoBytes(): Buffer {
  return platformLogos()[1].content;
}

let cachedLogoAttachments: MailAttachment[] | null = null;

export function getInvoiceDeliveryEmailInlineLogoAttachments(): MailAttachment[] {
  if (cachedLogoAttachments) {
    return cachedLogoAttachments.map((attachment) => ({
      ...attachment,
      content: Buffer.from(attachment.content),
    }));
  }

  cachedLogoAttachments = [
    {
      filename: "sportclubevo-logo.png",
      content: loadSportClubEvoEmailLogoBytes(),
      contentType: "image/png",
      cid: INVOICE_DELIVERY_EMAIL_SCE_LOGO_CID,
      contentDisposition: "inline",
    },
    {
      filename: "tulip-digital-logo.png",
      content: loadTulipDigitalEmailLogoBytes(),
      contentType: "image/png",
      cid: INVOICE_DELIVERY_EMAIL_TULIP_LOGO_CID,
      contentDisposition: "inline",
    },
  ];

  return cachedLogoAttachments.map((attachment) => ({
    ...attachment,
    content: Buffer.from(attachment.content),
  }));
}

export function buildInvoiceDeliveryEmailAttachments(pdf: {
  filename: string;
  content: Buffer;
}): MailAttachment[] {
  return [
    ...getInvoiceDeliveryEmailInlineLogoAttachments(),
    {
      filename: pdf.filename,
      content: pdf.content,
      contentType: "application/pdf",
      contentDisposition: "attachment",
    },
  ];
}
