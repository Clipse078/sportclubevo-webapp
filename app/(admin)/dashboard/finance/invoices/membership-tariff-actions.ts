"use server";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { hasFinancePermission } from "@/lib/finance/finance-authorization";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import {
  calculateMembershipTariffPreview,
  maxMembershipTariffMappings,
  maxMembershipTariffRows,
  membershipTariffPreviewInput,
  type MembershipTariffOptions,
  type MembershipTariffResult,
} from "@/lib/finance/invoicing/membership-tariff-preview";
import { catalog } from "@/lib/finance/invoicing/pricing";
import { activeMembershipOnDay, membershipDateKey, membershipDayForTenant } from "@/lib/people/membership-validation";
import { PERMISSIONS } from "@/lib/permissions/permissions";

type PreviewError = { ok: false; reason: "denied" | "unavailable" | "changed" | "invalid" | "limit" };
type PreviewResponse<T> = { ok: true; data: T } | PreviewError;

async function previewTenant(requestedTenantId: string) {
  const { ctx, tenant } = await invoiceContext();
  return ctx.tenantId === requestedTenantId && hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW) ? tenant : null;
}

async function readOptions(
  db: Prisma.TransactionClient,
  tenantId: string,
  timeZone: string | null | undefined,
): Promise<MembershipTariffOptions | null> {
  const configuration = await db.financeConfiguration.findUnique({
    where: { tenantId },
    select: { currentFinanceYear: { select: {
      id: true, name: true, tenantId: true, archivedAt: true, status: true, startDate: true, endDate: true,
    } } },
  });
  const year = configuration?.currentFinanceYear;
  if (!year || year.tenantId !== tenantId || year.archivedAt || year.status !== "ACTIVE") return null;
  const firstDay = membershipDateKey(year.startDate);
  const lastDay = membershipDateKey(year.endDate);
  if (firstDay > lastDay) return null;

  const profile = await db.clubInvoiceProfile.findUnique({ where: { tenantId }, select: { tariffs: true } });
  const tariffs = catalog.safeParse(profile?.tariffs ?? []);
  if (!tariffs.success) return null;
  const categories = await db.membershipCategory.findMany({
    where: { tenantId, archivedAt: null },
    orderBy: [{ normalizedName: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
  const today = membershipDayForTenant(new Date(), timeZone);

  return {
    revision: createHash("sha256").update(JSON.stringify([
      tenantId, year.id, year.name, firstDay, lastDay, categories, tariffs.data,
    ])).digest("hex"),
    year: year.name,
    firstDay,
    lastDay,
    defaultDay: today < firstDay ? firstDay : today > lastDay ? lastDay : today,
    maxMappings: maxMembershipTariffMappings,
    categories,
    tariffs: tariffs.data.map(({ name, kind = "Grundbeitrag", cycle = "Saison" }) => ({ name, kind, cycle })),
  };
}

export async function loadMembershipTariffOptions(tenantId: string): Promise<PreviewResponse<MembershipTariffOptions>> {
  const tenant = await previewTenant(tenantId).catch(() => null);
  if (!tenant) return { ok: false, reason: "denied" };
  const options = await prisma.$transaction(
    tx => readOptions(tx, tenantId, tenant.timezone), { isolationLevel: "RepeatableRead" },
  ).catch(() => null);
  return options ? { ok: true, data: options } : { ok: false, reason: "unavailable" };
}

export async function previewMembershipTariffs(tenantId: string, input: unknown): Promise<PreviewResponse<MembershipTariffResult>> {
  const tenant = await previewTenant(tenantId).catch(() => null);
  if (!tenant) return { ok: false, reason: "denied" };
  const parsed = membershipTariffPreviewInput.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  return prisma.$transaction(async (tx): Promise<PreviewResponse<MembershipTariffResult>> => {
    const options = await readOptions(tx, tenantId, tenant.timezone);
    const { revision, day, mappings } = parsed.data;
    if (!options || options.revision !== revision) return { ok: false, reason: "changed" };

    const categoryIds = new Set(options.categories.map(({ id }) => id));
    const tariffNames = new Set(options.tariffs.map(({ name }) => name));
    if (day < options.firstDay || day > options.lastDay ||
        mappings.some(({ categoryId, tariffName }) => !categoryIds.has(categoryId) || !tariffNames.has(tariffName))) {
      return { ok: false, reason: "invalid" };
    }

    const rows = await tx.personMembership.groupBy({
      by: ["personId", "categoryId"],
      where: {
        ...activeMembershipOnDay(day),
        tenantId,
        categoryId: { in: [...new Set(mappings.map(({ categoryId }) => categoryId))] },
        person: { tenantId, isActive: true },
      },
      orderBy: [{ personId: "asc" }, { categoryId: "asc" }],
      take: maxMembershipTariffRows + 1,
    });
    if (rows.length > maxMembershipTariffRows) return { ok: false, reason: "limit" };

    return { ok: true, data: calculateMembershipTariffPreview(rows, mappings, options, day) };
  }, { isolationLevel: "RepeatableRead" }).catch(() => ({ ok: false, reason: "unavailable" }));
}
