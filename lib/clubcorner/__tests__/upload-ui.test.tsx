// @vitest-environment jsdom
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {memberHeaders,playerHeaders} from "../parse-exports";
import {ClubcornerUpload} from "@/components/admin/persons/ClubcornerUpload";
import {MemberUpload} from "@/components/admin/persons/MemberUpload";
import type {ClubcornerUploadPreview} from "../upload-preview";
const checkCsv=vi.hoisted(()=>vi.fn());
const action=vi.hoisted(()=>vi.fn());const confirmAction=vi.hoisted(()=>vi.fn());
vi.mock("@/app/(admin)/dashboard/mitglieder/import-actions",()=>({checkClubcorner:action,confirmClubcorner:confirmAction,checkMembers:checkCsv}));
const result=():ClubcornerUploadPreview=>({contactMode:"new-only",holdReview:{enabled:false,heldPeople:0,heldPlayers:0,includedPeople:1,includedNew:1,includedExisting:0},summary:{members:1,matchedPlayers:1,unresolvedPlayers:0,unresolvedAssignments:0,missingContact:0,players:1,trainers:0,staff:0,functionaries:0,referees:0,miniReferees:0,additionalMembers:0,playerRows:1,uniquePassNumbers:1,newPeople:1,existingPeople:0,identityConflicts:0,reviewPeople:0},rows:[{sourceRoles:["SPIELER"],personId:"001",firstName:"Synthetic",lastName:"Example",imageUrl:null,identity:"new",hasContact:true,guardianCount:0,roles:[],details:{membership:null,guardians:[],issues:[]},unresolvedAssignments:[],teams:[{kind:"player",name:"F2"}],reasons:[]}],page:1,pages:2,pageSize:50,unresolvedPlayers:[],unresolvedPlayerCount:0,roleReview:{sources:[],sourceCount:0,selected:[],orgUnits:[]},detailReview:{sources:[],sourceCount:0,selected:{membershipTypes:[],membershipStarts:[],guardians:[]},guardianOptions:[],guardianMatchCount:0,guardianQuery:""},teamReview:{options:[],sources:[],selected:[],sourceCount:0},requiresReview:false,executionReady:false});
afterEach(cleanup);beforeEach(()=>{checkCsv.mockReset();action.mockReset();confirmAction.mockReset();});
const file=(name:string)=>new File(["synthetic"],name,{type:"text/csv"});
it("requires explicit holding, rechecks changed selection and resets on replacement files",async()=>{
 const pending={...result(),executionAvailable:true,requiresReview:true};
 action.mockResolvedValueOnce({ok:true,result:pending}).mockResolvedValueOnce({ok:true,result:{...pending,requiresReview:false,holdReview:{enabled:true,heldPeople:1,heldPlayers:2,includedPeople:1,includedNew:1,includedExisting:0}}});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 const toggle=screen.getByRole("switch",{name:"Offene Datensätze für später zurückstellen"});expect(toggle.getAttribute("aria-checked")).toBe("false");
 fireEvent.click(toggle);expect((screen.getByRole("button",{name:"Zur Bestätigung"}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));await screen.findByText(/1 Personen zur Übernahme/);
 expect((action.mock.calls[1][1] as FormData).get("holdUnresolved")).toBe("true");
 expect((screen.getByRole("button",{name:"Zur Bestätigung"}) as HTMLButtonElement).disabled).toBe(false);
 fireEvent.change(screen.getByLabelText("Spielerexport"),{target:{files:[file("replacement.csv")]}});
 action.mockResolvedValue({ok:true,result:pending});fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 expect((action.mock.calls[2][1] as FormData).get("holdUnresolved")).toBe("false");
});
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
 render(<MemberUpload tenantId="tenant-a" club="Synthetic Club" teams={[]} preview availableSources={["csv","clubcorner"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Clubcorner-Dateien"}));expect(screen.getByLabelText("Spielerexport")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Zur CSV-Vorlage"}));await waitFor(()=>expect(screen.getByRole("link",{name:/CSV-Vorlage/})).toBeTruthy());
});


it("submits explicit team choices and marks changed previews for recheck",async()=>{
 const pending=result();pending.rows[0].teams=[];pending.rows[0].unresolvedAssignments=[{kind:"player",source:"10",reason:"unmapped"}];
 pending.teamReview={options:[{id:"season-a",name:"F2 · Synthetic Season"}],sources:[{kind:"player",source:"10",label:"10",affectedPeople:1}],selected:[],sourceCount:1};
 const chosen={kind:"player" as const,source:"10",teamSeasonId:"season-a"};
 action.mockResolvedValueOnce({ok:true,result:pending}).mockResolvedValueOnce({ok:true,result:{...result(),teamReview:{...pending.teamReview,selected:[chosen]}}});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));
 await screen.findByText("Synthetic Example");fireEvent.change(screen.getByRole("combobox",{name:/Spielerteam · 10/}),{target:{value:"season-a"}});
 expect(screen.getByText(/Auswahl oder Zuordnungen geändert/)).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));
 await waitFor(()=>expect(action).toHaveBeenCalledTimes(2));const payload=action.mock.calls[1][1] as FormData;expect(JSON.parse(payload.get("teamChoices") as string)).toEqual([chosen]);
 await screen.findByText("Synthetic Example");expect(screen.queryByText(/Auswahl oder Zuordnungen geändert/)).toBeNull();
});



it("keeps the default importer provider-neutral without a configured source",()=>{
 render(<MemberUpload tenantId="tenant-international" club="Synthetic International Club" teams={[]} preview/>);
 expect(screen.getByText("Mitglieder importieren")).toBeTruthy();
 expect(screen.getByRole("link",{name:/CSV-Vorlage/})).toBeTruthy();
 expect(screen.queryByRole("button",{name:"Clubcorner-Dateien"})).toBeNull();
});


it("submits explicit membership, date and guardian choices and resets them on file change",async()=>{
 const pending=result();pending.detailReview.sources=[{source:"Supporter",affectedPeople:1}];pending.detailReview.sourceCount=1;
 pending.detailReview.guardianOptions=[{id:"parent",name:"Synthetic Parent"}];pending.detailReview.guardianMatchCount=1;
 pending.rows[0].guardianCount=1;pending.rows[0].details={membership:{sourceType:"Supporter",startsAt:"",status:"review"},guardians:[{slot:2,guardianPersonId:"",status:"review"}],issues:[]};
 const chosen={membershipTypes:[{source:"Supporter",target:"PASSIVE_MEMBER"}],membershipStarts:[{personId:"001",startsAt:"2020-08-01"}],guardians:[{personId:"001",slot:2,guardianPersonId:"parent"}]};
 action.mockResolvedValueOnce({ok:true,result:pending}).mockResolvedValueOnce({ok:true,result:{...pending,detailReview:{...pending.detailReview,selected:chosen}}}).mockResolvedValueOnce({ok:true,result:pending});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));
 await screen.findByText("Synthetic Example");
 fireEvent.change(screen.getByRole("combobox",{name:/Mitgliedschaft · Supporter/}),{target:{value:"PASSIVE_MEMBER"}});
 fireEvent.change(screen.getByLabelText(/Eintrittsdatum · Synthetic Example/),{target:{value:"2020-08-01"}});
 fireEvent.change(screen.getByRole("combobox",{name:/Erziehungsberechtigte 2 · Synthetic Example/}),{target:{value:"parent"}});
 fireEvent.change(screen.getByRole("searchbox",{name:"Kontaktperson suchen"}),{target:{value:"Parent"}});
 fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));
 await waitFor(()=>expect(action).toHaveBeenCalledTimes(2));
 const payload=action.mock.calls[1][1] as FormData;expect(JSON.parse(payload.get("detailChoices") as string)).toEqual(chosen);expect(payload.get("guardianQuery")).toBe("Parent");
 await screen.findByText("Synthetic Example");
 fireEvent.change(screen.getByLabelText("Mitgliederverzeichnis"),{target:{files:[file("replacement.csv")]}});
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await waitFor(()=>expect(action).toHaveBeenCalledTimes(3));
 expect(JSON.parse((action.mock.calls[2][1] as FormData).get("detailChoices") as string)).toEqual({membershipTypes:[],membershipStarts:[],guardians:[]});
});

it("binds people-only review to the selected files and resets the confirmation scope",async()=>{
 const reviewed=result();
 reviewed.summary.contactCoverage={withEmail:1,withoutEmail:0,withMultiple:1,personAddresses:2,distinctAddresses:2,sharedAddresses:0};
 action.mockResolvedValue({ok:true,result:reviewed});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();
 const mode=screen.getByRole("switch",{name:"Nur Personen und Kontaktdaten"});
 fireEvent.click(mode);
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));
 await screen.findByText("Synthetic Example");
 const data=action.mock.calls[0][1] as FormData;
 expect(data.get("selection")).toBe("contacts");
 expect(screen.getByText(/Unterschiedliche Adressen · 2/)).toBeTruthy();
 expect(screen.queryByText(/Spieler\/innen:/)).toBeNull();
 expect(data.get("holdUnresolved")).toBe("true");
 expect(screen.queryByLabelText("Personenauswahl")).toBeNull();
 fireEvent.click(mode);
 expect(screen.queryByText("Synthetic Example")).toBeNull();
});

it("reviews explicit new guardian drafts and role choices without offering an import mutation",async()=>{
 const pending=result();pending.rows[0].guardianCount=1;pending.rows[0].details.guardians=[{slot:2,guardianPersonId:"",status:"review"}];
 pending.roleReview={sources:[{kind:"trainer",source:"",affectedPeople:1}],sourceCount:1,selected:[],orgUnits:[]};
 action.mockResolvedValue({ok:true,result:pending});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 fireEvent.change(screen.getByRole("combobox",{name:/Trainer\/in · Ohne Funktionsangabe/}),{target:{value:"ASSISTANT"}});
 fireEvent.change(screen.getByRole("combobox",{name:/Erziehungsberechtigte 2 · Synthetic Example/}),{target:{value:"__new__"}});
 const contact=screen.getByRole("combobox",{name:/Erziehungsberechtigte 2 · Synthetic Example/}) as HTMLSelectElement;
 expect(contact.selectedOptions[0].textContent).toBe("Neue Kontaktperson · PersonID 001 · Kontakt 2");
 fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));expect(screen.getByRole("alert").textContent).toContain("Vorname, Nachname");expect(action).toHaveBeenCalledTimes(1);
 fireEvent.change(screen.getByLabelText("Vorname · PersonID 001 · Kontakt 2"),{target:{value:"Explicit"}});
 fireEvent.change(screen.getByLabelText("Nachname · PersonID 001 · Kontakt 2"),{target:{value:"Guardian"}});
 expect(contact.selectedOptions[0].textContent).toBe("Explicit Guardian · PersonID 001 · Kontakt 2");
 fireEvent.change(screen.getByLabelText("E-Mail (optional) · PersonID 001 · Kontakt 2"),{target:{value:"explicit@example.invalid"}});
 fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));await waitFor(()=>expect(action).toHaveBeenCalledTimes(2));
 const payload=action.mock.calls[1][1] as FormData,choices=JSON.parse(payload.get("detailChoices") as string);
 expect(choices.newGuardians).toEqual([{personId:"001",slot:2,firstName:"Explicit",lastName:"Guardian",email:"explicit@example.invalid"}]);
 expect(choices.guardians[0].guardianPersonId).toBe('draft:'+JSON.stringify(["001",2]));
 expect(JSON.parse(payload.get("roleChoices") as string)).toEqual([{kind:"trainer",source:"",role:"ASSISTANT"}]);
 expect(screen.queryByRole("button",{name:/speichern|übernehmen/i})).toBeNull();
});

const finalReview=()=>({digest:"a".repeat(64),committed:false,replayed:false,issueCount:0,counts:{people:1,newPeople:1,existingPeople:0,membershipSources:0,newGuardians:0,guardianLinks:0,players:1,staff:0,functions:0}});
it("requires explicit final approval and replaces the form with committed success",async()=>{
 const pending={...result(),executionAvailable:true};action.mockResolvedValue({ok:true,result:pending});
 confirmAction.mockResolvedValueOnce({ok:true,result:finalReview()}).mockResolvedValueOnce({ok:true,result:{...finalReview(),committed:true}});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 fireEvent.click(screen.getByRole("button",{name:"Zur Bestätigung"}));await screen.findByText("Übernahme bestätigen");
 expect((screen.getByRole("button",{name:"Geprüfte Daten übernehmen"}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole("switch",{name:"Ich habe Personen, Mitgliedschaften und Zuordnungen geprüft."}));
 fireEvent.click(screen.getByRole("button",{name:"Geprüfte Daten übernehmen"}));await screen.findByText("Import abgeschlossen");
 expect(confirmAction).toHaveBeenLastCalledWith("tenant-a",expect.any(FormData),"a".repeat(64));
 expect(screen.queryByLabelText("Spielerexport")).toBeNull();expect(screen.getByRole("link",{name:"Zur Mitgliederliste"})).toBeTruthy();
});
it("invalidates final approval after source changes and hides execution when unavailable",async()=>{
 action.mockResolvedValue({ok:true,result:{...result(),executionAvailable:true}});confirmAction.mockResolvedValue({ok:true,result:finalReview()});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 fireEvent.click(screen.getByRole("button",{name:"Zur Bestätigung"}));await screen.findByText("Übernahme bestätigen");
 fireEvent.change(screen.getByLabelText("Mitgliederverzeichnis"),{target:{files:[file("replacement.csv")]}});
 expect(screen.queryByText("Übernahme bestätigen")).toBeNull();expect(screen.queryByRole("button",{name:"Geprüfte Daten übernehmen"})).toBeNull();
});

it.each([["4","second@example.invalid"],["-1",""]])("requires explicit resolution of duplicate guardian email columns (%s)",async(value,expected)=>{
 const {container}=render(<MemberUpload tenantId="tenant-a" club="Synthetic club" teams={[]} preview/>);
 const data="Vorname;Nachname;Eintritt;E-Mail Elternteil;Guardian Email\nAlex;Example;01.01.2025;first@example.invalid;second@example.invalid";
 const memberFile=new File([data],"synthetic.csv",{type:"text/csv"});
 Object.defineProperty(memberFile,"arrayBuffer",{value:async()=>new TextEncoder().encode(data).buffer});
 fireEvent.change(container.querySelector('input[type="file"]')!,{target:{files:[memberFile]}});
 const review=await screen.findByRole("button",{name:"Import prüfen"});
 expect(review).toBeDisabled();
 expect(screen.getByRole("alert").textContent).toContain("E-Mail Elternteil");
 const select=screen.getByRole("combobox",{name:"E-Mail Elternteil"});
 fireEvent.change(select,{target:{value}});
 expect(review).toBeEnabled();
 checkCsv.mockResolvedValueOnce({issues:[],issueCount:0,count:1,links:0,distribution:[],unassigned:1,digest:"test",done:false});
 fireEvent.click(review);
 await screen.findByText("Prüfung abgeschlossen");
 expect(checkCsv).toHaveBeenCalledTimes(1);
 expect(JSON.parse(checkCsv.mock.calls[0][1])[0][16]).toBe(expected);
});
it("rechecks a staff selection and clears the selection when holds are disabled",async()=>{
 action.mockResolvedValue({ok:true,result:{...result(),executionAvailable:true}});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);select();
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));await screen.findByText("Synthetic Example");
 const toggle=()=>screen.getByRole("switch",{name:"Offene Datensätze für später zurückstellen"});
 fireEvent.click(toggle());
 fireEvent.change(screen.getByLabelText("Personenauswahl"),{target:{value:"staff"}});
 expect(screen.getByRole("button",{name:"Zur Bestätigung"})).toBeDisabled();
 fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));await screen.findByText("Synthetic Example");
 expect(action.mock.calls[1][1].get("selection")).toBe("staff");
 fireEvent.click(toggle());expect(screen.queryByLabelText("Personenauswahl")).toBeNull();
 fireEvent.click(toggle());expect(screen.getByLabelText("Personenauswahl")).toHaveValue("all");
});

it("shows multiple roles separately from pending assignments",async()=>{
 const pending=result();
 pending.rows[0].sourceRoles=["SPIELER","TRAINER","SCHIEDSRICHTER"];
 pending.rows[0].reasons=["guardian-review"];
 action.mockResolvedValue({ok:true,result:pending});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);
 select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));
 const group=await screen.findByRole("group",{name:"Rollen im Export"});
 expect(group).toHaveTextContent("Spieler/in");
 expect(group).toHaveTextContent("Trainer/in");
 expect(group).toHaveTextContent("Schiedsrichter/in");
});

it("prefills a new guardian locally for the chosen slot and keeps manual corrections",async()=>{
 const pending=result();
 pending.rows[0].guardianCount=1;
 pending.rows[0].details.guardians=[{slot:2,guardianPersonId:"",status:"review"}];
 action.mockResolvedValue({ok:true,result:pending});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);
 function upload(label:string, headers:string[], values:Record<number,string>){
  const body=headers.join(";")+"\n"+headers.map((_,i)=>values[i]??"").join(";");
  const csv=Object.assign(file("example.csv"),{arrayBuffer:async()=>new TextEncoder().encode(body).buffer});
  fireEvent.change(screen.getByLabelText(label),{target:{files:[csv]}});
 }
 upload("Mitgliederverzeichnis",memberHeaders,{0:"Example",2:"Synthetic",4:"001",11:"self@example.invalid",14:"parent@example.invalid",23:"Parent Fiktiv",24:"01.01.2018"});
 upload("Spielerexport",playerHeaders,{0:"Example",2:"Synthetic",23:"01.01.2018",24:"42"});
 fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));
 await screen.findByText("Synthetic Example");
 expect(screen.queryByDisplayValue("parent@example.invalid")).toBeNull();
 fireEvent.change(screen.getByRole("combobox",{name:/Erziehungsberechtigte 2 · Synthetic Example/}),{target:{value:"__new__"}});
 const email=screen.getByLabelText("E-Mail (optional) · PersonID 001 · Kontakt 2");
 expect(email).toHaveValue("parent@example.invalid");
 expect(screen.getByText("Name im Export · Parent Fiktiv")).toBeVisible();
 expect(screen.getByLabelText("Vorname · PersonID 001 · Kontakt 2")).toHaveValue("");
 fireEvent.change(email,{target:{value:"reviewed@example.invalid"}});
 fireEvent.change(screen.getByLabelText("Vorname · PersonID 001 · Kontakt 2"),{target:{value:"Explicit"}});
 expect(email).toHaveValue("reviewed@example.invalid");
 expect(confirmAction).not.toHaveBeenCalled();
});

it("requires individual review for multiple trainers and keeps other people open",async()=>{
 const pending=result();
 pending.summary.trainers=2;
 pending.roleReview={sources:[{kind:"trainer",source:"",affectedPeople:2}],sourceCount:1,selected:[],orgUnits:[]};
 pending.rows[0].sourceRoles=["TRAINER"];
 pending.rows.push({...pending.rows[0],personId:"002",firstName:"Second"});
 action.mockResolvedValue({ok:true,result:pending});
 render(<ClubcornerUpload tenantId="tenant-a" club="Synthetic Club" onBack={()=>{}}/>);
 select();fireEvent.click(screen.getByRole("button",{name:"Dateien prüfen"}));
 const field=await screen.findByRole("combobox",{name:"Trainerfunktion · Synthetic Example"});
 fireEvent.change(field,{target:{value:"ASSISTANT"}});
 expect(screen.getByRole("combobox",{name:"Trainerfunktion · Second Example"})).toHaveValue("");
 fireEvent.click(screen.getByRole("button",{name:"Zuordnungen prüfen"}));
 await waitFor(()=>expect(action).toHaveBeenCalledTimes(2));
 expect(JSON.parse(action.mock.calls[1][1].get("roleChoices"))).toEqual([{kind:"trainer",source:"",personId:"001",role:"ASSISTANT"}]);
 expect(confirmAction).not.toHaveBeenCalled();
});
