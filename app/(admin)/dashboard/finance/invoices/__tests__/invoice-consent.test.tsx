// @vitest-environment jsdom
import {it,vi,expect} from "vitest";
import {render,fireEvent,waitFor} from "@testing-library/react";
import {BankLinks} from "../BankLinks";
import {changeBank} from "../bank-actions";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("../bank-actions",()=>({
  bankOverview:async()=>({banks:[{name:"Testbank",id:"bank"}],links:[]}),
  changeBank:vi.fn(async()=>({message:"Test"})),
}));

it("selecting and reviewing a bank does not create a permission until explicitly confirmed",async()=>{
  const ui=render(<BankLinks tenantId="club"/>);
  fireEvent.change(await ui.findByLabelText("Bank wählen"),{target:{value:"bank"}});
  fireEvent.click(ui.getByText("Verbindung prüfen"));
  expect(ui.getByText("Testbank verbinden")).toBeTruthy();
  fireEvent.click(ui.getByText("Abbrechen"));
  expect(changeBank).not.toHaveBeenCalled();
  fireEvent.click(ui.getByText("Verbindung prüfen"));
  fireEvent.click(ui.getByText("Weiter zur Bank"));
  await waitFor(()=>expect(changeBank).toHaveBeenCalledWith("club","connect","bank"));
  expect(changeBank).toHaveBeenCalledTimes(1);
});