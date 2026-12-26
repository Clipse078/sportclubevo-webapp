import { beforeEach, expect, it, vi } from "vitest";
import {
  cancelPlatformCommunicationPublicationSchedule,
  createPlatformCommunicationPublicationSchedule,
  reschedulePlatformCommunicationPublication,
} from "../publication-schedule-service";
import { publicationPurposeBlock, readPublicationPurpose, withPublicationPurpose } from "../../preferences/publication-purpose";

const db = vi.hoisted(() => ({
  message: vi.fn(), readSchedule: vi.fn(), create: vi.fn(), update: vi.fn(), writeMeta: vi.fn(), tx: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  platformCommunication: { findFirst: db.message },
  platformCommunicationPublicationSchedule: { findUnique: db.readSchedule, findFirst: db.readSchedule },
  $transaction: db.tx,
} }));
vi.mock("@/lib/communication/team/platform-communication-audit", () => ({ recordPlatformCommunicationAudit: vi.fn() }));

const now = new Date("2026-12-26T11:10:00Z");
const input = {
  tenantId: "fictional-club", communicationId: "fictional", actorUserId: "fictional-author",
  timezone: "Europe/Zurich", scheduledAtLocal: "2026-12-27T17:00", now,
};
const audience = { composition: "UNION", components: [{ structural: { teamIds: ["fictional-team"] } }] };
const base = { id: input.communicationId, kind: "MESSAGE", status: "DRAFT", audienceSpecJson: audience, updatedAt: now };
const report = { id: "fictional-schedule", status: "SCHEDULED", updatedAt: now, scheduledAt: now, timezone: input.timezone };

beforeEach(() => {
  vi.resetAllMocks();
  db.message.mockResolvedValue({ ...base, orchestrationMetaJson: { purpose: "CLUB_INFORMATION", emailSenderIdentityId: "fictional-sender" } });
  db.create.mockResolvedValue(report);
  db.update.mockResolvedValue({ count: 1 });
  db.writeMeta.mockResolvedValue({ count: 1 });
  db.tx.mockImplementation(callback => callback({
    platformCommunication: { updateMany: db.writeMeta },
    platformCommunicationPublicationSchedule: { create: db.create, updateMany: db.update },
  }));
});

it("stores the declared purpose without clearing the sender or scheduling metadata", () => {
  const meta = { emailSenderIdentityId: "fictional-sender", channels: { email: false }, scheduling: { mode: "SCHEDULED" } };
  expect(withPublicationPurpose(meta, "PARTNER_ADVERTISING")).toEqual({ ...meta, purpose: "PARTNER_ADVERTISING" });
  expect(readPublicationPurpose({ purpose: "unknown" })).toBeNull();
  expect(publicationPurposeBlock({ purpose: "unknown" }, audience)?.code).toBe("PUBLICATION_PURPOSE_INVALID");
});

it.each([
  { ...base, orchestrationMetaJson: { purpose: "PARTNER_ADVERTISING" } },
  { ...base, orchestrationMetaJson: { purpose: "CLUB_INFORMATION" }, audienceSpecJson: {
    composition: "UNION", components: [...audience.components, { sponsor: { sponsorContactIds: ["fictional"] } }],
  } },
])("rejects scheduling and rescheduling of advertising before any write", async row => {
  db.message.mockResolvedValue(row);
  await expect(createPlatformCommunicationPublicationSchedule(input)).rejects.toThrow(/Partnerwerbung|Sponsor-Zielgruppen/);
  db.readSchedule.mockResolvedValue(report);
  await expect(reschedulePlatformCommunicationPublication(input)).rejects.toThrow(/Partnerwerbung|Sponsor-Zielgruppen/);
  expect(db.tx).not.toHaveBeenCalled();
});

it("preserves the purpose and commits an ordinary schedule with the exact same version", async () => {
  await expect(createPlatformCommunicationPublicationSchedule(input)).resolves.toMatchObject({ scheduleId: report.id });
  expect(db.writeMeta).toHaveBeenCalledWith({
    where: { tenantId: input.tenantId, id: input.communicationId, updatedAt: now },
    data: { orchestrationMetaJson: {
      purpose: "CLUB_INFORMATION", emailSenderIdentityId: "fictional-sender",
      scheduling: { mode: "SCHEDULED", scheduledAt: "2026-12-27T16:00:00.000Z", timezone: "Europe/Zurich" },
    } },
  });
  expect(db.create).toHaveBeenCalledOnce();
});

it("rejects a changed draft without creating a schedule or erasing the latest purpose", async () => {
  db.writeMeta.mockResolvedValue({ count: 0 });
  await expect(createPlatformCommunicationPublicationSchedule(input)).rejects.toThrow("geändert");
  expect(db.create).not.toHaveBeenCalled();
});

it("reuses a cancelled schedule with a new deadline and a fresh delivery attempt", async () => {
  db.readSchedule.mockResolvedValue({ ...report, status: "CANCELLED" });
  await expect(createPlatformCommunicationPublicationSchedule(input)).resolves.toMatchObject({ scheduleId: report.id });
  expect(db.create).not.toHaveBeenCalled();
  expect(db.update).toHaveBeenCalledWith({
    where: { tenantId: input.tenantId, id: report.id, status: "CANCELLED", updatedAt: now },
    data: expect.objectContaining({ status: "SCHEDULED", attemptCount: 0, lastFailureReason: null, cancelledAt: null }),
  });
});

it("rejects attempts to replace a currently processing delivery", async () => {
  db.readSchedule.mockResolvedValue({ ...report, status: "PROCESSING" });
  await expect(createPlatformCommunicationPublicationSchedule(input)).rejects.toThrow("Versandtermin");
  expect(db.tx).not.toHaveBeenCalled();
});

it("allows cancellation of an old advertising schedule and preserves its purpose", async () => {
  db.readSchedule.mockResolvedValue(report);
  db.message.mockResolvedValue({ ...base, orchestrationMetaJson: { purpose: "PARTNER_ADVERTISING" } });
  await cancelPlatformCommunicationPublicationSchedule(input);
  expect(db.writeMeta).toHaveBeenCalledWith(expect.objectContaining({
    data: { orchestrationMetaJson: expect.objectContaining({ purpose: "PARTNER_ADVERTISING" }) },
  }));
  expect(db.update).toHaveBeenCalledWith(expect.objectContaining({
    where: { status: "SCHEDULED", id: report.id, tenantId: input.tenantId, updatedAt: now },
    data: expect.objectContaining({ status: "CANCELLED" }),
  }));
});
