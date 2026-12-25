// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import ExistingGoalPicker from "../ExistingGoalPicker";
import {assignGoalStrategy} from "../assign-goal-strategy";
vi.mock("../assign-goal-strategy",()=>({assignGoalStrategy:vi.fn()}));
const update = vi.mocked(assignGoalStrategy);
afterEach(()=>{cleanup();vi.resetAllMocks()});
const goals=[{id:"a",title:"Turnier",publicReference:"SCE-000123"},{id:"b",title:"Finanzen",publicReference:"SCE-000124"}];
it("links the original goal and leaves the search open for the next one",async()=>{
  update.mockResolvedValue(true);
  const view=render(<ExistingGoalPicker strategyId="s" goals={goals}/>);
  fireEvent.click(screen.getByText("Bestehendes Ziel hinzufügen"));
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"123"}});
  fireEvent.click(screen.getByText("+ Hinzufügen"));
  await waitFor(()=>expect(screen.getByRole("status").textContent).toContain("Turnier"));
  expect(update).toHaveBeenCalledExactlyOnceWith("a","s",true);
  view.rerender(<ExistingGoalPicker strategyId="s" goals={goals.slice(1)}/>);
  expect(screen.getAllByText("+ Hinzufügen")).toHaveLength(1);
  expect(screen.getByText("Finanzen")).toBeTruthy();
});
it("keeps failed links available to retry",async()=>{
  update.mockResolvedValue(false);
  render(<ExistingGoalPicker strategyId="s" goals={goals}/>);
  fireEvent.click(screen.getByText("Bestehendes Ziel hinzufügen"));
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"finanz"}});
  fireEvent.click(screen.getByText("+ Hinzufügen"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(update).toHaveBeenCalledExactlyOnceWith("b","s",true);
});
it("handles an empty candidate list",()=>{
  render(<ExistingGoalPicker strategyId="s" goals={[]}/>);
  fireEvent.click(screen.getByText("Bestehendes Ziel hinzufügen"));
  expect(screen.getByText("Keine weiteren Ziele verfügbar")).toBeTruthy();
});
