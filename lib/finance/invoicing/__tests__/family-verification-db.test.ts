import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { familyVerificationDatabase } from "./family-verification-db";
import {
  SCE_DS2_07G_VERIFICATION_CONFIRMATION,
  SCE_DS2_07G_VERIFICATION_OPERATION_AUTHORIZATION,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";
const adapters = vi.hoisted(() => ({
  memory: vi.fn(), native: vi.fn(), disconnect: vi.fn(), end: vi.fn(),
}));
vi.mock("../../../../scripts/stage/access-memory.mjs", () => ({ accessMigratedDatabase: adapters.memory }));
vi.mock("@/lib/test/safe-test-prisma", () => ({ createSafeTestPrismaClient: adapters.native }));

const local = "postgresql://fixture:test@127.0.0.1:5432/sce_ds2_07g_verification";
function nativeEnv() {
  vi.stubEnv("SCE_FAMILY_REAL_POSTGRES", "1");
  vi.stubEnv("CI", "true"); vi.stubEnv("APP_ENV", "local");
  vi.stubEnv("SCE_DS2_07G_VERIFICATION_CONFIRM", SCE_DS2_07G_VERIFICATION_CONFIRMATION);
  vi.stubEnv("SCE_OPERATION_AUTHORIZATION", SCE_DS2_07G_VERIFICATION_OPERATION_AUTHORIZATION);
  vi.stubEnv("TEST_DATABASE_URL", local);
  vi.stubEnv("DATABASE_URL_VERIFICATION", local);
}
beforeEach(() => {
  vi.resetAllMocks();
  for (const name of ["SCE_FAMILY_REAL_POSTGRES", "CI", "APP_ENV", "TEST_DATABASE_URL",
    "DATABASE_URL_VERIFICATION", "DATABASE_URL", "DIRECT_URL", "STAGE_DB_URL", "STAGE_DIRECT_URL",
    "SCE_DS2_07G_VERIFICATION_CONFIRM", "SCE_OPERATION_AUTHORIZATION"]) vi.stubEnv(name, "");
});
afterEach(() => vi.unstubAllEnvs());

it("defaults to a disposable migrated memory fixture and never initializes a PG pool", async () => {
  const fixture = { db: {}, close: vi.fn() };
  adapters.memory.mockResolvedValue(fixture);
  expect(await familyVerificationDatabase()).toBe(fixture);
  expect(adapters.native).not.toHaveBeenCalled();
});
it("rejects an attempted native fixture outside the CI-local boundary", async () => {
  nativeEnv(); vi.stubEnv("APP_ENV", "stage");
  await expect(familyVerificationDatabase()).rejects.toThrow("CI disposable PostgreSQL only");
  expect(adapters.native).not.toHaveBeenCalled(); expect(adapters.memory).not.toHaveBeenCalled();
});
it("requires the explicit verification operation authorization", async () => {
  nativeEnv(); vi.stubEnv("SCE_OPERATION_AUTHORIZATION", "");
  await expect(familyVerificationDatabase()).rejects.toThrow(/authorization|AUTHORIZATION/i);
  expect(adapters.native).not.toHaveBeenCalled();
});
it("rejects foreign, non-verification, non-loopback-exact and mismatched targets before pool creation", async () => {
  for (const [url, verification] of [
    ["postgresql://fixture:test@remote.invalid:5432/sce_ds2_07g_verification", "postgresql://fixture:test@remote.invalid:5432/sce_ds2_07g_verification"],
    ["postgresql://fixture:test@127.0.0.1:5432/other_test", "postgresql://fixture:test@127.0.0.1:5432/other_test"],
    [local.replace("127.0.0.1", "localhost"), local.replace("127.0.0.1", "localhost")],
    [local, local.replace(":test@", ":different@")],
  ]) {
    nativeEnv(); vi.stubEnv("TEST_DATABASE_URL", url); vi.stubEnv("DATABASE_URL_VERIFICATION", verification);
    await expect(familyVerificationDatabase()).rejects.toThrow();
  }
  expect(adapters.native).not.toHaveBeenCalled();
});
it("accepts only the exact CI verification fixture and closes the shared Prisma and pool lifecycle (mocked factory)", async () => {
  nativeEnv();
  const prisma = { $disconnect: adapters.disconnect };
  adapters.native.mockReturnValue({ prisma, pool: { end: adapters.end } });
  const fixture = await familyVerificationDatabase();
  expect(fixture.db).toBe(prisma);
  expect(adapters.native).toHaveBeenCalledOnce();
  await fixture.close();
  expect(adapters.disconnect).toHaveBeenCalledOnce();
  expect(adapters.end).toHaveBeenCalledOnce();
  expect(adapters.memory).not.toHaveBeenCalled();
});
