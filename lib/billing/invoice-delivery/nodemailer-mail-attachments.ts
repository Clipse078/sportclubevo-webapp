import type { MailAttachment } from "@/lib/email/mailer";

/** Maps shared billing attachments to Nodemailer attachment options (CID + disposition preserved). */
export function mapMailAttachmentsForNodemailer(attachments: MailAttachment[] | undefined) {
  return attachments?.map((attachment) => {
    // Billing has a buffer-only attachment contract. Never delegate reads or fetches to SMTP.
    if (!Buffer.isBuffer(attachment.content)) {
      throw new Error("Billing attachment content must be a Buffer");
    }
    return {
      filename: attachment.filename,
      content: attachment.content,
      contentType: attachment.contentType,
      cid: attachment.cid,
      contentDisposition:
        attachment.contentDisposition ?? (attachment.cid ? "inline" : "attachment"),
    };
  });
}
