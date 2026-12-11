import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFussballschuleCohortLabel } from "../fussballschule";
import { createPublicRegistration, validatePublicPayload } from "../public-submission";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  logAction: vi.fn(),
}));
vi.mock("@prisma/client", async () => {
  const { PrismaClientKnownRequestError } = await import("@prisma/client/runtime/client");
  return { Prisma: { PrismaClientKnownRequestError }, RegistrationType: { FUSSBALLSCHULE: "FUSSBALLSCHULE" } };
});
vi.mock("@/lib/db/prisma", () => ({ prisma: { registration: mocks } }));
vi.mock("@/lib/audit/log-action", () => ({ logAction: mocks.logAction }));

const payload = {
  type: "FUSSBALLSCHULE",
  cohortKey: "summer-2027-saturday",
  idempotencyKey: "d82c459a-b8fd-4b93-9499-aed298ae93ec",
  person: { firstName: "Test", lastName: "Player", birthDate: "2018-04-20" },
  parentOrGuardian: {
    firstName: "Test", lastName: "Guardian", email: "PARENT@example.test", phone: "+41 61 000 00 00",
  },
  consent: { privacyAccepted: true },
} as const;

beforeEach(() => vi.resetAllMocks());

describe("Fussballschule intake", () => {
  it("requires the known cohort, a retry key and guardian contact", () => {
    expect(validatePublicPayload(payload).valid).toBe(true);
    const invalid = validatePublicPayload({
      ...payload, cohortKey: "wednesday", idempotencyKey: "", parentOrGuardian: null,
      person: { ...payload.person, birthDate: "2018-02-31" },
    });
    expect(invalid.valid).toBe(false);
    if (!invalid.valid) {
      expect(invalid.errors.map(({ field }) => field)).toEqual(expect.arrayContaining([
        "cohortKey", "idempotencyKey", "person.birthDate", "parentOrGuardian.email",
      ]));
    }
  });

  it("persists the cohort and guardian contact and returns the existing ID on a unique-key race", async () => {
    mocks.create.mockResolvedValueOnce({ id: "reg-1", status: "NEW" }).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint", { code: "P2002", clientVersion: "7" }),
    );
    mocks.findUnique.mockResolvedValue({ id: "reg-1", status: "NEW" });

    const results = await Promise.all([
      createPublicRegistration("tenant-1", "fc-allschwil", payload),
      createPublicRegistration("tenant-1", "fc-allschwil", payload),
    ]);

    expect(results.map(({ registrationId }) => registrationId)).toEqual(["reg-1", "reg-1"]);
    const { data } = mocks.create.mock.calls[0][0];
    expect(data).toMatchObject({
      tenantId: "tenant-1", type: "FUSSBALLSCHULE", email: "parent@example.test", phone: "+41 61 000 00 00",
    });
    expect(getFussballschuleCohortLabel(data.payloadJson)).toBe("Sommer 2027 · Samstag");
    expect(mocks.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId_intakeKey: { tenantId: "tenant-1", intakeKey: data.intakeKey } },
    }));
    expect(mocks.logAction).toHaveBeenCalledTimes(1);
  });

  it("preserves the label on existing spring entries while closing new spring applications", async () => {
    const spring = { ...payload, cohortKey: "spring-2027-saturday" };
    expect(getFussballschuleCohortLabel(spring)).toBe("Frühling 2027 · Samstag");
    expect(validatePublicPayload(spring).valid).toBe(false);
    await expect(createPublicRegistration("tenant-1", "fc-allschwil", spring)).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects a different tenant before making a database call", async () => {
    await expect(createPublicRegistration("tenant-2", "other", payload)).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
