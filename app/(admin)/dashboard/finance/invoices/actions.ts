"use server";

import {
  catalog,
  type Tariff,
  type Reviewed,
} from "@/lib/finance/invoicing/pricing";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { resolveTenantEmailSender } from "@/lib/communication/email-sender-service";
import { tenantMessageHtml } from "@/lib/email/load-email-brand";
import { sendOutboundEmail } from "@/lib/email/outbound-email-transport";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { InvoiceError, issue, operate } from "@/lib/finance/invoicing/service";
import {
  issuerSchema,
  type Issuer,
  type Terms,
  type Debtor,
  type Operation,
} from "@/lib/finance/invoicing/model";

type Command =
  | { kind: "profile"; issuer: Issuer }
  | { kind: "tariffs"; rules: Tariff[]; previous: Tariff[] }
  | {
      kind: "issue";
      pricing: Reviewed;
      issuer: Issuer;
      terms: Terms;
      debtors: Debtor[];
    }
  | { kind: "operate"; id: string; action: Operation };

export async function runInvoiceCommand(tenantId: string, command: Command) {
  const { ctx } = await invoiceContext();
  if (ctx.tenantId !== tenantId)
    return { error: "Verein gewechselt. Seite neu laden." };
  try {
    if (command.kind === "tariffs") {
      const tariffs = catalog.parse(command.rules);
      const updated = await prisma.clubInvoiceProfile.updateMany({
        where: {
          tenantId,
          tariffs: { equals: catalog.parse(command.previous) },
        },
        data: { tariffs, updatedBy: ctx.userId },
      });
      if (!updated.count)
        throw new InvoiceError(
          "Vereinsdaten fehlen oder Tarife wurden geändert. Bitte neu laden.",
        );
      return { count: updated.count };
    }
    if (command.kind === "profile") {
      const issuer = issuerSchema.parse(command.issuer);
      const values = { issuer, updatedBy: ctx.userId };
      await prisma.clubInvoiceProfile.upsert({
        where: { tenantId },
        create: { tenantId, ...values },
        update: values,
      });
      return { count: 1 };
    }
    if (command.kind === "issue" && command.pricing)
      return { count: (await issue(prisma, ctx, command)).length };
    if (command.kind !== "operate") throw new InvoiceError("Aktion unbekannt.");
    const action = z
      .enum(["send", "remind", "paid", "void"])
      .parse(command.action);
    const id = z.string().uuid().parse(command.id);
    const sender =
      action === "send" || action === "remind"
        ? await resolveTenantEmailSender(tenantId)
        : null;
    await operate(prisma, ctx, id, action, async (payload) =>
      sendOutboundEmail({
        ...payload,
        from: sender?.formattedFrom,
        html: await tenantMessageHtml(tenantId, payload.html),
      }),
    );
    return { count: 1 };
  } catch (error) {
    return {
      error:
        error instanceof InvoiceError
          ? error.message
          : error instanceof z.ZodError
            ? "Eingaben prüfen: " + error.issues[0].path.join(" · ")
            : "Aktion nicht bestätigt. Verlauf prüfen und Seite neu laden.",
    };
  }
}
