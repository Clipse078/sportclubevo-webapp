// @vitest-environment jsdom
import { render,screen,fireEvent,waitFor,within } from "@testing-library/react";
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
  render(<PersonMembershipTab personId="person-a" memberships={[{...legacy,category},{...legacy,id:"membership-2",membershipType:"PASSIVE_MEMBER",category:passive}]} canManage={false}/>);
  expect(screen.getByText("Aktuelle Mitgliedschaften")).toBeVisible();
  expect(screen.getByText("Kinderfussball")).toHaveStyle({backgroundColor:"#165C36",color:"#FFFFFF"});
  expect(screen.getByText("Gönner")).toHaveStyle({backgroundColor:"#BCA86D",color:"#000000"});
  expect(screen.queryByRole("button",{name:"Mitgliedschaft erfassen"})).not.toBeInTheDocument();
});
it("chooses a custom type and retains entered fields when focus moves",async()=>{
  const fetchMock=vi.fn(async (url:string,init?:RequestInit)=>{
    if(url==="/api/membership-categories?suggestFor=person-a") return {ok:true,json:async()=>({categories:[category,passive,{...category,id:"archived",name:"Alt",archivedAt:"2026-12-01"}]})};
    expect(JSON.parse(String(init?.body))).toMatchObject({categoryId:"cat-2",membershipType:"PASSIVE_MEMBER",memberNumber:"A42"});
    return {ok:true,json:async()=>({membership:{...legacy,id:"membership-2",membershipType:"PASSIVE_MEMBER",category:passive}})};
  });
  vi.stubGlobal("fetch",fetchMock);
  render(<PersonMembershipTab personId="person-a" memberships={[legacy]} canManage/>);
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
    if (url === "/api/membership-categories?suggestFor=person-a") {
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
  render(<PersonMembershipTab personId="person-a" memberships={[legacy]} canManage />);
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
