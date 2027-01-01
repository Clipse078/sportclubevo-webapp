// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useState, type ReactNode } from "react";
import { WorkspaceThreePaneLayout } from "../layout/WorkspaceThreePaneLayout";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/ui/Sheet", () => ({
  Sheet: ({open,onClose,title,children}: {open:boolean;onClose:()=>void;title:string;children:ReactNode}) =>
    open ? <section role="dialog" aria-label={title}>{children}<button onClick={onClose}>Close {title}</button></section> : null,
}));

let width = 390;
const queries = new Map<string, Set<() => void>>();
function resize(next: number) {
  act(() => { width=next; for(const listeners of queries.values()) for(const listener of listeners) listener(); });
}
beforeEach(() => {
  width=390;
  queries.clear();
  localStorage.clear();
  vi.stubGlobal("matchMedia", (query: string) => {
    const listeners=queries.get(query) ?? new Set<() => void>();
    queries.set(query,listeners);
    const threshold=Number(query.match(/(\d+)px/)?.[1] ?? 0);
    return { get matches() { return width>=threshold; }, addEventListener: (_:string,listener:()=>void)=>listeners.add(listener), removeEventListener: (_:string,listener:()=>void)=>listeners.delete(listener) };
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function Harness() {
  const [inspectorOpen,setInspectorOpen]=useState(false);
  return <WorkspaceThreePaneLayout nav={<div data-testid="folder-tree">Folder tree</div>}
    main={<div data-testid="main">Main workspace</div>} inspector={<div data-testid="details">Details</div>}
    inspectorOpen={inspectorOpen} onInspectorOpenChange={setInspectorOpen} navDrawerTitle="Folders" />;
}
it("mounts a single folder tree only while the phone navigation drawer is open", () => {
  render(<Harness />);
  expect(screen.queryAllByTestId("folder-tree")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button",{name:"openNavDrawer"}));
  const drawer=screen.getByRole("dialog",{name:"Folders"});
  expect(within(drawer).getByTestId("folder-tree")).toBeInTheDocument();
  expect(screen.getAllByTestId("folder-tree")).toHaveLength(1);
  fireEvent.click(within(drawer).getByRole("button",{name:"Close Folders"}));
  expect(screen.queryAllByTestId("folder-tree")).toHaveLength(0);
  expect(screen.getByTestId("main")).toBeInTheDocument();
});
it("moves the folder tree to the desktop rail and never resurrects a stale drawer", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button",{name:"openNavDrawer"}));
  resize(1440);
  expect(screen.queryByRole("dialog",{name:"Folders"})).not.toBeInTheDocument();
  expect(screen.getAllByTestId("folder-tree")).toHaveLength(1);
  expect(screen.getByTestId("folder-tree").closest("aside")).not.toBeNull();
  resize(390);
  expect(screen.queryAllByTestId("folder-tree")).toHaveLength(0);
  expect(screen.queryByRole("dialog",{name:"Folders"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"openNavDrawer"}));
  expect(screen.getAllByTestId("folder-tree")).toHaveLength(1);
});
it("preserves one inspector across phone, tablet and desktop and closes it explicitly", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button",{name:"openInspector"}));
  expect(screen.getAllByTestId("details")).toHaveLength(1);
  expect(screen.getByRole("dialog",{name:"inspectorSheetTitle"})).toBeInTheDocument();
  resize(1100);
  expect(screen.getAllByTestId("folder-tree")).toHaveLength(1);
  expect(screen.getAllByTestId("details")).toHaveLength(1);
  resize(1440);
  expect(screen.queryByRole("dialog",{name:"inspectorSheetTitle"})).not.toBeInTheDocument();
  expect(within(screen.getByTestId("workspace-inspector-pane")).getByTestId("details")).toBeInTheDocument();
  expect(screen.getAllByTestId("details")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"closeInspector"}));
  expect(screen.queryAllByTestId("details")).toHaveLength(0);
  resize(320);
  expect(screen.queryAllByTestId("details")).toHaveLength(0);
});
