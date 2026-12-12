import { invoiceEmailBrand } from "./invoice-email-brand";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { logAction } from "@/lib/audit/log-action";
import { getInvoicePaymentInstruction } from "@/lib/billing/invoice-payment-instruction-service";
import {
  findInvoiceByKey,
  findInvoiceRecipientSnapshot,
} from "@/lib/billing/native-billing-commercial-repository";
import { findBillingCustomerById } from "@/lib/billing/native-billing-repository";
import {
  NATIVE_BILLING_AUDIT_ACTIONS,
  NATIVE_BILLING_AUDIT_MODULE,
} from "@/lib/billing/native-billing-audit";
import {
  NativeBillingConflictError,
  NativeBillingNotFoundError,
  NativeBillingValidationError,
} from "@/lib/billing/native-billing-types";
import {
  MailAttachmentPreflightError,
  MailConfigurationError,
} from "@/lib/email/mailer";
import { Prisma } from "@prisma/client";
import {
  BillingEmailDryRunFailureError,
  sendBillingEmail,
} from "./billing-email-transport";
import { isBillingDeliveryAcceptanceSimulateFailureAllowed } from "./billing-delivery-transport-mode";
import {
  buildInvoiceDeliveryEmailContent,
  resolveInvoiceDeliveryLocale,
} from "./invoice-delivery-email-template";
import {
  createInvoiceDeliverySendingAttempt,
  getNextAttemptNumber,
  hasInvoiceDeliveryInSending,
  listInvoiceDeliveriesForInvoiceId,
  markInvoiceDeliveryFailed,
  markInvoiceDeliverySent,
} from "./invoice-delivery-repository";
import type {
  SendNativeInvoiceEmailInput,
  SendNativeInvoiceEmailResult,
} from "./invoice-delivery-types";
import { buildInvoiceDeliveryEmailAttachments } from "./invoice-delivery-email-inline-logos";
import { buildInvoiceDeliveryBillingTransportPayload } from "./invoice-delivery-transport-payload";
import { buildInvoicePdfAttachmentFilename } from "./invoice-pdf-filename";
import { buildInvoiceDeliverySummary } from "./invoice-delivery-summary";
import { BillingSmtpConfigurationError } from "./billing-smtp-config";
import {
  assertRealInvoiceDeliveryTransportPermitted,
  assertRealInvoiceDeliveryTransportResult,
  BillingRealInvoiceDeliveryRejectedError,
} from "./billing-real-invoice-delivery-validation";
import { resolveBillingEmailIdentity } from "./resolve-billing-email-identity";
import { recordOutboundInvoiceEmailCommunication } from "@/lib/billing/billing-communication/billing-communication-service";
import { resolvePlatformInvoiceEmailBcc } from "./billing-invoice-email-policy";
import { assertInvoiceSwissQrDeliveryCompliance } from "@/lib/billing/swiss-qr-compliance/assert-invoice-swiss-qr-delivery-compliance";
import { SwissQrComplianceBlockedError } from "@/lib/billing/swiss-qr-compliance/swiss-qr-compliance-error";

const recipientEmailSchema = z.string().email();

export type ValidatedInvoiceDeliveryContext = {
  invoice: NonNullable<Awaited<ReturnType<typeof findInvoiceByKey>>> & {
    invoiceNumber: string;
  };
  recipientEmail: string;
};

export async function validateInvoiceForDelivery(
  invoiceKey: string,
): Promise<ValidatedInvoiceDeliveryContext> {
  const invoice = await findInvoiceByKey(invoiceKey);
  if (!invoice) {
    throw new NativeBillingNotFoundError("Rechnung nicht gefunden.");
  }
  if (invoice.status !== "FINALIZED") {
    throw new NativeBillingValidationError(
      "Nur finalisierte Rechnungen können per E-Mail versendet werden.",
    );
  }
  if (!invoice.invoiceNumber) {
    throw new NativeBillingValidationError("Rechnungsnummer fehlt.");
  }

  const recipient = await findInvoiceRecipientSnapshot(invoice.id);
  if (!recipient) {
    throw new NativeBillingValidationError("Rechnungsempfänger fehlt.");
  }

  const recipientEmail = recipient.invoiceEmail?.trim();
  if (!recipientEmail) {
    throw new NativeBillingValidationError(
      "Für den Rechnungsempfänger ist keine Rechnungs-E-Mail hinterlegt.",
    );
  }
  const parsedEmail = recipientEmailSchema.safeParse(recipientEmail);
  if (!parsedEmail.success) {
    throw new NativeBillingValidationError("Die Rechnungs-E-Mail ist ungültig.");
  }

  const paymentInstruction = await getInvoicePaymentInstruction(invoiceKey);
  if (!paymentInstruction) {
    throw new NativeBillingValidationError(
      "Zahlungsanweisung fehlt. Rechnung kann nicht versendet werden.",
    );
  }

  return {
    invoice: { ...invoice, invoiceNumber: invoice.invoiceNumber },
    recipientEmail: parsedEmail.data,
  };
}

async function assertSendAllowed(
  invoiceId: string,
  resend: boolean,
  attempts: Awaited<ReturnType<typeof listInvoiceDeliveriesForInvoiceId>>,
): Promise<void> {
  if (await hasInvoiceDeliveryInSending(invoiceId)) {
    throw new NativeBillingConflictError(
      "Ein Versand läuft bereits. Bitte warten Sie, bis der Vorgang abgeschlossen ist.",
    );
  }

  const summary = buildInvoiceDeliverySummary(attempts);
  if (summary.aggregateStatus === "SENDING") {
    throw new NativeBillingConflictError(
      "Ein Versand läuft bereits. Bitte warten Sie, bis der Vorgang abgeschlossen ist.",
    );
  }

  const hasSuccessfulSend = attempts.some((attempt) => attempt.status === "SENT");
  if (hasSuccessfulSend && !resend) {
    throw new NativeBillingConflictError(
      "Diese Rechnung wurde bereits versendet. Verwenden Sie «Erneut senden» für einen weiteren Versand.",
    );
  }
}

function mapDeliveryFailure(error: unknown): { code: string; message: string; userMessage: string } {
  if (error instanceof MailConfigurationError) {
    return {
      code: "MAIL_NOT_CONFIGURED",
      message: error.message,
      userMessage: "Der E-Mail-Versand ist derzeit nicht konfiguriert.",
    };
  }
  if (error instanceof BillingSmtpConfigurationError) {
    return {
      code: "MAIL_NOT_CONFIGURED",
      message: error.message,
      userMessage: "Der Rechnungs-E-Mail-Versand (SMTP) ist derzeit nicht konfiguriert.",
    };
  }
  if (error instanceof MailAttachmentPreflightError) {
    return {
      code: "ATTACHMENT_TOO_LARGE",
      message: error.message,
      userMessage: "Die Rechnungs-PDF überschreitet die zulässige Anhanggrösse.",
    };
  }
  if (error instanceof NativeBillingValidationError) {
    return {
      code: "VALIDATION",
      message: error.message,
      userMessage: error.message,
    };
  }
  if (error instanceof Error && error.message.includes("PDF")) {
    return {
      code: "PDF_GENERATION_FAILED",
      message: error.message,
      userMessage: "Die Rechnungs-PDF konnte nicht erstellt werden.",
    };
  }
  if (error instanceof SwissQrComplianceBlockedError) {
    return {
      code: error.code,
      message: error.message,
      userMessage: error.userMessage,
    };
  }
  if (error instanceof BillingEmailDryRunFailureError) {
    return {
      code: "PROVIDER_SIMULATED_FAILURE",
      message: error.message,
      userMessage: "Die Rechnung konnte nicht gesendet werden.",
    };
  }
  if (error instanceof BillingRealInvoiceDeliveryRejectedError) {
    const userMessage =
      error.code === "DELIVERY_TRANSPORT_NOT_LIVE" ||
      error.code === "DELIVERY_DRY_RUN"
        ? "Der Rechnungsversand ist in dieser Umgebung nicht für den echten Versand freigeschaltet. Bitte wenden Sie sich an den SportClubEvo-Support."
        : "Die Rechnung konnte nicht gesendet werden: Der E-Mail-Anbieter hat den Empfänger nicht akzeptiert.";
    return {
      code: error.code,
      message: error.message,
      userMessage,
    };
  }
  return {
    code: "PROVIDER_ERROR",
    message: error instanceof Error ? error.message : "Unknown delivery error",
    userMessage: "Die Rechnung konnte nicht gesendet werden.",
  };
}

export async function generateInvoiceAttachment(
  invoiceKey: string,
  invoiceNumber: string,
): Promise<{ filename: string; content: Buffer }> {
  const { generateNativeInvoicePdfBytes } = await import("@/lib/billing/invoice-pdf-service");
  const pdfBytes = await generateNativeInvoicePdfBytes(invoiceKey);
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    throw new NativeBillingValidationError("Die Rechnungs-PDF ist leer.");
  }
  const filename = buildInvoicePdfAttachmentFilename(invoiceNumber);
  return {
    filename,
    content: Buffer.from(pdfBytes),
  };
}

export async function sendNativeInvoiceEmail(
  input: SendNativeInvoiceEmailInput,
): Promise<SendNativeInvoiceEmailResult> {
  if (
    input.simulateFailure &&
    !isBillingDeliveryAcceptanceSimulateFailureAllowed()
  ) {
    throw new NativeBillingValidationError(
      "Simulierter Versandfehler ist in dieser Umgebung nicht verfügbar.",
    );
  }

  const context = await validateInvoiceForDelivery(input.invoiceKey);
  await assertInvoiceSwissQrDeliveryCompliance(input.invoiceKey);
  const acceptanceSimulatedFailure =
    input.simulateFailure === true &&
    isBillingDeliveryAcceptanceSimulateFailureAllowed();
  if (!acceptanceSimulatedFailure) {
    try {
      assertRealInvoiceDeliveryTransportPermitted();
    } catch (error) {
      if (error instanceof BillingRealInvoiceDeliveryRejectedError) {
        const failure = mapDeliveryFailure(error);
        throw new NativeBillingValidationError(failure.userMessage);
      }
      throw error;
    }
  }
  const attempts = await listInvoiceDeliveriesForInvoiceId(context.invoice.id);
  await assertSendAllowed(context.invoice.id, input.resend, attempts);

  const attemptNumber = await getNextAttemptNumber(context.invoice.id);
  const deliveryKey = randomUUID();

  let delivery;
  try {
    delivery = await createInvoiceDeliverySendingAttempt({
      key: deliveryKey,
      invoiceId: context.invoice.id,
      recipientEmail: context.recipientEmail,
      attemptNumber,
      createdByUserId: input.actorUserId,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new NativeBillingConflictError(
        "Ein Versand läuft bereits. Bitte warten Sie, bis der Vorgang abgeschlossen ist.",
      );
    }
    throw error;
  }

  const isResend = attempts.some((attempt) => attempt.status === "SENT");
  const startedAction = isResend
    ? NATIVE_BILLING_AUDIT_ACTIONS.INVOICE_DELIVERY_RESENT
    : NATIVE_BILLING_AUDIT_ACTIONS.INVOICE_DELIVERY_STARTED;

  void logAction({
    actorUserId: input.actorUserId,
    moduleKey: NATIVE_BILLING_AUDIT_MODULE,
    entityType: "Invoice",
    entityId: context.invoice.id,
    action: startedAction,
    afterJson: {
      invoiceId: context.invoice.id,
      invoiceNumber: context.invoice.invoiceNumber,
      deliveryId: delivery.id,
      deliveryKey: delivery.key,
      recipientEmail: context.recipientEmail,
      attemptNumber,
    },
  });

  try {
    const customer = await findBillingCustomerById(context.invoice.billingCustomerId);
    const locale = resolveInvoiceDeliveryLocale(customer?.defaultLanguage);
    const emailContent = buildInvoiceDeliveryEmailContent({
      brand: await invoiceEmailBrand(context.invoice.billingCustomerId),
      locale,
      invoiceNumber: context.invoice.invoiceNumber,
      grossTotalMinor: context.invoice.grossTotalMinor,
      currency: context.invoice.currency,
      dueDate: context.invoice.dueDate,
    });

    const attachment = await generateInvoiceAttachment(
      input.invoiceKey,
      context.invoice.invoiceNumber,
    );

    const identity = await resolveBillingEmailIdentity();

    const transportResult = await sendBillingEmail(
      buildInvoiceDeliveryBillingTransportPayload({
        deliveryIntent: "normal",
        from: identity.from,
        to: context.recipientEmail,
        replyTo: identity.replyTo,
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
        attachments: buildInvoiceDeliveryEmailAttachments(attachment),
        idempotencyKey: `invoice-delivery:${delivery.key}`,
        simulateFailure: input.simulateFailure === true,
      }),
    );

    assertRealInvoiceDeliveryTransportResult(transportResult, context.recipientEmail);

    const sent = await markInvoiceDeliverySent({
      deliveryId: delivery.id,
      provider: transportResult.provider,
      providerMessageId: transportResult.messageId,
      subjectSnapshot: emailContent.subject,
      fromAddressSnapshot: transportResult.from,
      replyToSnapshot: identity.replyTo ?? null,
      attachmentFilename: attachment.filename,
    });

    if (sent.sentAt) {
      const platformBcc = resolvePlatformInvoiceEmailBcc("normal");
      try {
        await recordOutboundInvoiceEmailCommunication({
          invoice: {
            id: context.invoice.id,
            billingCustomerId: context.invoice.billingCustomerId,
            billingContractId: context.invoice.billingContractId,
          },
          delivery: {
            id: sent.id,
            recipientEmail: context.recipientEmail,
            sentAt: sent.sentAt,
          },
          email: {
            subject: emailContent.subject,
            textBody: emailContent.text,
            fromAddress: transportResult.from,
            bccAddresses: platformBcc ? [platformBcc] : [],
          },
          transport: {
            provider: transportResult.provider,
            providerMessageId: transportResult.messageId,
          },
        });
      } catch (communicationError) {
        void logAction({
          actorUserId: input.actorUserId,
          moduleKey: NATIVE_BILLING_AUDIT_MODULE,
          entityType: "Invoice",
          entityId: context.invoice.id,
          action: NATIVE_BILLING_AUDIT_ACTIONS.BILLING_COMMUNICATION_RECORD_FAILED,
          afterJson: {
            invoiceId: context.invoice.id,
            deliveryId: sent.id,
            errorMessage:
              communicationError instanceof Error
                ? communicationError.message
                : "Billing communication persistence failed",
          },
        });
      }
    }

    void logAction({
      actorUserId: input.actorUserId,
      moduleKey: NATIVE_BILLING_AUDIT_MODULE,
      entityType: "Invoice",
      entityId: context.invoice.id,
      action: NATIVE_BILLING_AUDIT_ACTIONS.INVOICE_DELIVERY_SENT,
      afterJson: {
        invoiceId: context.invoice.id,
        invoiceNumber: context.invoice.invoiceNumber,
        deliveryId: sent.id,
        deliveryKey: sent.key,
        recipientEmail: context.recipientEmail,
        provider: transportResult.provider,
        providerMessageId: transportResult.messageId,
        attemptNumber,
      },
    });

    const summary = buildInvoiceDeliverySummary(
      await listInvoiceDeliveriesForInvoiceId(context.invoice.id),
    );

    return { delivery: sent, aggregateStatus: summary.aggregateStatus };
  } catch (error) {
    const failure = mapDeliveryFailure(error);
    const failed = await markInvoiceDeliveryFailed({
      deliveryId: delivery.id,
      errorCode: failure.code,
      errorMessage: failure.userMessage,
    });

    void logAction({
      actorUserId: input.actorUserId,
      moduleKey: NATIVE_BILLING_AUDIT_MODULE,
      entityType: "Invoice",
      entityId: context.invoice.id,
      action: NATIVE_BILLING_AUDIT_ACTIONS.INVOICE_DELIVERY_FAILED,
      afterJson: {
        invoiceId: context.invoice.id,
        invoiceNumber: context.invoice.invoiceNumber,
        deliveryId: failed.id,
        deliveryKey: failed.key,
        recipientEmail: context.recipientEmail,
        attemptNumber,
        errorCode: failure.code,
      },
    });

    if (error instanceof NativeBillingValidationError || error instanceof NativeBillingConflictError) {
      throw error;
    }

    throw new NativeBillingValidationError(failure.userMessage);
  }
}
