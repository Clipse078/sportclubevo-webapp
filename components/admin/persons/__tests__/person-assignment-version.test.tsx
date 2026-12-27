/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PersonAssignmentsTab from "../PersonAssignmentsTab";
import { personAssignmentVersion } from "@/lib/people/functions";
import type { PersonAssignment } from "@/lib/people/queries";

const refresh = vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
const row = {
  id:"assignment-test", tenantId:"tenant-test", orgUnitId:"unit-test", teamId:null, seasonId:null,
  functionKey:"VORSTANDSMITGLIED", notes:null, status:"ACTIVE",
  createdAt:new Date("2026-12-01"), updatedAt:new Date("2026-12-20T09:13:00.000Z"),
  orgUnit:{id:"unit-test",name:"Testbereich",key:"test"}, team:null, season:null,
} as PersonAssignment;
const props = {personId:"person-test",assignments:[row],canManage:true,orgUnits:[row.orgUnit!],teams:[],activeSeason:null};
afterEach(()=>{cleanup();vi.unstubAllGlobals();refresh.mockReset();});

describe("Person assignment change versions",()=>{
  it("serializes dates and refuses invalid or absent values",()=>{
    expect(personAssignmentVersion(row.updatedAt)).toBe("2026-12-20T09:13:00.000Z");
    expect(personAssignmentVersion("2026-12-20T09:13:00.000Z")).toBe("2026-12-20T09:13:00.000Z");
    expect(personAssignmentVersion("not a date")).toBeUndefined();
    expect(personAssignmentVersion(null)).toBeUndefined();
  });
  it("binds edit to the opened version and refreshes after conflict",async()=>{
    const fetch = vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:"Zwischenzeitlich geändert."})});
    vi.stubGlobal("fetch",fetch);
    render(<PersonAssignmentsTab {...props}/>);
    fireEvent.click(screen.getByTitle("Bearbeiten"));
    fireEvent.change(screen.getByLabelText("Notizen"),{target:{value:"Testnotiz"}});
    fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
    await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({expectedVersion:"2026-12-20T09:13:00.000Z",notes:"Testnotiz"});
    expect(await screen.findByRole("alert")).toHaveTextContent("Zwischenzeitlich geändert.");
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("binds removal to the opened version and displays refusal",async()=>{
    const fetch = vi.fn().mockResolvedValue({ok:false,status:409,json:async()=>({error:"Zwischenzeitlich geändert."})});
    vi.stubGlobal("fetch",fetch);
    const {rerender}=render(<PersonAssignmentsTab {...props}/>);
    fireEvent.click(screen.getByTitle("Zuordnung entfernen"));
    const dialog=screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button",{name:"Zuordnung entfernen"}));
    await waitFor(()=>expect(fetch).toHaveBeenCalledWith("/api/people/person-test/assignments/assignment-test?version=2026-12-20T09%3A13%3A00.000Z",{method:"DELETE"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("Zwischenzeitlich geändert.");
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getAllByText("Testbereich").length).toBeGreaterThan(0);
    fireEvent.click(within(dialog).getByRole("button",{name:"Abbrechen"}));
    rerender(<PersonAssignmentsTab {...props} assignments={[]}/>);
    expect(screen.queryByText("Testbereich")).not.toBeInTheDocument();
  });
  it("hides manage actions for read-only users",()=>{
    render(<PersonAssignmentsTab {...props} canManage={false}/>);
    expect(screen.queryByTitle("Bearbeiten")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Zuordnung entfernen")).not.toBeInTheDocument();
  });
});
