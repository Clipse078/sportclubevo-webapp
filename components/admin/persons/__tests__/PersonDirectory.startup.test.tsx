/** @vitest-environment jsdom */
import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PersonDirectory from "../PersonDirectory";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean | null }) =>
    <a {...props} data-auto={String(prefetch !== false)} />,
}));

it("bounds initial rows and searches beyond the visible batch", () => {
  const people = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), name: "Example " + i, firstName: "Example", lastName: String(i),
    email: null, phone: null, imageUrl: null, isActive: true,
    isTrainer: false, isPlayer: false, assignments: [],
  }));
  const view = render(<PersonDirectory persons={people} orgUnits={[]} teams={[]} />);
  const links = () => view.container.querySelectorAll("a[href]");
  expect(links()).toHaveLength(40);
  expect(view.container.querySelector("[data-auto=true]")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: /Weitere 40/ }));
  expect(links()).toHaveLength(80);
  expect(links()[40]).toHaveFocus();
  const input = view.getByRole("textbox",{name:"Personen suchen"});
  fireEvent.change(input, { target: { value: "Example 999" } });
  expect(links()).toHaveLength(1);
  expect(links()[0]).toHaveAttribute("href", "/dashboard/persons/999");
  fireEvent.change(input, { target: { value: "" } });
  expect(links()).toHaveLength(40);
});

it("shows a dual-role team once and includes support staff in the staff filter", () => {
  const team = { id: "t", name: "Testteam", shortName: null };
  const row = (id: string, keys: string[]) => ({
    id, name: id, email: null, imageUrl: null, isActive: true,
    assignments: keys.map(functionKey => ({
      id: id + functionKey, functionKey, status: "ACTIVE" as const, team, orgUnit: null,
    })),
  });
  const view = render(<PersonDirectory persons={[
    row("Dual", ["SPIELER", "TRAINER", "SCHIEDSRICHTER"]), row("Support", ["CARE", "EQUIPMENT"]), row("Unassigned", []),
  ]} orgUnits={[]} teams={[team]} />);
  expect(view.getAllByText("Testteam")).toHaveLength(2);
  expect(view.getByText("Schiedsrichter/in")).toBeInTheDocument();
  expect(view.getAllByText("Spieler/in")).toHaveLength(1);
  expect(view.getByText("Betreuung")).toBeInTheDocument();
  expect(view.getByText("Materialwart")).toBeInTheDocument();
  for (const [name, expected] of [
    ["Spieler", ["Dual"]], ["Trainer & Staff", ["Dual", "Support"]], ["Zuordnung prüfen", ["Unassigned"]],
  ] as const) {
    fireEvent.click(view.getByRole("button", { name }));
    expect(view.getAllByRole("link").map(link => link.getAttribute("href")))
      .toEqual(expected.map(id => "/dashboard/persons/" + id));
  }
});

it("combines function, organisation, team, status and email on minimal rows", () => {
  const team = { id: "t", name: "Team A", shortName: null };
  const orgUnit = { id: "o", name: "Academy" };
  const assigned = {
    id: "a", name: "Example A", email: "first@example.invalid", imageUrl: null, isActive: true,
    assignments: [{ id: "assignment", functionKey: "PHYSIO", status: "ACTIVE" as const, team, orgUnit }],
  };
  const other = { ...assigned, id: "b", name: "Example B", email: null, assignments: [], isActive: false };
  const view = render(<PersonDirectory persons={[assigned, other]} orgUnits={[orgUnit]} teams={[team]} />);
  fireEvent.click(view.getByRole("button", { name: "Filter" }));
  fireEvent.change(view.getByLabelText("Organisationseinheit"), { target: { value: "o" } });
  fireEvent.change(view.getByLabelText("Team"), { target: { value: "t" } });
  fireEvent.change(view.getByLabelText("Status"), { target: { value: "active" } });
  fireEvent.click(view.getByRole("button", { name: "Trainer & Staff" }));
  fireEvent.change(view.getByLabelText("Personen suchen"), { target: { value: "FIRST@" } });
  expect(view.getByRole("link")).toHaveAttribute("href", "/dashboard/persons/a");
  fireEvent.change(view.getByLabelText("Status"), { target: { value: "inactive" } });
  expect(view.queryByRole("link")).toBeNull();
});

it("keeps the authorized directory link and previews only current public-in-context fields", async () => {
  const team = { id: "t", name: "Testteam", shortName: null };
  const view = render(<PersonDirectory persons={[
    { id: "active-person", name: "Fixture Active", isActive: true, imageUrl: null,
      email: "private@example.invalid", linkedChildren: ["Private child"],
      assignments: [
        { id: "a", functionKey: "TRAINER", status: "ACTIVE", team, orgUnit: null },
        { id: "b", functionKey: "CARE", status: "INACTIVE", team: { ...team, name: "Old team" }, orgUnit: null },
      ] },
    { id: "inactive-person", name: "Fixture Inactive", isActive: false, imageUrl: null, email: null, assignments: [] },
  ]} orgUnits={[]} teams={[team]} />);
  expect(view.getByRole("link", {name: /Fixture Active/})).toHaveAttribute("href", "/dashboard/persons/active-person");
  expect(view.queryByRole("button", {name: "Personenkarte für Fixture Inactive"})).toBeNull();
  fireEvent.click(view.getByRole("button", {name: "Personenkarte für Fixture Active"}));
  const card = await view.findByRole("dialog", {name: "Fixture Active"});
  expect(card.textContent).toContain("Testteam");
  expect(card.textContent).toContain("Trainer");
  for (const privateText of ["private@example.invalid", "Private child", "Old team"]) {
    expect(card.textContent).not.toContain(privateText);
  }
  expect(view.getByRole("link", {name: "Profil öffnen"})).toHaveAttribute("href", "/dashboard/persons/active-person");
});

it("separates effective memberships from roles and shows each inclusive calendar date only once",()=>{
 const row={id:"period",name:"Period Fixture",email:null,imageUrl:null,isActive:true,assignments:[{id:"role",functionKey:"TRAINER",status:"ACTIVE" as const,team:null,orgUnit:null,season:{name:"Current season"}}],club:{player:false,external:[],functions:[],memberships:["Active A","Active B"],membershipColors:{"Active A":"#123456"},membershipPeriods:[{label:"Active A",colorHex:"#123456",startsOn:"2026-01-01",endsOn:"2026-12-31"},{label:"Active B",colorHex:null,startsOn:"2026-07-01",endsOn:null}],account:false}};
 const view=render(<PersonDirectory persons={[row]} orgUnits={[]} teams={[]}/>);
 const group=view.getByRole("group",{name:"Aktuelle Mitgliedschaften"});
 expect(group).toHaveTextContent("01.01.2026");expect(group).toHaveTextContent("31.12.2026");expect(group).toHaveTextContent("01.07.2026");expect(group).toHaveTextContent("unbefristet");
 expect(view.getAllByText("Active A")).toHaveLength(1);expect(view.getByRole("group",{name:"Aktive Rollen"})).toHaveTextContent("Trainer");
 fireEvent.click(view.getByRole("button",{name:"Mitglieder"}));expect(view.getByRole("link",{name:/Period Fixture/})).toBeVisible();
});
