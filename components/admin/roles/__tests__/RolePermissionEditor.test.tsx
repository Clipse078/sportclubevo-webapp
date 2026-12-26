// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import RolePermissionEditor from "../RolePermissionEditor";

const f = vi.hoisted(() => ({ refresh: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: f.refresh }) }));

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("fetch", f.fetch); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function start() {
  render(<RolePermissionEditor roleId="synthetic-role" roleName="Synthetic"
    initialAssignedKeys={["users.view"]} moduleGroups={[{ module: "USERS", permissions: [
      { id: "permission-view", key: "users.view", name: "Benutzer lesen", module: "USERS" },
      { id: "permission-manage", key: "users.manage", name: "Benutzer verwalten", module: "USERS" },
    ] }]} />);
  fireEvent.click(screen.getByRole("switch", { name: /Benutzer verwalten/ }));
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
}

it("sends reviewed platform permissions and locks controls while saving", async () => {
  f.fetch.mockResolvedValue({ ok: true, json: async () => ({ permissionKeys: ["users.view", "users.manage"] }) });
  start();
  await waitFor(() => expect(f.refresh).toHaveBeenCalled());
  expect(JSON.parse(f.fetch.mock.calls[0][1].body)).toEqual({
    permissionKeys: ["users.view", "users.manage"], expectedPermissionKeys: ["users.view"],
  });
  expect((screen.getByRole("button", { name: "Gespeichert" }) as HTMLButtonElement).disabled).toBe(true);
});

it("requires a fresh review after a stale save instead of permitting another overwrite", async () => {
  f.fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: "Neue Prüfung erforderlich." }) });
  start();
  await screen.findByRole("alert");
  expect(screen.getAllByRole("switch").every(el => (el as HTMLInputElement).disabled)).toBe(true);
  expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Neu laden und prüfen" })).toBeTruthy();
  expect(f.fetch).toHaveBeenCalledTimes(1);
  expect(f.refresh).not.toHaveBeenCalled();
});
