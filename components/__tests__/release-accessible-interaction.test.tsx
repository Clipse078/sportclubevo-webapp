/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import ScopedResponsibilitiesCard from "@/components/admin/shared/ScopedResponsibilitiesCard";
import {FocalPointControl} from "@/components/admin/homepage-builder/FocalPointControl";
import {SceSortableColumnHeader} from "@/components/sce/dense/SceSortableColumnHeader";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
afterEach(cleanup);
describe("strict release gate accessible interaction",()=>{
  it("selects a scoped user by keyboard, moves focus to the role, and does not submit any grant",()=>{
    render(<ScopedResponsibilitiesCard orgUnitId="scope" orgUnitName="Synthetic Scope" initialAssignments={[]} availableRoles={[{id:"role",name:"Synthetic role",isSystem:false}]} eligibleUsers={[{userId:"a",firstName:"Alpha",lastName:"Test",email:"alpha@example.test"},{userId:"b",firstName:"Beta",lastName:"Test",email:"beta@example.test"}]} canManage/>);
    fireEvent.click(screen.getByRole("button",{name:"Zuständigkeit hinzufügen"}));
    const input=screen.getByRole("combobox",{name:"Benutzer suchen"});
    input.focus();fireEvent.change(input,{target:{value:"Test"}});
    expect(input).toHaveAttribute("aria-expanded","true");
    fireEvent.keyDown(input,{key:"ArrowDown"});fireEvent.keyDown(input,{key:"ArrowDown"});
    const option=screen.getByRole("option",{name:/Beta Test/});
    expect(option).toHaveAttribute("aria-selected","true");
    expect(input).toHaveAttribute("aria-activedescendant",option.id);
    fireEvent.keyDown(input,{key:"Enter"});
    expect(screen.getByText("Beta Test",{exact:true})).toBeVisible();
    expect(screen.getByRole("combobox",{name:"Rolle"})).toHaveFocus();
    expect(screen.getByRole("button",{name:"Zuweisen"})).toBeDisabled();
  });
  it("announces both focal axes and keeps the keyboard commit unchanged",()=>{
    const change=vi.fn(),commit=vi.fn();
    render(<FocalPointControl position="40% 60%" onPositionChange={change} onPositionCommit={commit} onReset={vi.fn()}/>);
    const slider=screen.getByRole("slider",{name:/Bildposition/});
    expect(slider).toHaveAttribute("aria-valuemin","0");
    expect(slider).toHaveAttribute("aria-valuemax","100");
    expect(slider).toHaveAttribute("aria-valuenow","40");
    expect(slider).toHaveAttribute("aria-valuetext","Horizontal 40%, Vertikal 60%");
    fireEvent.keyDown(slider,{key:"ArrowRight"});
    expect(change).toHaveBeenCalledWith("45% 60%");
    expect(commit).toHaveBeenCalledWith("45% 60%");
  });
  it("describes current sorting on its button and keeps the action independent",()=>{
    const sort=vi.fn();
    const {rerender}=render(<SceSortableColumnHeader label="Name" sortDirection="asc" onSort={sort}/>);
    const button=screen.getByRole("button",{name:"Sortieren nach Name"});
    expect(button).toHaveAccessibleDescription("Aufsteigend sortiert");
    fireEvent.click(button);expect(sort).toHaveBeenCalledTimes(1);
    rerender(<SceSortableColumnHeader label="Name" sortDirection="desc" onSort={sort}/>);
    expect(button).toHaveAccessibleDescription("Absteigend sortiert");
  });
});
