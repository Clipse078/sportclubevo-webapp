/**
 * @vitest-environment jsdom
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/dynamic", () => ({
  default: () => () => <div data-testid="edit-panel-stub">Edit panel</div>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { TenantDocumentationWorkspaceClient } from "../TenantDocumentationWorkspaceClient";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("TenantDocumentationWorkspaceClient", () => {
  it("opens in read mode by default even when canEdit is true (Club Admin)", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ spaces: [{ id: "space-1", title: "Vereinsleitung" }], tree: [] }),
      }),
    );
    render(
      <TenantDocumentationWorkspaceClient
        pageId="page-1"
        spaceId="space-1"
        pageTitle="Sitzungsprotokolle"
        spaceTitle="Vereinsleitung"
        breadcrumb={["Vereinsleitung", "Sitzungsprotokolle"]}
        canCreatePages
        canEdit
        canPublish
        canManage
        lifecycleState="ACTIVE"
        displayName="Club Admin"
        publishedHtml={null}
        publishedMeta={null}
        publishedContent={null}
        visibilitySummary={{
          inheritedLabel: "Gesamtverein",
          effectiveLabel: "Gesamtverein",
          hasExplicit: false,
        }}
      />,
    );

    expect(screen.getByText("Noch nicht veröffentlicht")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bearbeiten/i })).toBeInTheDocument();
    expect(screen.queryByTestId("edit-panel-stub")).not.toBeInTheDocument();
  });
});
function mount(canCreatePages = true) {
  return render(<TenantDocumentationWorkspaceClient
    pageId="active" spaceId="space-b" pageTitle="Willkommen" spaceTitle="Sport"
    breadcrumb={["Sport"]} canCreatePages={canCreatePages} canEdit={false} canPublish={false}
    canManage={false} lifecycleState="ACTIVE" displayName="Test" publishedHtml={null}
    publishedMeta={null} publishedContent={null}
    visibilitySummary={{inheritedLabel:"Verein", effectiveLabel:"Verein", hasExplicit:false}} />);
}
const tree = {tree:[{id:"active",title:"Start",canView:true,children:[]}]};

it("loads only the current space and cancels child creation without a write", async () => {
  const request = vi.fn().mockResolvedValue({ok:true,json:async()=>tree});
  vi.stubGlobal("fetch",request);
  mount();
  fireEvent.click(screen.getByRole("button",{name:"Seiten und Suche"}));
  const child = await screen.findByRole("button",{name:/Unterseite erstellen für Start/});
  expect(request).toHaveBeenCalledWith("/api/tenant-documentation/spaces/space-b/tree",expect.anything());
  expect(screen.getByRole("link",{name:"Start"})).toHaveAttribute("aria-current","page");
  fireEvent.click(child);
  fireEvent.keyDown(screen.getByLabelText("Titel der Unterseite"),{key:"Escape"});
  expect(screen.queryByLabelText("Titel der Unterseite")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("retains the title and parent on a failed create",async()=>{
  const request = vi.fn().mockResolvedValueOnce({ok:true,json:async()=>tree})
    .mockResolvedValueOnce({ok:false,json:async()=>({})});
  vi.stubGlobal("fetch",request);
  mount();
  fireEvent.click(await screen.findByRole("button",{name:/Unterseite erstellen für Start/}));
  fireEvent.change(screen.getByLabelText("Titel der Unterseite"),{target:{value:" Spielbetrieb "}});
  fireEvent.click(screen.getByRole("button",{name:"Erstellen"}));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByLabelText("Titel der Unterseite")).toHaveValue(" Spielbetrieb ");
  expect(request).toHaveBeenLastCalledWith("/api/tenant-documentation/spaces/space-b/pages",
    expect.objectContaining({method:"POST",body:JSON.stringify({title:"Spielbetrieb",parentId:"active"})}));
});

it("separates failed and empty searches and restores the tree for readers",async()=>{
  const request = vi.fn().mockResolvedValueOnce({ok:true,json:async()=>tree})
    .mockResolvedValueOnce({ok:false}).mockResolvedValueOnce({ok:true,json:async()=>({hits:[]})});
  vi.stubGlobal("fetch",request);
  mount(false);
  await screen.findByRole("link",{name:"Start"});
  expect(screen.queryByRole("button",{name:/erstellen/i})).toBeNull();
  const input=screen.getByRole("searchbox");
  fireEvent.change(input,{target:{value:"Sport"}});
  expect(await screen.findByText("Suche fehlgeschlagen.")).toBeInTheDocument();
  fireEvent.change(input,{target:{value:"Budget"}});
  expect(await screen.findByText("Keine Seiten gefunden.")).toBeInTheDocument();
  fireEvent.keyDown(input,{key:"Escape"});
  expect(screen.getByRole("link",{name:"Start"})).toBeInTheDocument();
  expect(screen.queryByText("Papierkorb")).toBeNull();
});

it("opens an explicitly created active draft directly in authoring, but not a read-only draft", () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ok:true,json:async()=>({tree:[]})}));
  const props = {
    pageId:"new-draft",spaceId:"test-space",pageTitle:"New draft",spaceTitle:"Knowledge",
    breadcrumb:["Knowledge"],publishedHtml:null,publishedMeta:null,publishedContent:null,
    canEdit:true,canPublish:true,canCreatePages:true,canManage:true,displayName:"Synthetic editor",
    lifecycleState:"ACTIVE" as const,initialEdit:true,
    visibilitySummary:{inheritedLabel:"Gesamtverein",effectiveLabel:"Gesamtverein",hasExplicit:false},
  };
  const ui=render(<TenantDocumentationWorkspaceClient {...props}/>);
  expect(screen.getByTestId("edit-panel-stub")).toBeInTheDocument();
  ui.unmount();
  render(<TenantDocumentationWorkspaceClient {...props} canEdit={false}/>);
  expect(screen.queryByTestId("edit-panel-stub")).toBeNull();
});

it("rejects duplicate creation submits before the first POST settles", async () => {
  let complete!: (value: unknown) => void;
  const request = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => tree })
    .mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
  vi.stubGlobal("fetch", request);
  mount();
  fireEvent.click(await screen.findByRole("button", { name: /Unterseite erstellen für Start/ }));
  const input = screen.getByLabelText("Titel der Unterseite");
  fireEvent.change(input, { target: { value: "New page" } });
  const form = input.closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(request).toHaveBeenCalledTimes(2);
  complete({ ok: false, json: async () => ({}) });
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(input).toHaveValue("New page");
});
