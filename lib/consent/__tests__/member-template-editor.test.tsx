// @vitest-environment jsdom
import {it,expect,vi,afterEach} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {MemberTemplateEditor} from "@/components/consent/MemberTemplateEditor";
import {templateFields} from "../member-template";
const save=vi.hoisted(()=>vi.fn());
vi.mock("@/app/(admin)/dashboard/mitglieder/template-actions",()=>({saveMemberTemplate:save}));
afterEach(()=>{cleanup();save.mockReset();});
it("previews both texts before saving and supplies no recipient or tenant override",async()=>{
 const fields=templateFields({id:"one",name:"Testverein"},null,null);
 render(<MemberTemplateEditor initial={{fields,club:"Testverein",revision:"old",saved:false}}/>);
 fireEvent.change(screen.getByLabelText("Betreff"),{target:{value:"Bitte um Antwort"}});
 fireEvent.change(screen.getByLabelText("Titel der Erklärung"),{target:{value:"Bilder im Verein"}});
 fireEvent.click(screen.getByRole("button",{name:"Vorschau anzeigen"}));
 expect(screen.getByText(/E-Mail · Bitte um Antwort/)).toBeTruthy();
 expect(screen.getByText("Bilder im Verein")).toBeTruthy();
 expect(screen.getByText(/Persönlicher Link zur Datenschutzerklärung/)).toBeTruthy();
 expect(save).not.toHaveBeenCalled();
 save.mockResolvedValueOnce({ok:true,revision:"new"});
 fireEvent.click(screen.getByRole("button",{name:"Entwurf speichern"}));
 await screen.findByText(/Entwurf gespeichert/);
 expect(save).toHaveBeenCalledWith("old",{...fields,subject:"Bitte um Antwort",title:"Bilder im Verein"});
});
