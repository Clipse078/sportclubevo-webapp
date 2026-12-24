// @vitest-environment jsdom
import { afterEach,expect,it,vi } from "vitest";
import { cleanup,fireEvent,render,screen,within,waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
const router=vi.hoisted(()=>({refresh:vi.fn(),replace:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>router}));
vi.mock("@/components/ui/Dialog",()=>({Dialog:({open,title,children,footer}:{open:boolean;title:string;children:ReactNode;footer:ReactNode})=>open?<div role="dialog" aria-label={title}>{children}{footer}</div>:null}));
import { SponsorLifecycleActions } from "@/components/admin/sponsoring/SponsorLifecycleActions";
import { SponsorDirectory } from "@/components/admin/sponsoring/SponsorDirectory";

const props={id:"synthetic",name:"Example AG",status:"ACTIVE" as const,canChangeStatus:true,canDelete:false};
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();});

it("opens and focuses the editable name from the profile header",()=>{
 render(<><SponsorLifecycleActions {...props}/><details id="sponsor-masterdata"><summary>Details</summary><input name="sponsor-name" aria-label="Name"/></details></>);
 const details=document.getElementById("sponsor-masterdata") as HTMLDetailsElement;
 details.scrollIntoView=vi.fn();
 fireEvent.click(screen.getByRole("button",{name:"Stammdaten bearbeiten"}));
 expect(details.open).toBe(true);
 expect(document.activeElement).toBe(screen.getByRole("textbox",{name:"Name"}));
});
it("confirms archive without exposing permanent delete to a sponsoring manager",async()=>{
 const fetcher=vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",fetcher);
 render(<SponsorLifecycleActions {...props}/>);
 expect(screen.queryByRole("button",{name:"Endgültig löschen"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Archivieren"}));
 fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Archivieren"}));
 await waitFor(()=>expect(router.refresh).toHaveBeenCalledTimes(1));
 expect(fetcher).toHaveBeenCalledWith("/api/sponsoring/organisations/synthetic",expect.objectContaining({method:"PATCH",body:JSON.stringify({status:"INACTIVE",expectedStatus:"ACTIVE"})}));
});
it("requires admin, archive and exact name before permanent deletion; retains server errors",async()=>{
 const fetcher=vi.fn().mockResolvedValue({ok:false,json:async()=>({error:"Verknüpfte Rechnungen"})});vi.stubGlobal("fetch",fetcher);
 const {rerender}=render(<SponsorLifecycleActions {...props} status="INACTIVE"/>);
 expect(screen.getByRole("button",{name:"Wiederherstellen"})).toBeTruthy();
 expect(screen.queryByRole("button",{name:"Endgültig löschen"})).toBeNull();
 rerender(<SponsorLifecycleActions {...props} status="INACTIVE" canDelete/>);
 fireEvent.click(screen.getByRole("button",{name:"Endgültig löschen"}));
 const dialog=within(screen.getByRole("dialog"));
 const confirm=dialog.getByRole("button",{name:"Endgültig löschen"}) as HTMLButtonElement;
 expect(confirm.disabled).toBe(true);
 fireEvent.change(dialog.getByRole("textbox",{name:"Sponsorname zur Bestätigung"}),{target:{value:"Example AG"}});
 expect(confirm.disabled).toBe(false);
 fireEvent.click(confirm);
 await waitFor(()=>expect(dialog.getByRole("alert").textContent).toContain("Verknüpfte Rechnungen"));
 expect(router.replace).not.toHaveBeenCalled();
 fetcher.mockResolvedValueOnce({ok:true});fireEvent.click(confirm);
 await waitFor(()=>expect(router.replace).toHaveBeenCalledWith("/dashboard/sponsoring"));
});
it("hides archived sponsors by default and supports an explicit archive filter",()=>{
 const sponsor={id:"live",name:"Active Example",active:true,logoUrl:null,category:null,contacts:0};
 render(<SponsorDirectory sponsors={[sponsor,{...sponsor,id:"old",name:"Archived Example",active:false}]} canManage/>);
 expect(screen.getByText("Active Example")).toBeTruthy();
 expect(screen.queryByText("Archived Example")).toBeNull();
 fireEvent.change(screen.getByRole("combobox",{name:"Sponsoren filtern"}),{target:{value:"inactive"}});
 expect(screen.getByText("Archived Example")).toBeTruthy();
 expect(screen.queryByText("Active Example")).toBeNull();
 fireEvent.change(screen.getByRole("combobox",{name:"Sponsoren filtern"}),{target:{value:"all"}});
 expect(screen.getByText("Active Example")).toBeTruthy();
 expect(screen.getByText("Archived Example")).toBeTruthy();
});
