import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { requireSafeTestDatabaseUrlForPrisma } from "@/lib/test/safe-test-database";
import { updateSponsorContract } from "../sponsor-contract-service";
import { processSponsorContractReminders } from "../sponsor-contract-reminder-processor";
import { processPendingNotificationDeliveries } from "@/lib/notifications/delivery-processor";
import { setNotificationEmailProviderForTests } from "@/lib/notifications/email/notification-email-provider";

vi.mock("../sponsor-authorization", () => ({
  resolveSponsorAudienceAuthorization: async ({ userId }: { userId: string }) => ({
    canViewSponsorData: !userId.endsWith("-denied"),
  }),
}));

const tenantId = "sponsor-reminders-test";
const sponsorOrganisationId = "sponsor-reminders-org";
const contractId = "sponsor-reminders-contract";
const personIds = ["first", "second"];
const userIds = ["first", "second", "denied"].map((id) => `${tenantId}-${id}`);
const send = vi.fn(async () => ({ providerMessageId: "fixture", from: "fixture@example.test" }));

describe.skipIf(!process.env.TEST_DATABASE_URL)("sponsor reminders on disposable PostgreSQL", () => {
  beforeAll(async () => {
    requireSafeTestDatabaseUrlForPrisma();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-06-30T08:00:00Z"));

    await prisma.tenant.create({ data: { id: tenantId, key: tenantId, name: "Fixture club" } });
    await prisma.sponsorOrganisation.create({
      data: { id: sponsorOrganisationId, tenantId, name: "Fixture sponsor" },
    });
    await prisma.sponsorContract.create({
      data: {
        id: contractId, tenantId, sponsorOrganisationId, status: "ACTIVE",
        startDate: new Date("2029-01-01"), endDate: new Date("2030-09-30"),
      },
    });
    for (const [index, userId] of userIds.entries()) {
      await prisma.user.create({
        data: {
          id: userId, email: `${userId}@example.test`, passwordHash: "fixture",
          firstName: "Fixture", lastName: userId,
        },
      });
      await prisma.tenantMembership.create({ data: { tenantId, userId } });
      await prisma.person.create({
        data: { id: personIds[index] ?? "denied", tenantId, userId, firstName: "Fixture", lastName: userId },
      });
    }
    setNotificationEmailProviderForTests({ send });
  });

  afterAll(async () => {
    vi.useRealTimers();
    setNotificationEmailProviderForTests(null);
    await prisma.tenant.deleteMany({ where: { id: tenantId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it("persists settings, filters a revoked recipient, delivers both channels and skips stale email", async () => {
    const scope = { tenantId, tenantKey: tenantId, sponsorOrganisationId, contractId };
    await expect(updateSponsorContract({
      ...scope, reminders: { monthsBefore: [3], personIds: ["denied"] },
    })).rejects.toThrow("kann keine Sponsoring-Erinnerungen erhalten");

    await updateSponsorContract({ ...scope, reminders: { monthsBefore: [3, 2], personIds } });
    expect(await processSponsorContractReminders()).toEqual({ queued: 2 });
    expect(await processSponsorContractReminders()).toEqual({ queued: 0 });

    expect(await prisma.notificationDelivery.count({
      where: { tenantId, channel: "IN_APP", status: "SENT" },
    })).toBe(2);
    expect(await processPendingNotificationDeliveries()).toMatchObject({ sent: 2 });
    expect(send).toHaveBeenCalledTimes(2);

    vi.setSystemTime(new Date("2030-07-30T08:00:00Z"));
    await prisma.tenantMembership.update({
      where: { tenantId_userId: { tenantId, userId: userIds[1] } },
      data: { isActive: false },
    });
    expect(await processSponsorContractReminders()).toEqual({ queued: 1 });
    await updateSponsorContract({ ...scope, status: "PAUSED" });
    expect(await processSponsorContractReminders()).toEqual({ queued: 0 });
    expect(await processPendingNotificationDeliveries()).toMatchObject({ sent: 0, skipped: 1 });
    expect(send).toHaveBeenCalledTimes(2);
  });
});
