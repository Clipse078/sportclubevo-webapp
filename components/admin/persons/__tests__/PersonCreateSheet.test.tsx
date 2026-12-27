// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import PersonCreateSheet from "../PersonCreateSheet";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
afterEach(cleanup);

it("uses a keyboard-accessible switch to reveal and hide optional team assignment",async()=>{
 const user=userEvent.setup();
 render(<PersonCreateSheet open onClose={vi.fn()} orgUnits={[{id:"synthetic",name:"Testgruppe"}]}
  teams={[]} activeSeason={{id:"test-season",name:"Testsaison"}}/>);
 const control=screen.getByRole("switch",{name:/Zuordnung hinzufügen/});
 expect(control).not.toBeChecked();
 expect(screen.queryByText("Organisationseinheit *")).toBeNull();
 control.focus();
 await user.keyboard(" ");
 expect(control).toBeChecked();
 expect(screen.getByText("Organisationseinheit *")).toBeTruthy();
 await user.keyboard(" ");
 expect(control).not.toBeChecked();
 expect(screen.queryByText("Organisationseinheit *")).toBeNull();
});
