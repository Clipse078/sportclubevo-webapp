"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { hasFinanceDenial, hasFinancePermission } from "@/lib/finance/finance-authorization";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import {
  calculateMembershipTariffPreview,
  calculateMembershipFamilyReview,
  maxMembershipFamilyLinks,
  maxMembershipTariffMappings,
  maxMembershipTariffRows,
  membershipTariffPreviewInput,
  type MembershipTariffMapping,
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
  if (ctx.tenantId !== requestedTenantId || !hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW)) return null;
  // Guardian relations have a separate People contact gate. An explicit view
  // denial is not overridden by a manage grant or by Finance administration.
  const canReviewFamily = !hasFinanceDenial(ctx, PERMISSIONS.PEOPLE_CONTACT_VIEW) &&
    (hasFinancePermission(ctx, PERMISSIONS.PEOPLE_CONTACT_VIEW) || hasFinancePermission(ctx, PERMISSIONS.PEOPLE_CONTACT_MANAGE));
  return { tenant, userId: ctx.userId, canReviewFamily };
}

async function readOptions(
  db: Prisma.TransactionClient,
  tenantId: string,
  timeZone: string | null | undefined,
): Promise<Omit<MembershipTariffOptions, "canReviewFamily"> | null> {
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
    tariffs: tariffs.data.map(({ id, name, kind = "Grundbeitrag", cycle = "Saison" }) => ({ ...(id ? { id } : {}), name, kind, cycle })),
  };
}

export async function loadMembershipTariffOptions(tenantId: string): Promise<PreviewResponse<MembershipTariffOptions>> {
  const access = await previewTenant(tenantId).catch(() => null);
  if (!access) return { ok: false, reason: "denied" };
  const options = await prisma.$transaction(
    tx => readOptions(tx, tenantId, access.tenant.timezone), { isolationLevel: "RepeatableRead" },
  ).catch(() => null);
  const current = await previewTenant(tenantId).catch(() => null);
  if (current?.userId !== access.userId) return { ok: false, reason: "denied" };
  return options ? { ok: true, data: { ...options, canReviewFamily: access.canReviewFamily && current.canReviewFamily } } : { ok: false, reason: "unavailable" };
}

export async function previewMembershipTariffs(tenantId: string, input: unknown): Promise<PreviewResponse<MembershipTariffResult>> {
  const access = await previewTenant(tenantId).catch(() => null);
  if (!access) return { ok: false, reason: "denied" };
  const parsed = membershipTariffPreviewInput.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  if (parsed.data.includeFamily && !access.canReviewFamily) return { ok: false, reason: "denied" };

  const result = await prisma.$transaction(async (tx): Promise<PreviewResponse<MembershipTariffResult>> => {
    const options = await readOptions(tx, tenantId, access.tenant.timezone);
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

    const data = calculateMembershipTariffPreview(rows, mappings, options, day);
    if (parsed.data.includeFamily) {
      const selected = new Set(rows.map(row => row.personId));
      const links = selected.size ? await tx.guardianRelationship.findMany({
        where: {
          tenantId, childPersonId: { in: [...selected] },
          childPerson: { tenantId, isActive: true },
          guardianPerson: { tenantId, isActive: true },
        },
        select: { childPersonId: true, guardianPersonId: true },
        orderBy: [{ childPersonId: "asc" }, { guardianPersonId: "asc" }],
        take: maxMembershipFamilyLinks + 1,
      }) : [];
      data.familyReview = links.length > maxMembershipFamilyLinks
        ? { status: "limit" }
        : calculateMembershipFamilyReview(selected, links);
    }
    return { ok: true, data };
  }, { isolationLevel: "RepeatableRead" }).catch(() => ({ ok: false as const, reason: "unavailable" as const }));
  const current = await previewTenant(tenantId).catch(() => null);
  if (current?.userId !== access.userId || (parsed.data.includeFamily && !current.canReviewFamily)) return { ok: false, reason: "denied" };
  return result;
}


/** Explicitly load saved effective links into the existing counts-only preview.
 * The stable tariff ID is resolved to the exact current name on the server. */
export async function loadSavedMembershipTariffMappings(tenantId: string, input: unknown): Promise<PreviewResponse<MembershipTariffMapping[]>> {
  const access = await previewTenant(tenantId).catch(() => null);
  if (!access) return { ok: false, reason: "denied" };
  const parsed = z.strictObject({ revision: z.string().regex(/^[a-f0-9]{64}$/), day: z.iso.date() }).safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const result = await prisma.$transaction(async (tx): Promise<PreviewResponse<MembershipTariffMapping[]>> => {
    const options = await readOptions(tx, tenantId, access.tenant.timezone);
    if (!options || options.revision !== parsed.data.revision) return { ok: false, reason: "changed" };
    const { day } = parsed.data;
    if (day < options.firstDay || day > options.lastDay) return { ok: false, reason: "invalid" };
    const effectiveDay = new Date(day + "T00:00:00.000Z");
    const rows = await tx.membershipTariffLink.findMany({
      where: {
        tenantId, startsOn: { lte: effectiveDay },
        OR: [{ endsOn: null }, { endsOn: { gte: effectiveDay } }],
        category: { tenantId, archivedAt: null },
      },
      select: { categoryId: true, tariffId: true }, orderBy: { id: "asc" },
      take: maxMembershipTariffMappings + 1,
    });
    if (rows.length > maxMembershipTariffMappings) return { ok: false, reason: "limit" };
    const tariffs = new Map(options.tariffs.flatMap(t => t.id ? [[t.id, t.name] as const] : []));
    if (rows.some(row => !tariffs.has(row.tariffId))) return { ok: false, reason: "changed" };
    return { ok: true, data: rows.map(row => ({ categoryId: row.categoryId, tariffName: tariffs.get(row.tariffId)! })) };
  }, { isolationLevel: "RepeatableRead" }).catch(() => ({ ok: false as const, reason: "unavailable" as const }));
  if ((await previewTenant(tenantId).catch(() => null))?.userId !== access.userId) return { ok: false, reason: "denied" };
  return result;
}
