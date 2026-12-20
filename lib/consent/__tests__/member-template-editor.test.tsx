// @vitest-environment jsdom
import {it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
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
