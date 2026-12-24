// @vitest-environment jsdom
import {it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup,within} from "@testing-library/react";
import {MemberTemplateEditor} from "@/components/consent/MemberTemplateEditor";
import {templateFields} from "../member-template";
const {save,approve}=vi.hoisted(()=>({save:vi.fn(),approve:vi.fn()}));
vi.mock("@/app/(admin)/dashboard/mitglieder/template-actions",()=>({saveMemberTemplate:save,approveInitialMemberTemplate:approve}));
afterEach(()=>{cleanup();save.mockReset();approve.mockReset();});
it("previews both texts before saving and supplies no recipient or tenant override",async()=>{
 const fields=templateFields({id:"one",name:"Testverein"},null,null);
 render(<MemberTemplateEditor initial={{fields,club:"Testverein",revision:"old",saved:false}}/>);
 fireEvent.change(screen.getByLabelText("Betreff"),{target:{value:"Bitte um Antwort"}});
 fireEvent.change(screen.getByLabelText("Titel der Erklärung"),{target:{value:"Bilder im Verein"}});
 fireEvent.click(screen.getByRole("button",{name:"Vorschau anzeigen"}));
 expect(screen.getByText(/E-Mail · Bitte um Antwort/)).toBeTruthy();
 expect(screen.getByText("Bilder im Verein")).toBeTruthy();
 expect(screen.getByText(/Persönlicher Link zur Datenschutzerklärung/)).toBeTruthy();
 for(const name of ["Ja, ich stimme zu.","Nein, ich stimme nicht zu."]){
  const choice=screen.getByRole("radio",{name}) as HTMLInputElement;
  expect(choice.disabled).toBe(true);
  expect(choice.checked).toBe(false);
 }
 expect(save).not.toHaveBeenCalled();
 save.mockResolvedValueOnce({ok:true,revision:"new"});
 fireEvent.click(screen.getByRole("button",{name:"Entwurf speichern"}));
 await screen.findByText(/Entwurf gespeichert/);
 expect(save).toHaveBeenCalledWith("old",{...fields,subject:"Bitte um Antwort",title:"Bilder im Verein"});
});

it("requires explicit confirmation of a saved draft without sending",async()=>{
 const fields=templateFields({id:"one",name:"Testverein"},null,null);
 render(<MemberTemplateEditor initial={{fields,club:"Testverein",revision:"saved",saved:true,canApprove:true}}/>);
 fireEvent.click(screen.getByRole("button",{name:"Vorschau anzeigen"}));
 const button=screen.getByRole("button",{name:/Vorlage freigeben/});
 expect(button).toBeDisabled();
 fireEvent.click(screen.getByRole("switch"));
 approve.mockResolvedValueOnce(true);
 fireEvent.click(button);
 await screen.findByText(/Vorlage freigegeben/);
 expect(approve).toHaveBeenCalledWith("saved",true);
 expect(save).not.toHaveBeenCalled();
});

it("shows FC Allschwil's proposed team-photo rule as unsaved, with persistent separate audience controls and logo",()=>{
 const fields=templateFields({id:"one",name:"FC Allschwil"},null,null);
 render(<MemberTemplateEditor initial={{fields,club:"FC Allschwil",revision:"approved",saved:false,teamPhotoProposal:true}}/>);
 expect(screen.getByRole("status").textContent).toContain("noch nicht gespeichert");
 expect(screen.getByRole("img",{name:"Bereitgestellt von SportClubEvo"}).getAttribute("src")).toContain("sportclubevo_logo.png");
 const intro=screen.getByLabelText("Verwendung von Bildern und Videos") as HTMLTextAreaElement;
 expect(intro.value).toContain("Teamfotos werden auf der Vereinswebsite veröffentlicht.");
 expect(intro.value).toContain("Gesicht vor der Veröffentlichung so verpixelt");
 expect(fields.introduction).not.toContain("so verpixelt");
 fireEvent.click(screen.getByRole("button",{name:"Mitglied · Für mich selbst"}));
 fireEvent.click(screen.getByRole("button",{name:"Eigene Erklärung"}));
 expect(screen.getByText("Mitglied · Eigene Erklärung")).toBeTruthy();
 expect(screen.queryByRole("radio",{name:"Als gesetzliche Vertretung"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Medienfreigabe"}));
 expect(within(screen.getByRole("region",{name:"Beispiel · Mitglied"})).getByText(/Teamfotos auf der Vereinswebsite:/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Eltern · Für mein Kind"}));
 fireEvent.click(screen.getByRole("button",{name:"Berechtigung"}));
 expect(screen.getByText("Eltern / gesetzliche Vertretung")).toBeTruthy();
 expect(screen.queryByRole("radio",{name:"Für mich selbst"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Medienfreigabe"}));
 expect(within(screen.getByRole("region",{name:"Beispiel · Eltern"})).getByText(/Teamfotos auf der Vereinswebsite:/)).toBeTruthy();
 expect(save).not.toHaveBeenCalled();expect(approve).not.toHaveBeenCalled();
});
