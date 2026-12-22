// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,cleanup} from "@testing-library/react";
import {ImportedGuardianSuggestions} from "@/components/admin/persons/ImportedGuardianSuggestions";
const read=vi.hoisted(()=>vi.fn());
vi.mock("@/app/(admin)/dashboard/persons/import-contact-actions",()=>({readGuardianSuggestions:read}));
afterEach(()=>{cleanup();read.mockReset();});
it("keeps imported contacts private and drops the previous child's details",async()=>{
 const view=render(<ImportedGuardianSuggestions personId="a" canViewContact={false}/>);
 expect(read).not.toHaveBeenCalled();
 read.mockResolvedValueOnce([{name:"Alex Example",email:"alex@example.invalid",phone:"",source:"SFV"}]).mockResolvedValueOnce([]);
 view.rerender(<ImportedGuardianSuggestions personId="a" canViewContact/>);
 await screen.findByText("alex@example.invalid");
 expect(screen.getByText("Importierte Elternkontakte")).toBeTruthy();
 view.rerender(<ImportedGuardianSuggestions personId="b" canViewContact/>);
 expect(screen.queryByText("alex@example.invalid")).toBeNull();
 await screen.findByText("Keine Erziehungsberechtigten hinterlegt.");
});
