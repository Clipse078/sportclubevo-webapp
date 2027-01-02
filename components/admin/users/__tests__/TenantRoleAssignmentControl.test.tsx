/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

import TenantRoleAssignmentControl from "@/components/admin/users/TenantRoleAssignmentControl";

beforeEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});

describe("TenantRoleAssignmentControl", () => {
  it("maps Forbidden to a German explanation and keeps pending toggles", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
    );

    render(
      <TenantRoleAssignmentControl
        tenantId="tenant-1"
        userId="user-1"
        canManage
        initialRoleIds={["role-a"]}
        availableRoles={[
          { id: "role-a", name: "Präsident (Pilot)", isSystem: false },
          { id: "role-b", name: "Vorstandsmitglied", isSystem: false },
        ]}
      />,
    );

    fireEvent.click(screen.getByLabelText(/Vorstandsmitglied aktivieren/));
    fireEvent.click(screen.getByRole("button", { name: /Änderungen speichern/ }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Keine Berechtigung/i);
    });

    expect(screen.getByRole("switch", { name: /Vorstandsmitglied/ })).toBeChecked();
    expect(refresh).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it("shows unsaved hint while selection differs from persisted assignments", () => {
    render(
      <TenantRoleAssignmentControl
        tenantId="tenant-1"
        userId="user-1"
        canManage
        initialRoleIds={["role-a"]}
        availableRoles={[
          { id: "role-a", name: "Rolle A", isSystem: false },
          { id: "role-b", name: "Rolle B", isSystem: false },
        ]}
      />,
    );

    fireEvent.click(screen.getByLabelText(/Rolle B aktivieren/));
    expect(screen.getByText(/Nicht gespeicherte Auswahl/)).toBeInTheDocument();
  });
  it("keeps a same-scope draft but resets on person, tenant or persisted-role changes", () => {
    const roles = [{ id:"role-a", name:"Rolle A", isSystem:false }, { id:"role-b", name:"Rolle B", isSystem:false }];
    const view = (tenantId:string,userId:string,initialRoleIds:string[]) => <TenantRoleAssignmentControl tenantId={tenantId} userId={userId} canManage availableRoles={[...roles]} initialRoleIds={initialRoleIds} />;
    const { rerender } = render(view("tenant-1","user-1",["role-a"]));
    const roleB = () => screen.getByRole("switch",{name:/Rolle B/});
    fireEvent.click(roleB());
    rerender(view("tenant-1","user-1",["role-a"]));
    expect(roleB()).toBeChecked();
    rerender(view("tenant-1","user-2",[]));
    expect(roleB()).not.toBeChecked();
    fireEvent.click(roleB());
    rerender(view("tenant-2","user-2",[]));
    expect(roleB()).not.toBeChecked();
    expect(screen.queryByText(/Nicht gespeicherte Auswahl/)).not.toBeInTheDocument();
    rerender(view("tenant-2","user-2",["role-b"]));
    expect(roleB()).toBeChecked();
  });
  it("aborts pending save and ignores its late reply after a scope change", async () => {
    let resolve!: (value:Response) => void;
    const fetchMock=vi.spyOn(globalThis,"fetch").mockImplementation(() => new Promise(r=>{resolve=r;}));
    const roles=[{id:"role-a",name:"Rolle A",isSystem:false}];
    const view=(userId:string)=><TenantRoleAssignmentControl tenantId="tenant-1" userId={userId} canManage availableRoles={roles} initialRoleIds={[]} />;
    const {rerender}=render(view("user-1"));
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button",{name:/Änderungen speichern/}));
    await waitFor(()=>expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({roleIds:["role-a"],expectedTenantId:"tenant-1"});
    const signal=fetchMock.mock.calls[0][1]?.signal;
    rerender(view("user-2"));
    expect(signal?.aborted).toBe(true);
    await act(async()=>{resolve(new Response(JSON.stringify({success:true}),{status:200}));});
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).not.toBeChecked();
  });
});