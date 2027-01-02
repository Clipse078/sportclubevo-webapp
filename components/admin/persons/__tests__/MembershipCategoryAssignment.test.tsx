// @vitest-environment jsdom
import { act,render,screen,fireEvent,waitFor,within } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import PersonMembershipTab from "../PersonMembershipTab";
import type {PersonMembershipRecord} from "@/lib/people/queries";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
const start = new Date("2026-01-01");
const category = {id:"cat-1",name:"Kinderfussball",colorHex:"#165C36",legacyType:"ACTIVE_MEMBER" as const,archivedAt:null};
const passive = {id:"cat-2",name:"Gönner",colorHex:"#BCA86D",legacyType:"PASSIVE_MEMBER" as const,archivedAt:null};
const legacy:PersonMembershipRecord = {id:"membership-1",tenantId:"tenant-a",personId:"person-a",membershipType:"ACTIVE_MEMBER",status:"ACTIVE",memberNumber:null,startsAt:start,endsAt:null,notes:null,createdAt:start,updatedAt:start};
afterEach(()=>vi.unstubAllGlobals());
it("lists all current memberships, including tenant-selected category colours",()=>{
  render(<PersonMembershipTab personId="person-a" membershipDay="2027-01-01" memberships={[{...legacy,category},{...legacy,id:"membership-2",membershipType:"PASSIVE_MEMBER",category:passive}]} canManage={false}/>);
  expect(screen.getByText("Aktuelle Mitgliedschaften")).toBeVisible();
  expect(screen.getByText("Kinderfussball")).toHaveStyle({backgroundColor:"#165C36",color:"#FFFFFF"});
  expect(screen.getByText("Gönner")).toHaveStyle({backgroundColor:"#BCA86D",color:"#000000"});
  expect(screen.queryByRole("button",{name:"Mitgliedschaft erfassen"})).not.toBeInTheDocument();
});
it("chooses a custom type and retains entered fields when focus moves",async()=>{
  const fetchMock=vi.fn(async (url:string,init?:RequestInit)=>{
    if(url.startsWith("/api/membership-categories?suggestFor=person-a&onDate=")) return {ok:true,json:async()=>({categories:[category,passive,{...category,id:"archived",name:"Alt",archivedAt:"2026-12-01"}]})};
    expect(JSON.parse(String(init?.body))).toMatchObject({categoryId:"cat-2",membershipType:"PASSIVE_MEMBER",memberNumber:"A42"});
    return {ok:true,json:async()=>({membership:{...legacy,id:"membership-2",membershipType:"PASSIVE_MEMBER",category:passive}})};
  });
  vi.stubGlobal("fetch",fetchMock);
  render(<PersonMembershipTab personId="person-a" membershipDay="2027-01-01" memberships={[legacy]} canManage/>);
  fireEvent.click(screen.getByRole("button",{name:"Mitgliedschaft erfassen"}));
  const dialog=await screen.findByRole("dialog");
  const select=within(dialog).getByLabelText("Mitgliedschaftstyp");
  await waitFor(()=>expect(within(dialog).getByRole("option",{name:"Gönner"})).toBeInTheDocument());
  expect(within(dialog).queryByRole("option",{name:"Alt"})).not.toBeInTheDocument();
  fireEvent.change(select,{target:{value:"category:cat-2"}});
  const number=within(dialog).getByPlaceholderText("z.B. 12345");
  fireEvent.change(number,{target:{value:"A42"}});
  fireEvent.focus(within(dialog).getByPlaceholderText("Interne Notizen zur Mitgliedschaft"));
  expect(number).toHaveValue("A42");
  expect(select).toHaveValue("category:cat-2");
  fireEvent.click(within(dialog).getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(screen.getByText("Gönner")).toBeVisible());
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("previews the default and requires both explicit selection and ordinary save", async () => {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/membership-categories?suggestFor=person-a&onDate=")) {
      return {
        ok: true,
        json: async () => ({
          categories: [category, passive],
          suggestion: { categoryId: passive.id, orgUnitName: "Junioren", source: "team" },
        }),
      };
    }
    expect(JSON.parse(String(init?.body))).toMatchObject({
      categoryId: passive.id,
      membershipType: "PASSIVE_MEMBER",
    });
    return {
      ok: true,
      json: async () => ({
        membership: { ...legacy, id: "new-membership", membershipType: "PASSIVE_MEMBER", category: passive },
      }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<PersonMembershipTab personId="person-a" membershipDay="2027-01-01" memberships={[legacy]} canManage />);
  fireEvent.click(screen.getByRole("button", { name: "Mitgliedschaft erfassen" }));

  const dialog = await screen.findByRole("dialog");
  const select = within(dialog).getByLabelText("Mitgliedschaftstyp");
  expect(await within(dialog).findByText("Vorschlag: Gönner")).toBeVisible();
  expect(within(dialog).getByText("Teamvorgabe · aktuelle Saison")).toBeVisible();
  expect(select).toHaveValue("ACTIVE_MEMBER");
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Übernehmen" }));
  expect(select).toHaveValue("category:cat-2");
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "Speichern" }));
  await waitFor(() => expect(screen.getByText("Gönner")).toBeVisible());
  expect(fetchMock).toHaveBeenCalledTimes(2);
});


it("preselects a renewal only after explicit action, checks inclusive overlap and keeps historical memberships", async () => {
  const previous={...legacy,category,status:"ENDED" as const,endsAt:new Date("2026-12-31")};
  const fetchMock=vi.fn(async (url:string,init?:RequestInit)=>{
    if(url.startsWith("/api/membership-categories?suggestFor=person-a&onDate=")) return {ok:true,json:async()=>({categories:[category,passive],suggestion:null})};
    expect(JSON.parse(String(init?.body))).toMatchObject({categoryId:category.id,startsAt:"2027-01-01",endsAt:null});
    return {ok:true,json:async()=>({membership:{...legacy,id:"renewed",category,startsAt:new Date("2027-01-01")}})};
  });
  vi.stubGlobal("fetch",fetchMock);
  render(<PersonMembershipTab personId="person-a" membershipDay="2027-01-01" memberships={[previous]} canManage/>);
  fireEvent.click(screen.getByRole("button",{name:"Mitgliedschaft Kinderfussball erneuern"}));
  const dialog=await screen.findByRole("dialog");
  await waitFor(()=>expect(within(dialog).getByLabelText("Mitgliedschaftstyp")).toHaveValue("category:cat-1"));
  const startField=within(dialog).getByLabelText(/Eintrittsdatum/);
  expect(startField).toHaveValue("2027-01-01");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toContain("onDate=2027-01-01");
  fireEvent.change(startField,{target:{value:"2026-12-31"}});
  expect(within(dialog).getByText(/überschneidet sich/)).toBeVisible();
  expect(within(dialog).getByRole("button",{name:"Speichern"})).toBeDisabled();
  fireEvent.change(startField,{target:{value:"2027-01-01"}});
  expect(within(dialog).getByRole("button",{name:"Speichern"})).toBeEnabled();
  fireEvent.click(within(dialog).getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getAllByText("Kinderfussball")).toHaveLength(2);
});
it.each([
  ["2026-12-31", "2027-01-01"],
  ["2027-01-01", "2027-01-02"],
  ["2028-02-29", "2028-03-01"],
])("refreshes an exact-date suggestion from %s to %s without overwriting a manual membership choice", async (initialDay, changedDay) => {
  const fetchMock = vi.fn(async (url: string) => {
    const query = new URL(url, "https://fixture.invalid").searchParams;
    expect(query.get("suggestFor")).toBe("person-a");
    const day = query.get("onDate");
    expect([initialDay, changedDay]).toContain(day);
    return {
      ok: true,
      json: async () => ({
        categories: [category, passive],
        suggestion: { categoryId: day === changedDay ? category.id : passive.id, orgUnitName: "Junioren", source: "team" },
      }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<PersonMembershipTab personId="person-a" membershipDay={initialDay} memberships={[legacy]} canManage />);
  fireEvent.click(screen.getByRole("button", { name: "Mitgliedschaft erfassen" }));
  const dialog = await screen.findByRole("dialog");
  const select = within(dialog).getByLabelText("Mitgliedschaftstyp");
  const date = within(dialog).getByLabelText(/Eintrittsdatum/);
  expect(date).toHaveValue(initialDay);
  expect(await within(dialog).findByText("Vorschlag: Gönner")).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toContain(`onDate=${initialDay}`);
  fireEvent.change(select, { target: { value: "category:cat-2" } });
  fireEvent.change(date, { target: { value: changedDay } });
  expect(within(dialog).queryByText(/Vorschlag: /)).not.toBeInTheDocument();
  expect(within(dialog).getByText("Vorschlag für das gewählte Eintrittsdatum neu prüfen.")).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole("button", { name: "Vorschlag aktualisieren" }));
  expect(await within(dialog).findByText("Vorschlag: Kinderfussball")).toBeVisible();
  expect(select).toHaveValue("category:cat-2");
  expect(date).toHaveValue(changedDay);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toContain(`onDate=${changedDay}`);
});

it("does not offer a late suggestion for a date that was changed during the request", async () => {
  let completeInitial!: (value: { categories: Array<typeof category | typeof passive>; suggestion: { categoryId: string; orgUnitName: string; source: string } }) => void;
  const initial = new Promise<unknown>(resolve => { completeInitial = resolve; });
  const fetchMock = vi.fn(async (url: string) => {
    const day = new URL(url, "https://fixture.invalid").searchParams.get("onDate");
    return {
      ok: true,
      json: async () => day === "2027-01-01" ? initial : ({
        categories: [category, passive],
        suggestion: { categoryId: category.id, orgUnitName: "Junioren", source: "team" },
      }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<PersonMembershipTab personId="person-a" membershipDay="2027-01-01" memberships={[legacy]} canManage />);
  fireEvent.click(screen.getByRole("button", { name: "Mitgliedschaft erfassen" }));
  const dialog = await screen.findByRole("dialog");
  const select = within(dialog).getByLabelText("Mitgliedschaftstyp");
  fireEvent.change(select, { target: { value: "PASSIVE_MEMBER" } });
  fireEvent.change(within(dialog).getByLabelText(/Eintrittsdatum/), { target: { value: "2027-01-02" } });
  expect(within(dialog).getByRole("button", { name: "Vorschlag wird geprüft…" })).toBeDisabled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await act(async () => completeInitial({
    categories: [category, passive],
    suggestion: { categoryId: passive.id, orgUnitName: "Junioren", source: "team" },
  }));
  expect(within(dialog).queryByText(/Vorschlag: /)).not.toBeInTheDocument();
  expect(within(dialog).getByText("Vorschlag für das gewählte Eintrittsdatum neu prüfen.")).toBeVisible();
  expect(select).toHaveValue("PASSIVE_MEMBER");
  fireEvent.click(within(dialog).getByRole("button", { name: "Vorschlag aktualisieren" }));
  expect(await within(dialog).findByText("Vorschlag: Kinderfussball")).toBeVisible();
  expect(select).toHaveValue("PASSIVE_MEMBER");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
