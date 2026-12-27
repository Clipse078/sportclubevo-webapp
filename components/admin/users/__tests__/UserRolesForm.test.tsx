// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import UserRolesForm from "../UserRolesForm";

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const initialRoles = [
  { id: "role-a", key: "super_admin", name: "Old admin label", description: null },
  { id: "role-b", key: "viewer", name: "Lesen", description: null },
];
function start(targetActive = true) {
  render(<UserRolesForm userId="fictional-user" initialRoles={initialRoles}
    targetActive={targetActive} initialSelectedRoleIds={["role-a", "hidden-historical"]} />);
}
const save = () => screen.getByRole("button", { name: "Rollen speichern" }) as HTMLButtonElement;

it("preserves a hidden historical assignment and sends the reviewed set", async () => {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ roleIds: ["role-a", "role-b", "hidden-historical"] }) });
  start();
  expect(save().disabled).toBe(true);
  expect(screen.getByRole("switch", { name: "SCE Superadmin" })).toBeTruthy();
  fireEvent.click(screen.getByRole("switch", { name: "Lesen" }));
  fireEvent.click(save());
  await screen.findByRole("status");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    roleIds: ["role-a", "hidden-historical", "role-b"],
    expectedRoleIds: ["role-a", "hidden-historical"],
  });
  expect(save().disabled).toBe(true);
});

it("locks an in-flight edit, then requires review instead of overwriting after conflict", async () => {
  let finish!: (value: unknown) => void;
  fetchMock.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  start();
  fireEvent.click(screen.getByRole("switch", { name: "Lesen" }));
  fireEvent.click(save());
  expect(screen.getAllByRole("switch").every(el => (el as HTMLInputElement).disabled)).toBe(true);
  finish({ ok: false, json: async () => ({ code: "STALE_REVIEW", error: "Bitte neu laden." }) });
  await screen.findByRole("alert");
  expect(save().disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Neu laden und prüfen" })).toBeTruthy();
});

it("cannot add a role to an inactive account", () => {
  start(false);
  expect((screen.getByRole("switch", { name: "Lesen" }) as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole("switch", { name: "SCE Superadmin" }) as HTMLInputElement).disabled).toBe(false);
});
