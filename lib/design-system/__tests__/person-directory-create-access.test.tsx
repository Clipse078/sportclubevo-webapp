// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PersonsPageClient from "@/components/admin/persons/PersonsPageClient";
import { PERSON_CREATE_PERMISSIONS } from "@/lib/people/person-create-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
vi.mock("@/components/admin/persons/PersonDirectory",()=>({default:({onAddPerson}:{onAddPerson?:()=>void})=><div>Personenliste{onAddPerson&&<button type="button" onClick={onAddPerson}>Aus leerer Liste hinzufügen</button>}</div>}));
vi.mock("@/components/admin/persons/PersonCreateSheet",()=>({default:({open}:{open:boolean})=><div data-testid="create-sheet">{open?"Geöffnet":"Geschlossen"}</div>}));
const props={persons:[],orgUnits:[],teams:[],activeSeason:null};
describe("person directory create actions follow existing POST permission",()=>{
  it("uses exactly the two previously authorized API keys",()=>{
    expect(PERSON_CREATE_PERMISSIONS).toEqual([PERMISSIONS.PEOPLE_MANAGE,PERMISSIONS.TEAMS_MANAGE]);
    expect(PERSON_CREATE_PERMISSIONS).not.toContain(PERMISSIONS.PEOPLE_VIEW);
  });
  it("hides the header create action and does not mount a create sheet for a reader",()=>{
    render(<PersonsPageClient {...props} ctaOnly canCreate={false}/>);
    expect(screen.queryByRole("button",{name:"Person hinzufügen"})).toBeNull();
    expect(screen.queryByTestId("create-sheet")).toBeNull();
  });
  it("keeps the directory usable but no empty-state create action for readers",()=>{
    render(<PersonsPageClient {...props}/>);
    expect(screen.getByText("Personenliste")).toBeTruthy();
    expect(screen.queryByRole("button",{name:"Aus leerer Liste hinzufügen"})).toBeNull();
    expect(screen.queryByTestId("create-sheet")).toBeNull();
  });
  it("the manager header opens the existing sheet",()=>{
    render(<PersonsPageClient {...props} ctaOnly canCreate/>);
    fireEvent.click(screen.getByRole("button",{name:"Person hinzufügen"}));
    expect(screen.getByTestId("create-sheet").textContent).toBe("Geöffnet");
  });
  it("the manager empty state opens the same sheet",()=>{
    render(<PersonsPageClient {...props} canCreate/>);
    fireEvent.click(screen.getByRole("button",{name:"Aus leerer Liste hinzufügen"}));
    expect(screen.getByTestId("create-sheet").textContent).toBe("Geöffnet");
  });
});
