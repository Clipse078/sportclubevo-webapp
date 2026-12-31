import { copperDelivery } from "@/lib/email/copper-delivery";
import nodemailer from "sce-billing-nodemailer";
import { mapMailAttachmentsForNodemailer } from "./nodemailer-mail-attachments";
import {
  BillingSmtpConfigurationError,
  requireBillingSmtpConfig,
  type BillingSmtpConfig,
} from "./billing-smtp-config";

export type InfomaniakSmtpSendPayload = {
  from: string;
  to: string;
  cc?: string;
  replyTo?: string;
  bcc?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: import("@/lib/email/mailer").MailAttachment[];
  inReplyTo?: string;
  references?: string;
};

export type InfomaniakSmtpSendResult = {
  provider: "infomaniak-smtp";
  messageId: string;
  from: string;
  acceptedRecipients: string[];
  rejectedRecipients: string[];
};

function createTransport(config: BillingSmtpConfig) {
  const secure = config.encryption === "TLS";
  return nodemailer.createTransport({
    disableFileAccess: true,
    disableUrlAccess: true,
    host: config.host,
    port: config.port,
    secure,
    requireTLS: config.encryption === "STARTTLS",
    auth: {
      user: config.user,
      pass: config.password,
    },
    tls: {
      minVersion: "TLSv1.2",
    },
  });
}

function sanitizeSmtpError(error: unknown): string {
  if (error instanceof Error) {
    const message = error.message.replace(
      /(auth|password|credential)[^\n]*/gi,
      "[redacted]",
    );
    return message.slice(0, 500);
  }
  return "Infomaniak SMTP delivery failed.";
}

export async function sendInfomaniakBillingEmail(
  payload: InfomaniakSmtpSendPayload,
): Promise<InfomaniakSmtpSendResult> {
  let config: BillingSmtpConfig;
  try {
    config = requireBillingSmtpConfig();
  } catch (error) {
    if (error instanceof BillingSmtpConfigurationError) {
      throw error;
    }
    throw new BillingSmtpConfigurationError("Billing SMTP configuration is invalid.");
  }

  const transport = createTransport(config);

  try {
    const decorated = copperDelivery(payload);
    const info = await transport.sendMail({
      disableFileAccess: true,
      disableUrlAccess: true,
      from: payload.from,
      to: payload.to,
      cc: payload.cc,
      replyTo: payload.replyTo,
      bcc: payload.bcc,
      subject: payload.subject,
      html: decorated.html,
      text: payload.text,
      attachments: mapMailAttachmentsForNodemailer(decorated.attachments),
      inReplyTo: payload.inReplyTo,
      references: payload.references,
    });

    const messageId =
      typeof info.messageId === "string" && info.messageId.trim()
        ? info.messageId.trim()
        : `infomaniak-smtp-${Date.now()}`;

    const acceptedRecipients = Array.isArray(info.accepted)
      ? info.accepted.map((entry) => String(entry))
      : [];
    const rejectedRecipients = Array.isArray(info.rejected)
      ? info.rejected.map((entry) => String(entry))
      : [];

    if (rejectedRecipients.length > 0) {
      throw new Error("Infomaniak SMTP rejected one or more recipients.");
    }
    if (
      acceptedRecipients.length > 0 &&
      !acceptedRecipients.some(
        (entry) => entry.toLowerCase() === payload.to.trim().toLowerCase(),
      )
    ) {
      throw new Error("Infomaniak SMTP did not accept the intended recipient.");
    }

    return {
      provider: "infomaniak-smtp",
      messageId,
      from: payload.from,
      acceptedRecipients,
      rejectedRecipients,
    };
  } catch (error) {
    throw new Error(sanitizeSmtpError(error));
  } finally {
    transport.close();
  }
}
