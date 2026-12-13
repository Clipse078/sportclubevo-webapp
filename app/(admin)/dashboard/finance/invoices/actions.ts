"use server";
import { controlRun, queueRun, listRuns } from "@/lib/finance/invoicing/runs";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";

import {
  catalog,
  type Product,
  type Tariff,
  type Reviewed,
} from "@/lib/finance/invoicing/pricing";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { resolveTenantEmailSender } from "@/lib/communication/email-sender-service";
import { tenantMessageHtml } from "@/lib/email/load-email-brand";
import { sendOutboundEmail } from "@/lib/email/outbound-email-transport";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { invoiceAppearance } from "@/lib/finance/invoicing/appearance";
import {
  InvoiceError,
  issue,
  operate,
  saveProducts,
  saveIssuer,
} from "@/lib/finance/invoicing/service";
import {
  type Issuer,
  type Terms,
  type Debtor,
  type Operation,
} from "@/lib/finance/invoicing/model";

type Command =
  | { kind: "products"; products: Product[]; previous: Product[] }
  | { kind: "profile"; issuer: Issuer; previous: Issuer | null }
  | { kind: "tariffs"; rules: Tariff[]; previous: Tariff[] }
  | {
      kind: "issue" | "queue";
      pricing: Reviewed;
      issuer: Issuer;
      terms: Terms;
      debtors: Debtor[];
    }
  | { kind: "control"; action: "stop" | "retry"; id: string; version: number }
  | { kind: "operate"; id: string; action: Operation };

export async function runInvoiceCommand(tenantId: string, command: Command) {
  const { ctx, tenant } = await invoiceContext();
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
    if (command.kind === "products") {
      await saveProducts(prisma, ctx, command.products, command.previous);
      return { count: 1 };
    }
    if (command.kind === "profile") {
      await saveIssuer(prisma, ctx, command.issuer, command.previous);
      return { count: 1 };
    }
    if (command.kind === "control") {
      await controlRun(
        prisma,
        ctx,
        z.string().uuid().parse(command.id),
        z.number().int().parse(command.version),
        z.enum(["stop", "retry"]).parse(command.action),
      );
      return { count: 1 };
    }
    if (
      (command.kind === "issue" || command.kind === "queue") &&
      command.pricing
    ) {
      const appearance = await invoiceAppearance(tenant);
      if (appearance.unavailable)
        throw new InvoiceError(
          "Vereinslogo nicht verfügbar. Bitte Logo prüfen und erneut versuchen.",
        );
      if (command.kind === "queue") {
        if (!isExternalSideEffectConfigured("cron", ["CRON_SECRET"]))
          throw new InvoiceError(
            "Hintergrundverarbeitung ist noch nicht eingerichtet.",
          );
        await queueRun(prisma, ctx, command, appearance);
        return { count: 0 };
      }
      return { count: (await issue(prisma, ctx, command, appearance)).length };
    }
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

export async function readInvoiceRuns(tenantId: string) {
  const { ctx } = await invoiceContext();
  if (ctx.tenantId !== tenantId) throw new Error("Verein gewechselt.");
  return listRuns(prisma, ctx);
}
