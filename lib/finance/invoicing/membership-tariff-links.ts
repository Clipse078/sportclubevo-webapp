import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { hasFinancePermission, type FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { membershipDateKey } from "@/lib/people/membership-validation";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { catalog, type Tariff } from "./pricing";
import { authorize, InvoiceError } from "./service";

const key = z.string().min(1).max(128);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const version = z.iso.datetime({ precision: 3 });
const day = z.iso.date().refine(value => value >= "1900-01-01" && value <= "9999-12-31");
const date = (value: string) => new Date(value + "T00:00:00.000Z");
const createInput = z.strictObject({
  categoryId: key,
  categoryVersion: version,
  tariffId: z.uuid().transform(value => value.toLowerCase()),
  tariffRevision: revision,
  startsOn: day,
  endsOn: day.nullable(),
}).refine(value => value.endsOn === null || value.endsOn >= value.startsOn);
const endInput = z.strictObject({ id: key, version, endsOn: day });

const selectLink = {
  id: true, categoryId: true, tariffId: true, startsOn: true, endsOn: true, updatedAt: true,
  category: { select: { name: true, archivedAt: true } },
} as const;
type LinkRow = Prisma.MembershipTariffLinkGetPayload<{ select: typeof selectLink }>;

export const membershipTariffLinkPageSize = 100;
function authorizeLinks(ctx: FinanceAuthContext) {
  authorize(ctx);
  if (!hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW)) throw new InvoiceError("Keine Berechtigung für Mitgliedschaftstypen.");
}
async function reauthorizeLinks(tx: Prisma.TransactionClient, ctx: FinanceAuthContext) {
  const tenant = await tx.tenant.findFirst({
    where: { id: ctx.tenantId, status: "ACTIVE" }, select: { key: true },
  });
  const snapshot = tenant && await readFreshRecordSources(tx, {
    tenantId: ctx.tenantId, tenantKey: tenant.key, userId: ctx.userId,
  });
  if (!snapshot) throw new InvoiceError("Keine Berechtigung für Mitgliedschaftstypen.");
  authorizeLinks({
    ...ctx,
    permissionKeys: new Set([...snapshot.platform, ...snapshot.tenant]),
    deniedPermissionKeys: snapshot.denied,
  });
}
function tariffRevision(tenantId: string, tariffs: Tariff[]) {
  return createHash("sha256").update(JSON.stringify([tenantId, tariffs])).digest("hex");
}
function linkRecord(row: LinkRow) {
  return {
    id: row.id, categoryId: row.categoryId, tariffId: row.tariffId,
    categoryName: row.category.name, categoryArchived: !!row.category.archivedAt,
    startsOn: membershipDateKey(row.startsOn), endsOn: row.endsOn ? membershipDateKey(row.endsOn) : null,
    version: row.updatedAt.toISOString(),
  };
}

/** Read on intent only. No names of people, amounts, grants or invoice targets. */
export async function readMembershipTariffLinkSettings(db: PrismaClient, ctx: FinanceAuthContext, afterId?: string) {
  authorizeLinks(ctx);
  const cursor = afterId === undefined ? undefined : key.parse(afterId);
  return db.$transaction(async tx => {
    await reauthorizeLinks(tx, ctx);
    const profile = await tx.clubInvoiceProfile.findUnique({ where: { tenantId: ctx.tenantId }, select: { tariffs: true } });
    if (!profile) throw new InvoiceError("Vereinsdaten fehlen.");
    const tariffs = catalog.parse(profile.tariffs);
    const categories = await tx.membershipCategory.findMany({
      where: { tenantId: ctx.tenantId, archivedAt: null },
      orderBy: [{ normalizedName: "asc" }, { id: "asc" }],
      select: { id: true, name: true, updatedAt: true },
    });
    const rows = await tx.membershipTariffLink.findMany({
      where: { tenantId: ctx.tenantId, ...(cursor ? { id: { gt: cursor } } : {}) },
      orderBy: { id: "asc" }, take: membershipTariffLinkPageSize + 1, select: selectLink,
    });
    const page = rows.slice(0, membershipTariffLinkPageSize);
    const byId = new Map(tariffs.flatMap(t => t.id ? [[t.id, t.name] as const] : []));
    return {
      tariffRevision: tariffRevision(ctx.tenantId, tariffs),
      tariffs: tariffs.flatMap(({ id, name }) => id ? [{ id, name }] : []),
      unkeyedTariffs: tariffs.filter(t => !t.id).length,
      categories: categories.map(({ id, name, updatedAt }) => ({ id, name, version: updatedAt.toISOString() })),
      links: page.map(row => ({ ...linkRecord(row), tariffName: byId.get(row.tariffId) ?? null })),
      nextId: rows.length > membershipTariffLinkPageSize ? page.at(-1)!.id : null,
    };
  }, { isolationLevel: "RepeatableRead" });
}

/** Serialize all creation/deletion decisions on the same profile row.
 * Category lock prevents archive/rename racing the version check.
 * No financial events, membership changes or automatic entitlement. */
export async function createMembershipTariffLink(db: PrismaClient, ctx: FinanceAuthContext, raw: unknown) {
  authorizeLinks(ctx);
  const input = createInput.parse(raw);
  return db.$transaction(async tx => {
    const profiles = await tx.$queryRaw<{ tariffs: unknown }[]>`
      SELECT "tariffs" FROM "ClubInvoiceProfile" WHERE "tenantId"=${ctx.tenantId} FOR UPDATE
    `;
    await reauthorizeLinks(tx, ctx);
    if (!profiles[0]) throw new InvoiceError("Vereinsdaten fehlen.");
    const tariffs = catalog.parse(profiles[0].tariffs);
    if (tariffRevision(ctx.tenantId, tariffs) !== input.tariffRevision || !tariffs.some(t => t.id === input.tariffId)) {
      throw new InvoiceError("Tarif geändert oder nicht verfügbar. Bitte neu laden.");
    }
    const categories = await tx.$queryRaw<{ archivedAt: Date | null; updatedAt: Date }[]>`
      SELECT "archivedAt", "updatedAt" FROM "MembershipCategory"
      WHERE "tenantId"=${ctx.tenantId} AND "id"=${input.categoryId} FOR SHARE
    `;
    const category = categories[0];
    if (!category || category.archivedAt || category.updatedAt.toISOString() !== input.categoryVersion) {
      throw new InvoiceError("Mitgliedschaftstyp geändert oder nicht verfügbar. Bitte neu laden.");
    }
    const startsOn = date(input.startsOn);
    const endsOn = input.endsOn ? date(input.endsOn) : null;
    const overlap = await tx.membershipTariffLink.findFirst({
      where: {
        tenantId: ctx.tenantId, categoryId: input.categoryId, tariffId: input.tariffId,
        ...(endsOn ? { startsOn: { lte: endsOn } } : {}),
        OR: [{ endsOn: null }, { endsOn: { gte: startsOn } }],
      },
      select: { id: true },
    });
    if (overlap) throw new InvoiceError("Für diesen Typ und Tarif besteht bereits eine überlappende Zuordnung.");
    const row = await tx.membershipTariffLink.create({
      data: { tenantId: ctx.tenantId, categoryId: input.categoryId, tariffId: input.tariffId, startsOn, endsOn },
      select: selectLink,
    });
    const dto = linkRecord(row);
    await writeAuditRecord(tx, {
      tenantId: ctx.tenantId, actorUserId: ctx.userId, moduleKey: "finance",
      entityType: "MembershipTariffLink", entityId: row.id, action: "create",
      afterJson: dto,
    });
    return dto;
  });
}

/** Preserve all historical links. An end date can shorten, not reopen, a
 * period. A subsequent explicit creation can start after the inclusive end. */
export async function endMembershipTariffLink(db: PrismaClient, ctx: FinanceAuthContext, raw: unknown) {
  authorizeLinks(ctx);
  const input = endInput.parse(raw);
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "tenantId" FROM "ClubInvoiceProfile" WHERE "tenantId"=${ctx.tenantId} FOR UPDATE`;
    await reauthorizeLinks(tx, ctx);
    const before = await tx.membershipTariffLink.findFirst({
      where: { tenantId: ctx.tenantId, id: input.id }, select: selectLink,
    });
    const previous = before && linkRecord(before);
    if (!previous || previous.version !== input.version) throw new InvoiceError("Zuordnung geändert oder nicht verfügbar. Bitte neu laden.");
    if (input.endsOn < previous.startsOn || (previous.endsOn && input.endsOn >= previous.endsOn)) {
      throw new InvoiceError("Das neue Enddatum muss im bisherigen Zeitraum liegen.");
    }
    const updated = await tx.membershipTariffLink.updateMany({
      where: { tenantId: ctx.tenantId, id: input.id, updatedAt: new Date(input.version) },
      data: { endsOn: date(input.endsOn), updatedAt: new Date(Math.max(Date.now(), new Date(input.version).getTime() + 1)) },
    });
    if (updated.count !== 1) throw new InvoiceError("Zuordnung geändert. Bitte neu laden.");
    const row = await tx.membershipTariffLink.findFirstOrThrow({
      where: { tenantId: ctx.tenantId, id: input.id }, select: selectLink,
    });
    const dto = linkRecord(row);
    await writeAuditRecord(tx, {
      tenantId: ctx.tenantId, actorUserId: ctx.userId, moduleKey: "finance",
      entityType: "MembershipTariffLink", entityId: row.id, action: "end",
      beforeJson: previous, afterJson: dto,
    });
    return dto;
  });
}
