// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ClubcornerHeldRecords} from "@/components/admin/persons/ClubcornerHeldRecords";
import {readClubcornerImportHolds} from "@/app/(admin)/dashboard/mitglieder/import-actions";
vi.mock("@/app/(admin)/dashboard/mitglieder/import-actions",()=>({readClubcornerImportHolds:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const page=(p:number)=>({runId:"run",createdAt:"2026-12-15T12:00:00Z",membersSha256:"a".repeat(64),playersSha256:"b".repeat(64),total:51,heldPeople:50,heldPlayers:1,page:p,pages:2,rows:[{kind:"PERSON" as const,reference:"source-"+p,reasons:["missing-contact"]}]});
it("loads protected references only on request and paginates without creating or resolving people",async()=>{
 vi.mocked(readClubcornerImportHolds).mockResolvedValueOnce({ok:true,result:page(1)}).mockResolvedValueOnce({ok:true,result:page(2)});
 render(<ClubcornerHeldRecords tenantId="tenant" runId="run"/>);expect(readClubcornerImportHolds).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText("Zurückgestellte Datensätze ansehen"));fireEvent.click(screen.getByRole("button",{name:"Zurückgestellte Datensätze laden"}));
 await screen.findByText("PersonID: source-1");expect(readClubcornerImportHolds).toHaveBeenCalledWith("tenant","run",1);
 fireEvent.click(screen.getByRole("button",{name:"Weiter"}));await screen.findByText("PersonID: source-2");expect(screen.queryByText("PersonID: source-1")).toBeNull();
 expect(screen.queryByRole("button",{name:/übernehmen|freigeben|senden/i})).toBeNull();
});
it("clears previous protected rows after a failed read and permits a retry",async()=>{
 vi.mocked(readClubcornerImportHolds).mockResolvedValueOnce({ok:true,result:page(1)}).mockResolvedValueOnce({ok:false});
 render(<ClubcornerHeldRecords tenantId="tenant" runId="run"/>);fireEvent.click(screen.getByText("Zurückgestellte Datensätze ansehen"));fireEvent.click(screen.getByRole("button",{name:"Zurückgestellte Datensätze laden"}));await screen.findByText("PersonID: source-1");
 fireEvent.click(screen.getByRole("button",{name:"Weiter"}));await screen.findByRole("alert");expect(screen.queryByText("PersonID: source-1")).toBeNull();
});
