import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { CampaignReviewPerson } from "./campaign-recipient-review";

const PAGE_SIZE = 25;
export type CampaignDirectoryInput = { query: string; page: number };
export type CampaignDirectoryPage = { rows: CampaignReviewPerson[]; page: number; pages: number; total: number };

export function parseCampaignDirectoryInput(value: unknown): CampaignDirectoryInput {
  if (!value || typeof value !== "object") throw Error("Invalid campaign directory filter");
  const { query, page } = value as Partial<CampaignDirectoryInput>;
  if (typeof query !== "string" || query.length > 180 || /[\u0000-\u001f\u007f]/.test(query) ||
    typeof page !== "number" || !Number.isSafeInteger(page) || page < 0 || page > 100_000) {
    throw Error("Invalid campaign directory filter");
  }
  return { query: query.trim(), page };
}

type RawRow = { id: string | null; name: string | null; imageUrl: string | null; page: number; total: number };

/** Server-internal: requires a freshly authorized tenant. Only active names and
 * avatars, with stable ordering and total calculated before the page window.
 * No contact data, guardian links, history or delivery state is selected. */
export async function readCampaignReviewDirectory(
  tenantId: string, input: unknown, db: Pick<Prisma.TransactionClient, "$queryRaw"> = prisma,
): Promise<CampaignDirectoryPage> {
  if (!tenantId) throw Error("Tenant required");
  const { query, page } = parseCampaignDirectoryInput(input);
  const rows = await db.$queryRaw<RawRow[]>(Prisma.sql`
    WITH matching AS (
      SELECT id, "firstName", "lastName", coalesce(nullif("displayName", ''), "firstName" || ' ' || "lastName") AS name
      FROM "Person"
      WHERE "tenantId" = ${tenantId} AND "isActive"
        AND (${query} = '' OR strpos(lower(coalesce(nullif("displayName", ''), "firstName" || ' ' || "lastName")), lower(${query})) > 0)
    ), totals AS (
      SELECT count(*)::int AS total FROM matching
    ), bounds AS (
      SELECT total, least(${page}::int, greatest(0, (total - 1) / ${PAGE_SIZE}::int)) AS page FROM totals
    )
    SELECT m.id, m.name, p."imageUrl", bounds.page, bounds.total
    FROM bounds
    LEFT JOIN LATERAL (
      SELECT * FROM matching ORDER BY "lastName", "firstName", id
      LIMIT ${PAGE_SIZE} OFFSET (SELECT page * ${PAGE_SIZE} FROM bounds)
    ) m ON true
    LEFT JOIN "Person" p ON p.id = m.id AND p."tenantId" = ${tenantId} AND p."isActive"
    ORDER BY m."lastName", m."firstName", m.id
  `);
  if (!rows.length) throw Error("Campaign directory unavailable");
  const { total, page: resolved } = rows[0];
  return {
    total, page: resolved, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    rows: rows.flatMap(row => row.id !== null && row.name !== null
      ? [{ id: row.id, name: row.name, imageUrl: row.imageUrl }] : []),
  };
}
