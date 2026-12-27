/**
 * @vitest-environment jsdom
 * VL access / People & Access inline journey (no modal-drawer)
 */

import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantUsersSearchableList from "@/components/admin/users/TenantUsersSearchableList";
import type { TenantUserItem } from "@/lib/users/queries";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const baseUser: TenantUserItem = {
  userId: "u-fixture",
  firstName: "Alex",
  lastName: "Beispiel",
  name: "Alex Beispiel",
  email: "alex@example.invalid",
  userIsActive: true,
  membershipIsActive: true,
  joinedAt: new Date("2024-01-01"),
  lastLoginAt: new Date("2025-01-01"),
  roles: [{ id: "r-president", name: "Präsident (Pilot)", key: "pilot_praesident" }],
  scopedRoles: [],
  platformRoles: [],
  isPlatformSystemIdentity: false,
  linkedPersonId: "p1",
  linkedPersonName: "Alex Beispiel",
  pendingInvitation: false,
};

describe("SCE-ADMIN-ACCESS-UX-01R6 — inline people-access", () => {
  it("uses compact status summary instead of five KPI cards", () => {
    render(
      <TenantUsersSearchableList
        initialUsers={[baseUser]}
        personsWithoutUser={[]}
        currentUserId="u-admin"
        canInvite={false}
      />,
    );
    expect(screen.getByTestId("people-access-status-summary")).toBeTruthy();
    expect(screen.queryByText("aktive Zugänge")).toBeNull();
  });

  it("expands inline overview without Sheet/Dialog on row activate", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ summary: [], permissionKeys: ["meetings.view"] }),
      })) as unknown as typeof fetch,
    );
    const { container } = render(
      <TenantUsersSearchableList
        initialUsers={[baseUser]}
        personsWithoutUser={[]}
        currentUserId="u-admin"
        canInvite={false}
        canManage
        wizardConfig={{
          availableRoles: [],
          availableOrgUnits: [],
          permissionModuleGroups: [],
          clubAdminRoleKey: "club_admin__test",
          privilegedRoleIds: [],
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("people-access-row-u-fixture"));
    expect(screen.getByTestId("people-access-inline-overview-u-fixture")).toBeTruthy();
    expect(container.querySelector('[data-state="open"]')).toBeNull();
  });
});

it("limits the combined access list after searching all accounts and people", () => {
  const users = Array.from({ length: 49 }, (_, i) => ({
    ...baseUser, userId: "user-" + i, name: "Test " + i, email: i + "@example.invalid",
  }));
  const people = Array.from({ length: 52 }, (_, i) => ({
    personId: "p-" + i, name: "Person " + i, firstName: "Person", lastName: String(i),
    email: null, imageUrl: null,
  }));
  const { getByText, getByLabelText, queryByTestId } = render(
    <TenantUsersSearchableList initialUsers={users} personsWithoutUser={people}
      currentUserId="admin" canInvite={false} />,
  );
  // The current default shows active accounts only. Explicitly select all
  // before testing combined person/account pagination.
  expect(queryByTestId("people-access-person-row-p-0")).toBeNull();
  fireEvent.change(getByLabelText("Status filtern"), { target: { value: "all" } });
  expect(getByText("50 von 101 angezeigt")).toBeTruthy();
  expect(queryByTestId("people-access-person-row-p-0")).toBeTruthy();
  expect(queryByTestId("people-access-person-row-p-1")).toBeNull();
  fireEvent.click(getByText("Weitere anzeigen"));
  expect(getByText("100 von 101 angezeigt")).toBeTruthy();
  expect(queryByTestId("people-access-person-row-p-51")).toBeNull();
  const search = getByLabelText("Personen suchen");
  fireEvent.change(search, { target: { value: "Person 51" } });
  expect(queryByTestId("people-access-person-row-p-51")).toBeTruthy();
  fireEvent.change(search, { target: { value: "" } });
  expect(getByText("50 von 101 angezeigt")).toBeTruthy();
});
