import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";

export type FamilyVerificationDb = Pick<Awaited<ReturnType<typeof accessMigratedDatabase>>, "db" | "close">;

/** Local always uses a clean migrated in-memory fixture. Exact native PostgreSQL
 * mode is opt-in only for the existing disposable CI verification service;
 * no hosted database, shared STAGE or runtime credentials as fallback.
 */
export async function familyVerificationDatabase(): Promise<FamilyVerificationDb> {
  if (process.env.SCE_FAMILY_REAL_POSTGRES !== "1") return accessMigratedDatabase();
  if (process.env.CI !== "true" || process.env.APP_ENV !== "local") {
    throw Error("CI disposable PostgreSQL only");
  }
  assertVerificationMutationAuthorized();
  const target = assertSafeTestDatabase();
  const parsed = new URL(target);
  if (target !== process.env.DATABASE_URL_VERIFICATION || parsed.hostname !== "127.0.0.1" ||
      parsed.port !== "5432" || parsed.pathname !== "/sce_ds2_07g_verification") {
    throw Error("Exact disposable loopback verification database required");
  }
  const { prisma, pool } = createSafeTestPrismaClient();
  return { db: prisma, async close() { try { await prisma.$disconnect(); } finally { await pool.end(); } } };
}
