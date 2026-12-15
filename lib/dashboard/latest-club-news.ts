import { prisma, moduleReadClient } from "@/lib/db/prisma";
import { tenantReader } from "@/lib/db/tenant-reader";
import { capacityPreview, ReadCapacityExceeded } from "@/lib/db/preview-capacity";

function latest(tenantId: string, now: Date) {
  const db = capacityPreview() ? moduleReadClient() : prisma;
  return db.newsArticle.findMany({
      where: { tenantId, status: 'PUBLISHED', publishedAt: { not: null, lte: now } },
      orderBy: [{ publishedAt: "desc" }, { title: "asc" }],
      take: 3,
      select: {
        id: true,
        title: true,
        excerpt: true,
        imageUrl: true,
        publishedAt: true,
        heroMedia: {
          select: { url: true, altText: true },
        },
      },
    });
}

// Each reader keeps its own publication cutoff, even across a scheduled release.
const pending = tenantReader<Awaited<ReturnType<typeof latest>>>(async (tenantId, times) => {
  const rows = await latest(tenantId, new Date(Math.max(...times.map(Number))));
  return new Map(times.filter(t => rows.every(r => r.publishedAt && r.publishedAt.getTime() <= Number(t)))
    .map(t => [t, rows]));
});

export async function latestClubNews(tenantId: string, now: Date) {
  if (!capacityPreview() || !tenantId) return latest(tenantId, now);
  const rows = await pending(tenantId, String(now.getTime()));
  if (rows === null) throw new ReadCapacityExceeded("Club read capacity exceeded");
  return rows === undefined ? latest(tenantId, now) : structuredClone(rows);
}
