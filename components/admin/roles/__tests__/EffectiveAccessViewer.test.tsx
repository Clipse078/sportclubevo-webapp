// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { UserEffectiveAccessView } from "@/lib/roles/effective-access";
import EffectiveAccessViewer from "../EffectiveAccessViewer";
import RoleAssignmentPanel from "../RoleAssignmentPanel";

const members = [
  { userId: "synthetic-a", firstName: "Example", lastName: "Alpha", email: "alpha@example.invalid" },
  { userId: "synthetic-b", firstName: "Example", lastName: "Beta", email: "beta@example.invalid" },
];
const fetchMock = vi.fn<typeof fetch>();
function result(idx: number, moduleLabel: string): Response {
  const member = members[idx]!;
  const view: UserEffectiveAccessView = {
    user: { id: member.userId, firstName: member.firstName, lastName: member.lastName, email: member.email },
    tenantId: "synthetic-tenant", membershipIsActive: true, assignedRoles: [], platformRoles: [],
    effectiveTenantPermissionKeys: [], effectivePlatformPermissionKeys: [],
    visibleNavItems: [{ label: moduleLabel, href: "/synthetic" }], deniedNavItems: [],
  };
  return Response.json({view});
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

it("keeps assignment selected but requests no access details before explicit selection", () => {
  const member = members[0]!;
  render(<><RoleAssignmentPanel initialMembers={[{...member, roleIds: []}]} roles={[]} />
    <EffectiveAccessViewer members={[member]} /></>);
  expect(screen.getAllByRole("button", {name: /Example Alpha/, pressed: true})).toHaveLength(1);
  expect(screen.getAllByRole("button", {name: /Example Alpha/, pressed: false})).toHaveLength(1);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("never shows a late earlier member result under the new selection", async () => {
  let finishEarlier!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(new Promise(resolve => { finishEarlier = resolve; }))
    .mockResolvedValueOnce(result(1, "Current module"));
  render(<EffectiveAccessViewer members={members} />);
  const alpha = screen.getByRole("button", {name: /Example Alpha/});
  const beta = screen.getByRole("button", {name: /Example Beta/});
  expect(alpha).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(alpha);
  const oldSignal = fetchMock.mock.calls[0]?.[1]?.signal;
  expect(screen.getByRole("status")).toHaveTextContent("Wird geladen");
  fireEvent.click(beta);
  expect(oldSignal?.aborted).toBe(true);
  expect(await screen.findByText("Current module")).toBeVisible();
  await act(async () => finishEarlier(result(0, "Stale private module")));
  expect(screen.queryByText("Stale private module")).toBeNull();
  expect(screen.getByText("Current module")).toBeVisible();
  expect(beta).toHaveAttribute("aria-pressed", "true");
});

it("retains no earlier details after a current permission denial or mismatched response", async () => {
  fetchMock.mockResolvedValueOnce(result(0, "Previous detail"))
    .mockResolvedValueOnce(Response.json({error: "Personendetails sind nicht freigegeben."}, {status: 403}))
    .mockResolvedValueOnce(result(0, "Wrong member detail"));
  render(<EffectiveAccessViewer members={members} />);
  fireEvent.click(screen.getByRole("button", {name: /Example Alpha/}));
  expect(await screen.findByText("Previous detail")).toBeVisible();
  fireEvent.click(screen.getByRole("button", {name: /Example Beta/}));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("nicht freigegeben"));
  expect(screen.queryByText("Previous detail")).toBeNull();
  fireEvent.click(screen.getByRole("button", {name: /Example Beta/}));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("nicht geprüft"));
  expect(screen.queryByText("Wrong member detail")).toBeNull();
});

it("hides results when a member is removed and aborts pending requests on unmount", async () => {
  fetchMock.mockResolvedValueOnce(result(0, "Removed member detail")).mockReturnValueOnce(new Promise(() => {}));
  const {rerender, unmount} = render(<EffectiveAccessViewer members={members} />);
  fireEvent.click(screen.getByRole("button", {name: /Example Alpha/}));
  expect(await screen.findByText("Removed member detail")).toBeVisible();
  rerender(<EffectiveAccessViewer members={[members[1]!]} />);
  expect(screen.queryByText("Removed member detail")).toBeNull();
  fireEvent.click(screen.getByRole("button", {name: /Example Beta/}));
  const signal = fetchMock.mock.calls[1]?.[1]?.signal;
  unmount();
  expect(signal?.aborted).toBe(true);
});
