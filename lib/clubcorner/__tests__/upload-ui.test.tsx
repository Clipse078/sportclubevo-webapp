// @vitest-environment jsdom
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {ClubcornerUpload} from "@/components/admin/persons/ClubcornerUpload";
import {MemberUpload} from "@/components/admin/persons/MemberUpload";
import type {ClubcornerUploadPreview} from "../upload-preview";
const action=vi.hoisted(()=>vi.fn());
vi.mock("@/app/(admin)/dashboard/mitglieder/import-actions",()=>({checkClubcorner:action,checkMembers:vi.fn()}));
const result=():ClubcornerUploadPreview=>({summary:{members:1,matchedPlayers:1,unresolvedPlayers:0,unresolvedAssignments:0,missingContact:0,players:1,trainers:0,staff:0,functionaries:0,referees:0,miniReferees:0,additionalMembers:0,playerRows:1,uniquePassNumbers:1,newPeople:1,existingPeople:0,identityConflicts:0,reviewPeople:0},rows:[{personId:"001",firstName:"Synthetic",lastName:"Example",imageUrl:null,identity:"new",hasContact:true,guardianCount:0,unresolvedAssignments:[],teams:[{kind:"player",name:"F2"}],reasons:[]}],page:1,pages:2,pageSize:50,unresolvedPlayers:[],unresolvedPlayerCount:0,requiresReview:false,executionReady:false});
afterEach(cleanup);beforeEach(()=>{action.mockReset();});
const file=(name:string)=>new File(["synthetic"],name,{type:"text/csv"});
function select(){fireEvent.change(screen.getByLabelText("Mitgliederverzeichnis"),{target:{files:[file("members.csv")]}});fireEvent.change(screen.getByLabelText("Spielerexport"),{target:{files:[file("players.csv")]}});}
it("requires both files, previews a private row and rechecks pagination",async()=>{
 action.mockResolvedValueOnce({ok:true,result:result()}).mockResolvedValueOnce({ok:true,result:{...result(),page:2}});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);
 expect((screen.getByRole("button",{name:"Dateien prüfen"}) as HTMLButtonElement).disabled).toBe(true);select();
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 expect(action).toHaveBeenCalledWith("tenant-a",expect.any(FormData),1);expect(screen.queryByRole("button",{name:/anlegen|speichern|übernehmen/i})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Weiter"}));await screen.findByText("Seite 2 von 2");expect(action).toHaveBeenLastCalledWith("tenant-a",expect.any(FormData),2);
 fireEvent.change(screen.getByLabelText("Mitgliederverzeichnis"),{target:{files:[file("replacement.csv")]}});expect(screen.queryByText("Synthetic Example")).toBeNull();
});
it("shows recoverable server denial and oversized-file feedback",async()=>{
 action.mockResolvedValueOnce({ok:false,message:"Keine Berechtigung für diese Vereinsdaten."});render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByRole("alert");expect(screen.getByRole("alert").textContent).toContain("Keine Berechtigung");
 const large=file("large.csv");Object.defineProperty(large,"size",{value:750001});fireEvent.change(screen.getByLabelText("Mitgliederverzeichnis"),{target:{files:[large]}});
 expect(screen.getByRole("alert").textContent).toContain("zu gross");expect((screen.getByRole("button",{name:"Dateien prüfen"}) as HTMLButtonElement).disabled).toBe(true);
});
it("switches from the existing importer to Clubcorner and back",async()=>{
 render(<MemberUpload tenantId="tenant-a" club="Synthetic Club" teams={[]} preview/>);
 fireEvent.click(screen.getByRole("button",{name:"Clubcorner-Dateien"}));expect(screen.getByLabelText("Spielerexport")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Zur CSV-Vorlage"}));await waitFor(()=>expect(screen.getByRole("link",{name:/CSV-Vorlage/})).toBeTruthy());
});

