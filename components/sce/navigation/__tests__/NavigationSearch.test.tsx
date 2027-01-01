/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NavigationSearch, type NavigationSearchProps } from "../NavigationSearch";
import { ClubSearchLauncher } from "../ClubSearchLauncher";
import { NavigationSearchLauncher } from "../NavigationSearchLauncher";
import { useRef, useState } from "react";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";

const model = [{ id:"club", destinations: [{ key:"aufgaben", label: "Aufgaben", href: "/dashboard/aufgaben" }] }] as unknown as NavigationDomain[];
const navigate = vi.fn();
const resolveHref = vi.fn((href: string) => href + "?season=fixture");
const fetcher = vi.fn();
const row = { kind: "goals", title: "Synthetic goal", href: "/vereinsleitung/targets/fixture", reference: "SCE-000047", status: "Aktiv" };
function deferred() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>(r => { resolve = r; });
  return { resolve, promise };
}
function response(results: unknown[]) {
  return { ok: true, json: async () => ({ results }) } as Response;
}
function setup(permissionKeys:string[] = []) {
  render(<NavigationSearch domains={model} permissionKeys={permissionKeys} domainLabel={() => "Verein"} navigate={navigate} resolveHref={resolveHref} beforeOpen={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Verein durchsuchen" }));
  return screen.getByRole("combobox");
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetcher);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } },
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("SCE search dialog", () => {
  it("dismisses the underlying More surface before showing the loaded dialog and restores focus", () => {
    function Wrapper() {
      const [more, setMore] = useState(true);
      return <>{more && <section data-testid="underlying-more">More</section>}
        <NavigationSearch domains={model} domainLabel={() => "Verein"} navigate={navigate} resolveHref={resolveHref} beforeOpen={() => setMore(false)} /></>;
    }
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) {
      expect(screen.queryByTestId("underlying-more")).toBeNull();
      this.open = true;
    } });
    render(<Wrapper />);
    const trigger=screen.getByRole("button",{name:"Verein durchsuchen",exact:true});
    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("button",{name:"Suche schliessen"}));
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByTestId("underlying-more")).toBeNull();
  });
  it("checks a stable underlay callback at the time of each open without losing native focus", () => {
    const dismiss=vi.fn();
    function Wrapper() {
      const [more,setMore]=useState(false);
      return <><button onClick={()=>setMore(true)}>Open More</button>{more&&<section data-testid="live-underlay">More</section>}
        <NavigationSearch domains={model} domainLabel={()=>"Verein"} navigate={navigate} resolveHref={resolveHref}
          underlayOpen={()=>Boolean(document.querySelector('[data-testid="live-underlay"]'))} beforeOpen={()=>{dismiss();setMore(false)}}/></>;
    }
    Object.defineProperty(HTMLDialogElement.prototype,"showModal",{configurable:true,value(this:HTMLDialogElement){
      expect(screen.queryByTestId("live-underlay")).toBeNull();this.open=true;
    }});
    render(<Wrapper/>);
    const trigger=screen.getByRole("button",{name:"Verein durchsuchen",exact:true});
    fireEvent.click(trigger);
    expect(dismiss).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Suche schliessen"}));
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(screen.getByRole("button",{name:"Open More"}));
    expect(screen.getByTestId("live-underlay")).toBeTruthy();
    fireEvent.click(trigger);
    expect(screen.queryByTestId("live-underlay")).toBeNull();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });
  it("preserves lazy intent loading and restores focus to the mounted search trigger on first close", async () => {
    function Wrapper() {
      const [more, setMore] = useState(true);
      return <>{more && <section data-testid="underlying-more">More</section>}
        <NavigationSearchLauncher domains={model} domainLabel={() => "Verein"} navigate={navigate} resolveHref={resolveHref} beforeOpen={() => setMore(false)} /></>;
    }
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) {
      expect(screen.queryByTestId("underlying-more")).toBeNull();
      this.open = true;
    } });
    render(<Wrapper />);
    const trigger=screen.getByRole("button",{name:"Verein durchsuchen",exact:true});
    trigger.focus();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("status").textContent).toContain("Suche wird geladen");
    const input=await screen.findByRole("combobox");
    expect(document.activeElement).toBe(input);
    fireEvent.click(screen.getByRole("button",{name:"Suche schliessen"}));
    expect(document.activeElement).toBe(screen.getByRole("button",{name:"Verein durchsuchen",exact:true}));
    expect(screen.queryByTestId("underlying-more")).toBeNull();
  });
  it("opens inline search on desktop, handles keyboard selection and restores focus on Escape", async () => {
    vi.stubGlobal("matchMedia", vi.fn(()=>({
      matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn(),
    })));
    render(<ClubSearchLauncher domains={model} domainLabel={()=>"Verein"} navigate={navigate} resolveHref={resolveHref} beforeOpen={()=>{}} />);
    const input=screen.getByRole("combobox",{name:"Verein durchsuchen"});
    act(()=>{input.focus();});
    const list=await screen.findByRole("listbox",{name:"Suchergebnisse"});
    fireEvent.change(input,{target:{value:"A"}});
    expect(screen.getByRole("listbox",{name:"Suchergebnisse"})).toBe(list);
    expect(input).toHaveAttribute("aria-activedescendant",screen.getByRole("option",{name:/Aufgaben/}).id);
    fireEvent.change(input,{target:{value:""}});
    expect(screen.getByRole("listbox",{name:"Suchergebnisse"})).toBe(list);
    expect(document.activeElement).toBe(input);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(input).toHaveAttribute("aria-expanded","true");
    fireEvent.keyDown(input,{key:"Escape"});
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(input);
    fireEvent.click(input);
    await screen.findByRole("option",{name:/Aufgaben/});
    fireEvent.keyDown(input,{key:"Enter"});
    expect(navigate).toHaveBeenCalledWith("/dashboard/aufgaben?season=fixture");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("opens only a permitted existing create form, without fetching or writing", () => {
    const input=setup([PERMISSIONS.TASKS_CREATE]);
    fireEvent.change(input,{target:{value:"> Aufgabe erstellen"}});
    expect(screen.getByRole("option",{name:/Aufgabe erstellen/})).toBeTruthy();
    fireEvent.keyDown(input,{key:"Enter"});
    expect(navigate).toHaveBeenCalledWith("/dashboard/aufgaben/neu?season=fixture");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("does not expose create commands to readers or fall back to record lookups", () => {
    const input=setup([PERMISSIONS.TASKS_VIEW]);
    fireEvent.change(input,{target:{value:"> Aufgabe erstellen"}});
    expect(screen.getByRole("status")).toHaveTextContent("Keine verfügbaren Aktionen");
    expect(screen.queryByRole("option")).toBeNull();
    fireEvent.keyDown(input,{key:"Enter"});
    expect(navigate).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("runs a scoped personal shortcut without disclosing any user IDs", async () => {
    fetcher.mockResolvedValue(response([]));
    const input = setup();
    fireEvent.click(screen.getByRole("button", { name: "Meine offenen Aufgaben" }));
    expect(document.activeElement).toBe(input);
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ query: "Meine offenen Aufgaben" });
  });
  it("only previews a selected authorised person outside the result list", async () => {
    fetcher.mockResolvedValue(response([{ kind: "people", title: "Ada Example", href: "/dashboard/persons/p1", reference: null, status: null }, row]));
    const input = setup();
    fireEvent.change(input, { target: { value: "Ada" } });
    const preview = await screen.findByRole("button", { name: "Personenkarte für Ada Example" });
    expect(preview.closest('[role="listbox"]')).toBeNull();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.queryByRole("button", { name: /Personenkarte/ })).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("shows local destinations immediately and doesn't fetch for empty input", () => {
    const input = setup();
    expect(screen.getByRole("option", { name: /Aufgaben/ })).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith("/dashboard/aufgaben?season=fixture");
  });
  it("opens an exact authorized result without mutating its route or accepting injected links", async () => {
    fetcher.mockResolvedValue(response([row, { ...row, href: "//example.invalid" }, { ...row, href: "/vereinsleitung/targets/../private" }]));
    const input = setup();
    fireEvent.change(input, { target: { value: "SCE-47" } });
    expect(await screen.findByRole("option", { name: /Synthetic goal/ })).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "POST", cache: "no-store", body: JSON.stringify({ query: "SCE-47" }) });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith(row.href);
    expect(resolveHref).not.toHaveBeenCalled();
  });
  it.each([
    { kind: "people", query: "Personen Müller", title: "Fixture person", href: "/dashboard/persons/person", wrong: "/dashboard/teams/person" },
    { kind: "documents", query: "Dokument Budget", title: "Fixture document", href: "/dashboard/workspace?document=doc", wrong: "/dashboard/workspace?document=doc&version=unsafe" },
    { kind: "orgUnits", query: "Organisation Finance", title: "Fixture unit", href: "/dashboard/org-units/unit", wrong: "/dashboard/persons/unit" },
    { kind: "meetings", query: "Sitzung Planung", title: "Fixture meeting", href: "/vereinsleitung/meetings/plan", wrong: "/vereinsleitung/meetings/plan/protokoll" },
    { kind: "teams", query: "Team F2", title: "Fixture team", href: "/dashboard/teams/team", wrong: "/dashboard/persons/team" },
  ])("opens an authorized $kind result and rejects a cross-kind route", async ({ kind, query, title, href, wrong }) => {
    const result = { kind, title, href, reference: null, status: null };
    fetcher.mockResolvedValue(response([result, { ...result, href: wrong }, { ...result, href: "//example.invalid" }]));
    const input = setup();
    fireEvent.change(input, { target: { value: query } });
    expect(await screen.findByRole("option", { name: new RegExp(title) })).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith(href);
    expect(resolveHref).not.toHaveBeenCalled();
  });
  it("aborts superseded requests, ignores stale replies and labels unsupported queries", async () => {
    const old = deferred(), fresh = deferred();
    fetcher.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const input = setup();
    fireEvent.change(input, { target: { value: "SCE-47" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: "SCE-48" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => { fresh.resolve(response([{ ...row, title: "Current result" }])); });
    expect(await screen.findByText("Current result")).toBeTruthy();
    await act(async () => { old.resolve(response([row])); });
    expect(screen.queryByText("Synthetic goal")).toBeNull();
    fireEvent.change(input, { target: { value: "Team:F2 morgen" } });
    expect(screen.getByRole("status").textContent).toContain("noch nicht verfügbar");
    expect(screen.queryByText("Current result")).toBeNull();
  });
  it.each(["success", "failure"])("keeps Enter on the chosen local destination after %s", async outcome => {
    const reply = deferred();
    fetcher.mockReturnValueOnce(reply.promise);
    const input = setup();
    fireEvent.change(input, { target: { value: "Aufg" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const activeId = input.getAttribute("aria-activedescendant");
    await act(async () => {
      reply.resolve(outcome === "failure" ? { ok: false } as Response : response(
        Array.from({ length: 8 }, (_, i) => ({ ...row, href: row.href + i, title: "Result " + i })),
      ));
    });
    if (outcome === "success") expect(await screen.findByText("Result 0")).toBeTruthy();
    else expect(screen.getByRole("status").textContent).toContain("vorübergehend");
    expect(input.getAttribute("aria-activedescendant")).toBe(activeId);
    expect(screen.getByRole("option", { selected: true }).textContent).toContain("Aufgaben");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith("/dashboard/aufgaben?season=fixture");
  });
  it("keeps the inline list mounted, aborts the old query and retains the deliberate selection", async () => {
    const old = deferred(), fresh = deferred();
    fetcher.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    function Harness() {
      const input = useRef<HTMLInputElement>(null);
      const controller = useRef<NonNullable<NavigationSearchProps["inline"]>["controller"]["current"]>(null);
      const [query, change] = useState("");
      return <>
        <input ref={input} aria-label="Inline search" value={query}
          onChange={event => controller.current?.changeQuery(event.target.value)}
          onKeyDown={event => controller.current?.handleKey(event)}/>
        <NavigationSearch domains={model} domainLabel={() => "Verein"} navigate={navigate}
          resolveHref={resolveHref} beforeOpen={() => {}} inline={{id:"fixture-inline",query,change,dismiss:()=>{},input,controller}}/>
      </>;
    }
    render(<Harness/>);
    const input=screen.getByRole("textbox",{name:"Inline search"});
    const list=screen.getByRole("listbox");
    fireEvent.change(input,{target:{value:"Auf"}});
    await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
    fireEvent.change(input,{target:{value:"Aufg"}});
    await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    expect(screen.getByRole("listbox")).toBe(list);
    fireEvent.keyDown(input,{key:"ArrowDown"});
    await act(async()=>{fresh.resolve(response([{...row,title:"Current remote result"}]));});
    await act(async()=>{old.resolve(response([row]));});
    expect(screen.queryByText("Synthetic goal")).toBeNull();
    expect(screen.getByRole("option",{selected:true}).textContent).toContain("Aufgaben");
    expect(input.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option",{selected:true}).id);
    fireEvent.keyDown(input,{key:"Enter"});
    expect(navigate).toHaveBeenCalledWith("/dashboard/aufgaben?season=fixture");
  });
  it("reuses authorized quick links across a closed dialog while clearing remote results and preserving focus", async () => {
    const input=setup();
    const trigger=screen.getByRole("button",{name:"Verein durchsuchen",exact:true});
    const defaultRow=screen.getByRole("option",{name:/Aufgaben/});
    fireEvent.click(screen.getByRole("button",{name:"Suche schliessen"}));
    expect(screen.queryByRole("option")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    expect(screen.getByRole("option",{name:/Aufgaben/})).toBe(defaultRow);
    fetcher.mockResolvedValueOnce(response([row]));
    fireEvent.change(input,{target:{value:"SCE-000047"}});
    expect(await screen.findByText("Synthetic goal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Suche schliessen"}));
    expect(screen.queryByText("Synthetic goal")).toBeNull();
    fireEvent.click(trigger);
    expect(screen.queryByText("Synthetic goal")).toBeNull();
    expect(screen.getByRole("option",{name:/Aufgaben/})).toBeTruthy();
  });
  it("shows an explicit fetch failure and clears results on close", async () => {
    fetcher.mockRejectedValueOnce(new Error("network"));
    const input = setup();
    fireEvent.change(input, { target: { value: "SCE-47" } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("vorübergehend"));
    fireEvent.click(screen.getByRole("button", { name: "Suche schliessen" }));
    const trigger = screen.getByRole("button", { name: "Verein durchsuchen" });
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(trigger);
    expect(navigate).not.toHaveBeenCalled();
  });
});
