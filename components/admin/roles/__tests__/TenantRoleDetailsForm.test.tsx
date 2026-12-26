// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TenantRoleDetailsForm from "../TenantRoleDetailsForm";

const f = vi.hoisted(() => ({ refresh: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: f.refresh }) }));
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("fetch", f.fetch); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const baseline = { expectedUpdatedAt: "2026-12-27T00:00:00.000Z", expectedPermissionKeys: ["teams.manage"] };
function start(archived = true) {
  render(<TenantRoleDetailsForm roleId="role" initialName="Funktion" initialDescription={null}
    initialUpdatedAt={baseline.expectedUpdatedAt} initialPermissionKeys={baseline.expectedPermissionKeys}
    isArchived={archived} isSystem={false} />);
}
it("requires explicit reactivation review and sends the original permission baseline", async () => {
  f.fetch.mockResolvedValue({ ok: true, json: async () => ({ role: { updatedAt: "2026-12-27T00:01:00.000Z", permissionKeys: ["teams.manage"] } }) });
  start();
  fireEvent.click(screen.getByRole("button", { name: "Reaktivieren" }));
  expect(f.fetch).not.toHaveBeenCalled();
  expect(screen.getByText(/Bestehende Zuweisungen können/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ja, reaktivieren" }));
  await waitFor(() => expect(f.refresh).toHaveBeenCalled());
  expect(JSON.parse(f.fetch.mock.calls[0][1].body)).toEqual({ ...baseline, isArchived: false });
});
it("locks the reviewed form on stale state and requires reload", async () => {
  f.fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ code: "STALE_REVIEW", error: "Bitte erneut prüfen." }) });
  start(false);
  fireEvent.change(screen.getByLabelText("Rollenname"), { target: { value: "Edited" } });
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Neu laden und prüfen" })).toBeTruthy();
  expect((screen.getByLabelText("Rollenname") as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Archivieren" }) as HTMLButtonElement).disabled).toBe(true);
  expect(f.refresh).not.toHaveBeenCalled();
});
