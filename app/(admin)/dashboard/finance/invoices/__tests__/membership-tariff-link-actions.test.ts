import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { InvoiceError } from "@/lib/finance/invoicing/service";
import { loadMembershipTariffLinkSettings, saveMembershipTariffLink, closeMembershipTariffLink } from "../membership-tariff-link-actions";

const state = vi.hoisted(() => ({ context: vi.fn(), read: vi.fn(), create: vi.fn(), end: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { fixture: true } }));
vi.mock("@/lib/finance/invoicing/access", () => ({ invoiceContext: state.context }));
vi.mock("@/lib/finance/invoicing/membership-tariff-links", () => ({
  readMembershipTariffLinkSettings: state.read,
  createMembershipTariffLink: state.create,
  endMembershipTariffLink: state.end,
}));

const ctx = { tenantId: "synthetic-a", userId: "synthetic-user", permissionKeys: new Set([
  PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_ADMIN, PERMISSIONS.PEOPLE_VIEW,
]) };
beforeEach(() => {
  state.context.mockReset().mockResolvedValue({ ctx });
  state.read.mockReset().mockResolvedValue({ categories: [], links: [] });
  state.create.mockReset().mockResolvedValue({ id: "synthetic-link" });
  state.end.mockReset().mockResolvedValue({ id: "synthetic-link" });
});

it("requires exact active tenant and People authority before any service access", async () => {
  for (const tenantId of ["synthetic-b", "synthetic-a"]) {
    state.context.mockResolvedValue({ ctx: { ...ctx, ...(tenantId === "synthetic-a" ? { deniedPermissionKeys: new Set([PERMISSIONS.PEOPLE_VIEW]) } : {}) } });
    expect(await loadMembershipTariffLinkSettings(tenantId)).toMatchObject({ ok: false, reason: "denied" });
    expect(await saveMembershipTariffLink(tenantId, {})).toMatchObject({ ok: false, reason: "denied" });
    expect(await closeMembershipTariffLink(tenantId, {})).toMatchObject({ ok: false, reason: "denied" });
  }
  expect(state.read).not.toHaveBeenCalled();
  expect(state.create).not.toHaveBeenCalled();
  expect(state.end).not.toHaveBeenCalled();
});

it("withholds a settings read on a later account switch or explicit denial", async () => {
  state.context.mockResolvedValueOnce({ ctx }).mockResolvedValueOnce({ ctx: { ...ctx, userId: "another-synthetic-user" } });
  expect(await loadMembershipTariffLinkSettings(ctx.tenantId)).toMatchObject({ ok: false, reason: "denied" });
  state.context.mockResolvedValueOnce({ ctx }).mockResolvedValueOnce({ ctx: { ...ctx, deniedPermissionKeys: new Set([PERMISSIONS.PEOPLE_VIEW]) } });
  expect(await loadMembershipTariffLinkSettings(ctx.tenantId)).toMatchObject({ ok: false, reason: "denied" });
  expect(state.read).toHaveBeenCalledTimes(2);
});

it("uses the current service context and does not return unexpected internal errors", async () => {
  const input = { categoryId: "synthetic-category", tariffId: "synthetic-tariff" };
  expect(await saveMembershipTariffLink(ctx.tenantId, input)).toEqual({ ok: true, data: { id: "synthetic-link" } });
  expect(state.create).toHaveBeenCalledExactlyOnceWith({ fixture: true }, ctx, input);
  state.end.mockRejectedValueOnce(new Error("internal fixture detail"));
  const result = await closeMembershipTariffLink(ctx.tenantId, input);
  expect(result).toMatchObject({ ok: false, reason: "unavailable" });
  expect(JSON.stringify(result)).not.toContain("internal fixture detail");
  state.create.mockRejectedValueOnce(new InvoiceError("Keine Berechtigung für Mitgliedschaftstypen."));
  expect(await saveMembershipTariffLink(ctx.tenantId, input)).toMatchObject({ ok: false, reason: "denied" });
});
