// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
const refresh=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
import {SponsorChannelVisibility} from "@/components/admin/sponsoring/SponsorChannelVisibility";
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();});
it("renders independent switches, preserves legacy approvals and saves only the clicked channel",async()=>{
 const fetcher=vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",fetcher);
 render(<SponsorChannelVisibility id="synthetic" infoboard={null} website={false} legacyDisplay active canManage/>);
 const board=screen.getByRole("switch",{name:"Infoboard"});
 const site=screen.getByRole("switch",{name:"Website"});
 expect(board.getAttribute("aria-checked")).toBe("true");
 expect(site.getAttribute("aria-checked")).toBe("false");
 fireEvent.click(board);
 await waitFor(()=>expect(board.getAttribute("aria-checked")).toBe("false"));
 expect(fetcher).toHaveBeenCalledWith("/api/sponsoring/organisations/synthetic",expect.objectContaining({body:JSON.stringify({channel:"infoboard",visible:false,expected:null})}));
 fireEvent.click(site);
 await waitFor(()=>expect(site.getAttribute("aria-checked")).toBe("true"));
 expect(board.getAttribute("aria-checked")).toBe("false");
});
it("does not present archived or read-only records as published or editable",()=>{
 const props={id:"synthetic",infoboard:true,website:true,legacyDisplay:false,canManage:true};
 const {rerender}=render(<SponsorChannelVisibility {...props} active={false}/>);
 const board=screen.getByRole("switch",{name:"Infoboard"}) as HTMLButtonElement;
 expect(board.getAttribute("aria-checked")).toBe("false");expect(board.disabled).toBe(true);
 rerender(<SponsorChannelVisibility {...props} active canManage={false}/>);
 expect(board.disabled).toBe(true);expect(board.getAttribute("aria-checked")).toBe("true");
});

it("shows an honest unavailable state instead of unsaved controls before migration",()=>{
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 render(<SponsorChannelVisibility id="synthetic" infoboard={null} website={false} legacyDisplay active canManage available={false}/>);
 expect(screen.queryByRole("switch")).toBeNull();
 expect(screen.getByRole("status").textContent).toContain("Datenbank-Update");
 expect(fetcher).not.toHaveBeenCalled();
});
