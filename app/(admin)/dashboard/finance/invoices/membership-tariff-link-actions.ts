"use server";

import { ZodError } from "zod";
import { prisma } from "@/lib/db/prisma";
import { FinanceDomainError } from "@/lib/finance/errors";
import { hasFinancePermission } from "@/lib/finance/finance-authorization";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { createMembershipTariffLink, endMembershipTariffLink, readMembershipTariffLinkSettings } from "@/lib/finance/invoicing/membership-tariff-links";
import { InvoiceError } from "@/lib/finance/invoicing/service";
import { PERMISSIONS } from "@/lib/permissions/permissions";

async function linkContext(tenantId: string) {
  const { ctx } = await invoiceContext();
  if (ctx.tenantId !== tenantId || !hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW)) {
    throw new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff.", 403);
  }
  return ctx;
}

function failure(error: unknown) {
  const denied = error instanceof FinanceDomainError ||
    error instanceof InvoiceError && error.message.startsWith("Keine Berechtigung");
  return {
    ok: false as const,
    reason: denied ? "denied" as const : error instanceof ZodError || error instanceof InvoiceError ? "invalid" as const : "unavailable" as const,
    error: denied ? "Kein Zugriff auf die Zuordnungen."
      : error instanceof ZodError ? "Bitte prüfen Sie die Zuordnung und den Zeitraum."
        : error instanceof InvoiceError ? error.message : "Zuordnungen derzeit nicht verfügbar. Bitte neu laden.",
  };
}

export async function loadMembershipTariffLinkSettings(tenantId: string, afterId?: string) {
  try {
    const ctx = await linkContext(tenantId);
    const data = await readMembershipTariffLinkSettings(prisma, ctx, afterId);
    // Do not return the read if the active actor or live authority changed.
    if ((await linkContext(tenantId)).userId !== ctx.userId) return failure(new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff.", 403));
    return { ok: true as const, data };
  } catch (error) { return failure(error); }
}

export async function saveMembershipTariffLink(tenantId: string, input: unknown) {
  try {
    const ctx = await linkContext(tenantId);
    const data = await createMembershipTariffLink(prisma, ctx, input);
    return { ok: true as const, data };
  } catch (error) { return failure(error); }
}

export async function closeMembershipTariffLink(tenantId: string, input: unknown) {
  try {
    const ctx = await linkContext(tenantId);
    const data = await endMembershipTariffLink(prisma, ctx, input);
    return { ok: true as const, data };
  } catch (error) { return failure(error); }
}
