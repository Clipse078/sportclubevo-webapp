// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import RoleManagementCard from "../RoleManagementCard";
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const role = { id: "synthetic-role", key: "fixture_profile", name: "Fiktives Profil", description: null,
  canAccessVereinsleitung: false, canAttendVereinsleitungMeetings: false, updatedAt: "2026-12-27T00:00:00.000Z" };
it("sends the reviewed revision and freezes a stale role instead of overwriting", async () => {
  fetchMock.mockResolvedValue({ ok: false, json: async () => ({ code: "STALE_REVIEW", error: "Neu prüfen" }) });
  render(<RoleManagementCard initialRoles={[role]} />);
  fireEvent.click(screen.getByRole("switch", { name: "Zugriff auf Vereinsleitung" }));
  fireEvent.click(screen.getByRole("button", { name: "Rolle speichern" }));
  await screen.findByRole("alert");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    expectedUpdatedAt: role.updatedAt, name: role.name, description: "", canAccessVereinsleitung: true,
    canAttendVereinsleitungMeetings: false,
  });
  expect((screen.getByRole("button", { name: "Rolle speichern" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Neu laden und prüfen" })).toBeTruthy();
});
