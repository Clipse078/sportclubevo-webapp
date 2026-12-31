import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { canReviewMembershipFamily } from "./family-access";
import { authorize, issue, InvoiceError } from "./service";
import { debtorSchema, issuerSchema, termsSchema, today } from "./model";
import { pricingSchema } from "./pricing";
import type { Appearance } from "./theme";

const inputSchema = z.object({
  issuer: issuerSchema,
  terms: termsSchema,
  debtors: debtorSchema.array().min(1).max(1000),
  pricing: pricingSchema.extend({
    review: pricingSchema.shape.review.element.array().min(1).max(1000),
  }),
});
const summary = {
  id: true,
  batch: true,
  total: true,
  processed: true,
  issued: true,
  status: true,
  problem: true,
  updatedAt: true,
  version: true,
} as const;
export async function listRuns(db: PrismaClient, ctx: FinanceAuthContext) {
  authorize(ctx);
  const where = { tenantId: ctx.tenantId };
  const [active, recent] = await Promise.all([
    db.clubInvoiceRun.findMany({
      where: { ...where, activeKey: { not: null } },
      select: summary,
      orderBy: { createdAt: "desc" },
    }),
    db.clubInvoiceRun.findMany({
      where: { ...where, activeKey: null },
      select: summary,
      orderBy: { updatedAt: "desc" },
      take: 5,
    }),
  ]);
  return [...active, ...recent];
}
export type RunSummary = Awaited<ReturnType<typeof listRuns>>[number];

export async function queueRun(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  raw: unknown,
  appearance: Appearance,
) {
  authorize(ctx);
  const input = inputSchema.parse(raw);
  const { terms, issuer, debtors, pricing } = input;
  if ((pricing.desk || pricing.review.some(row=>row.family)) && !canReviewMembershipFamily(ctx))
    throw new InvoiceError("Familienbeziehungen dürfen nicht geprüft werden.");
  const activeKey = terms.batch.toLowerCase().replace(/\s+/g, " ");
  if (
    appearance.unavailable ||
    terms.dueOn < today() ||
    (terms.rate !== "none" && !issuer.vatId)
  )
    throw new InvoiceError("Logo, Fälligkeit oder MWST prüfen.");
  if (
    pricing.review.length !== debtors.length ||
    debtors.some((p, i) => p.key !== pricing.review[i].key) ||
    new Set(debtors.map((p) => p.key)).size !== debtors.length
  )
    throw new InvoiceError("Auswahl erneut prüfen.");
  const profile = await db.clubInvoiceProfile.findUnique({
    where: { tenantId: ctx.tenantId },
    select: { issuer: true },
  });
  if (
    !profile ||
    JSON.stringify(issuerSchema.parse(profile.issuer)) !==
      JSON.stringify(issuer)
  )
    throw new InvoiceError("Bankdaten geändert. Bitte neu laden.");
  const result = await db.clubInvoiceRun.createMany({
    data: [
      {
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        activeKey,
        batch: terms.batch,
        total: debtors.length,
        payload: { input, appearance },
      },
    ],
    skipDuplicates: true,
  });
  if (!result.count)
    throw new InvoiceError(
      "Dieser Rechnungslauf ist bereits vorgemerkt. Status in der Übersicht prüfen.",
    );
}

export async function controlRun(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  id: string,
  version: number,
  action: "retry" | "stop",
) {
  authorize(ctx);
  const retry = action === "retry";
  const result = await db.clubInvoiceRun.updateMany({
    where: { tenantId: ctx.tenantId, id, version, status: "paused" },
    data: {
      version: { increment: 1 },
      problem: null,
      ...(retry
        ? { status: "queued" }
        : { status: "stopped", activeKey: null, payload: {} }),
    },
  });
  if (!result.count)
    throw new InvoiceError("Status geändert. Bitte aktualisieren.");
}

type Permissions = (tenantId: string, userId: string) => Promise<Set<string> | Pick<FinanceAuthContext,"permissionKeys"|"deniedPermissionKeys">>;
// A compare-and-swap inside the invoice transaction fences overlapping cron calls.
// A crash rolls back both the invoices and the checkpoint, leaving the run queued.
export async function processNext(db: PrismaClient, permissions: Permissions) {
  const run = await db.clubInvoiceRun.findFirst({
    where: { status: "queued" },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
  });
  if (!run) return "idle";
  const { tenantId, actorId: userId, processed, id, version } = run;
  const where = { tenantId, id, version, status: "queued" };
  const { input, appearance } = run.payload as unknown as {
    input: z.infer<typeof inputSchema>;
    appearance: Appearance;
  };
  const end = Math.min(processed + 10, run.total);
  try {
    const current = await permissions(tenantId,userId);
    const ctx:FinanceAuthContext = {tenantId,userId,...(current instanceof Set ? {permissionKeys:current} : current)};
    authorize(ctx);
    await issue(
      db,
      ctx,
      {
        issuer: input.issuer,
        terms: input.terms,
        debtors: input.debtors.slice(processed, end),
        pricing: {
          ...input.pricing,
          review: input.pricing.review.slice(processed, end),
        },
      },
      appearance,
      { id, version, end, total: run.total },
    );
    return "advanced";
  } catch (err) {
    const problem =
      err instanceof InvoiceError
        ? err.message
        : "Verarbeitung unterbrochen. Berechtigungen und Daten prüfen.";
    const result = await db.clubInvoiceRun.updateMany({
      where,
      data: { status: "paused", problem, version: { increment: 1 } },
    });
    return result.count ? "paused" : "stale";
  }
}
