import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { NotificationType } from "@prisma/client";
import { GET, PUT } from "@/app/api/notifications/preferences/route";
import { resolveEffectivePreference } from "../defaults";

const db = vi.hoisted(() => ({ context: vi.fn(), findMany: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { userNotificationPreference: { findMany: db.findMany, upsert: db.upsert } },
}));
vi.mock("../server-context", () => ({ getNotificationRecipientContext: db.context }));

const actor = { tenantId: "club", userId: "reader" };
const save = (body: unknown) => PUT(new NextRequest("http://localhost/api/notifications/preferences", {
  method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body),
}));

describe("notification channel settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.context.mockResolvedValue(actor);
    db.findMany.mockResolvedValue([]);
    db.upsert.mockImplementation(async ({ create }) => create);
  });

  it("can save every displayed row and only saves to the authenticated account", async () => {
    const { preferences } = await (await GET()).json();
    expect(preferences.map((row: { notificationType: string }) => row.notificationType).sort())
      .toEqual(Object.values(NotificationType).sort());
    expect(db.findMany).toHaveBeenCalledWith({ where: actor });
    for (const pref of preferences) {
      const response = await save({ ...pref, tenantId: "other", userId: "someone", pushEnabled: !pref.pushEnabled });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ preference: pref });
      expect(db.upsert).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { tenantId_userId_notificationType: { ...actor, notificationType: pref.notificationType } },
        create: { ...actor, ...pref },
      }));
    }
    expect(db.upsert).toHaveBeenCalledTimes(preferences.length);
  });

  it.each(["TARGET_ASSIGNED", "STRATEGY_ASSIGNED", "SPONSOR_INVOICE_WORKFLOW"])("keeps %s in-app only", async (notificationType) => {
    const response = await save({ notificationType, inAppEnabled: false, emailEnabled: true, pushEnabled: true });
    const expected = { inAppEnabled: false, emailEnabled: false, pushEnabled: false };
    expect(await response.json()).toEqual({ preference: { notificationType, ...expected } });
    expect(db.upsert.mock.calls[0]?.[0].update).toEqual(expected);
  });

  it("keeps existing push opt-outs when adjusting an email setting", async () => {
    db.upsert.mockImplementationOnce(async ({ create }) => ({ ...create, pushEnabled: false }));
    const response = await save({ notificationType: "TEAM_ALERT_PUBLISHED", inAppEnabled: true, emailEnabled: false });
    expect(db.upsert.mock.calls[0]?.[0].update).not.toHaveProperty("pushEnabled");
    expect((await response.json()).preference.pushEnabled).toBe(false);
  });

  it("does not grant push on old two-channel records", () => {
    const stored = { inAppEnabled: false, emailEnabled: true };
    expect(resolveEffectivePreference("TEAM_ALERT_PUBLISHED", stored).pushEnabled).toBe(false);
    expect(resolveEffectivePreference("TEAM_ALERT_PUBLISHED", { ...stored, pushEnabled: true }).pushEnabled).toBe(true);
  });

  it("rejects malformed and unsupported values before writing", async () => {
    for (const invalid of ["{", null, [], { notificationType: "TASK_COMMENT", inAppEnabled: "true", emailEnabled: false },
      ...["UNKNOWN", "constructor", "__proto__"].map(notificationType => ({
        notificationType, inAppEnabled: true, emailEnabled: true,
      }))]) {
      expect((await save(invalid)).status).toBe(400);
    }
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("denies anonymous requests without reading or saving settings", async () => {
    db.context.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await save({})).status).toBe(401);
    expect(db.findMany).not.toHaveBeenCalled();
    expect(db.upsert).not.toHaveBeenCalled();
  });
});
