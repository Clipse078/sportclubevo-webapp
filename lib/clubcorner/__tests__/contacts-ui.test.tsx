// @vitest-environment jsdom
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {PersonImportedContacts} from "@/components/admin/persons/PersonImportedContacts";
import {ClubcornerImportHistory} from "@/components/admin/persons/ClubcornerImportHistory";
const {contacts,history}=vi.hoisted(()=>({contacts:vi.fn(),history:vi.fn()}));
vi.mock("@/app/(admin)/dashboard/persons/import-contact-actions",()=>({readPersonImportedContacts:contacts}));
vi.mock("@/app/(admin)/dashboard/mitglieder/import-actions",()=>({readClubcornerHistory:history}));
afterEach(cleanup);beforeEach(()=>{contacts.mockReset();history.mockReset();});
const data=()=>({version:1,emails:{private:"private@example.invalid",business:"work@example.invalid"},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"Example Road 12A",additional:"Flat 3",postalCode:"0012 AB",city:"Example",region:"",country:"Netherlands"},guardians:[]});
it("does not request or display source data without contact permission",()=>{
 render(<PersonImportedContacts personId="person" canViewContact={false}/>);expect(contacts).not.toHaveBeenCalled();expect(screen.queryByText("Importierte Kontaktquellen")).toBeNull();
});
it("displays permitted source fields and hides stale records when the person changes",async()=>{
 contacts.mockResolvedValueOnce({ok:true,available:true,timezone:"UTC",records:[{id:"snapshot",createdAt:"2026-12-14T10:00:00Z",sourceLabel:"Synthetic source",contacts:data()}]}).mockReturnValueOnce(new Promise(()=>{}));
 const view=render(<PersonImportedContacts personId="person-a" canViewContact/>);expect(contacts).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Kontaktquellen laden"}));await screen.findByText("private@example.invalid");expect(screen.getByText("0012 AB")).toBeTruthy();
 view.rerender(<PersonImportedContacts personId="person-b" canViewContact/>);expect(screen.queryByText("private@example.invalid")).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Kontaktquellen laden"}));expect(screen.getByRole("status")).toBeTruthy();
});
it("loads completed history on demand with legacy and empty states",async()=>{
 history.mockResolvedValueOnce({ok:true,available:true,timezone:"UTC",entries:[],nextBefore:null}).mockResolvedValueOnce({ok:true,available:true,timezone:"UTC",entries:[{id:"run",createdAt:"2026-12-14T10:00:00Z",createdPeople:2,matchedPeople:1,summary:null}],nextBefore:null});
 render(<ClubcornerImportHistory tenantId="tenant-a"/>);expect(history).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Importverlauf laden"}));await screen.findByText("Keine abgeschlossenen Importe vorhanden.");
 fireEvent.click(screen.getByRole("button",{name:"Importverlauf laden"}));await screen.findByText("2 neue Personen · 1 bestehende Person");expect(screen.getByText("Weitere Zählwerte sind für diesen Import nicht vorhanden.")).toBeTruthy();expect(history).toHaveBeenLastCalledWith("tenant-a",undefined);
});
