// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TenantRolePermissionEditor from "../TenantRolePermissionEditor";

const f = vi.hoisted(() => ({ refresh: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: f.refresh }) }));
vi.mock("@/components/admin/roles/PermissionMatrixFields", () => ({
  default: ({ selectedKeys, onChange, disabled }: {
    selectedKeys: Set<string>; onChange: (keys: Set<string>) => void; disabled: boolean;
  }) => <button type="button" role="switch" aria-checked={selectedKeys.has("events.view")} disabled={disabled}
    onClick={() => onChange(new Set(["events.view"]))}>Veranstaltungen lesen</button>,
}));

beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("fetch", f.fetch); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function start() {
  render(<TenantRolePermissionEditor roleId="role" roleName="Funktion" isArchived={false}
    moduleGroups={[]} initialAssignedKeys={["teams.view"]} lockedKeys={[]} />);
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
}

it("sends the original reviewed keys as well as the requested replacement", async () => {
  f.fetch.mockResolvedValue({
    ok: true, json: async () => ({ permissionKeys: ["events.view"] }),
  });
  start();
  await waitFor(() => expect(f.refresh).toHaveBeenCalled());
  expect(JSON.parse(f.fetch.mock.calls[0][1].body)).toEqual({
    permissionKeys: ["events.view"], expectedPermissionKeys: ["teams.view"],
  });
  expect((screen.getByRole("button", { name: "Gespeichert" }) as HTMLButtonElement).disabled).toBe(true);
});

it("locks the stale editor and requires reload instead of repeating a conflicting write", async () => {
  f.fetch.mockResolvedValue({
    ok: false, status: 409, json: async () => ({ error: "Bitte neu laden und prüfen." }),
  });
  start();
  await screen.findByRole("alert");
  expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Neu laden" })).toBeTruthy();
  expect(f.fetch).toHaveBeenCalledTimes(1);
  expect(f.refresh).not.toHaveBeenCalled();
});
