// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import GoalStrategyPicker from "../GoalStrategyPicker";
import {assignGoalStrategy} from "../assign-goal-strategy";
vi.mock("../assign-goal-strategy",()=>({assignGoalStrategy:vi.fn()}));
const update = vi.mocked(assignGoalStrategy);
afterEach(()=>{cleanup();vi.resetAllMocks()});
const choices = Array.from({length:6},(_,i)=>({id:"s"+i,title:"Strategie "+i,publicReference:"SCE-00000"+i,assigned:i===1}));
it("shows assigned links without edit controls for readers",()=>{
  render(<GoalStrategyPicker goalId="g" choices={choices} editable={false}/>);
  expect(screen.getByRole("link").getAttribute("href")).toContain("strategyId=s1");
  expect(screen.queryByRole("button")).toBeNull();
});
it("finds by ticket and adds only the chosen association",async()=>{
  update.mockResolvedValue(true);
  render(<GoalStrategyPicker goalId="g" choices={choices} editable/>);
  fireEvent.click(screen.getByText("Zuordnung ändern"));
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"000004"}});
  fireEvent.click(screen.getByText("Zuordnen"));
  await waitFor(()=>expect(screen.queryByRole("searchbox")).toBeNull());
  expect(update).toHaveBeenCalledExactlyOnceWith("g","s4",true);
});
it("retains the assigned link on failed removal",async()=>{
  update.mockResolvedValue(false);
  render(<GoalStrategyPicker goalId="g" choices={choices} editable/>);
  fireEvent.click(screen.getByText("Zuordnung ändern"));
  fireEvent.click(screen.getByText("Zuordnung lösen"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(update).toHaveBeenCalledExactlyOnceWith("g","s1",false);
  expect(screen.getByRole("link")).toBeTruthy();
});
it("routes managers to strategy creation when none exist",()=>{
  render(<GoalStrategyPicker goalId="g" choices={[]} editable/>);
  fireEvent.click(screen.getByText("Strategie zuordnen"));
  expect(screen.getByRole("link").getAttribute("href")).toBe("/vereinsleitung/club-entwicklung");
  expect(update).not.toHaveBeenCalled();
});
