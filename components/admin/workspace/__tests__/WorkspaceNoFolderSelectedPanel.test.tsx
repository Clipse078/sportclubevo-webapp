// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
import { WorkspaceNoFolderSelectedPanel } from "../WorkspaceNoFolderSelectedPanel";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("../CreateRootFolderDialog", () => ({ CreateRootFolderDialog: () => <button>Create</button> }));
afterEach(cleanup);

function folder(id: string, name: string, children: WorkspaceFolderDto[] = []): WorkspaceFolderDto {
  return { id, name, children, description:null, displayOrder:0, parentId:null,
    createdByUserId:null, updatedByUserId:null, createdAt:"", updatedAt:"" };
}

it("disambiguates nested matches by path and restores the roots on Escape", () => {
  const folders = [folder("x","Sport",[folder("a/b","Budget")]),folder("y","Marketing",[folder("c","Budget")])];
  render(<WorkspaceNoFolderSelectedPanel folders={folders} canManage={false} />);
  expect(screen.queryByText("Budget")).toBeNull();
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, {target:{value:" BUDg "}});
  expect(screen.getByRole("link",{name:"Budget · Sport"}).getAttribute("href")).toBe("/dashboard/workspace?folder=a%2Fb");
  expect(screen.getByRole("link",{name:"Budget · Marketing"}).getAttribute("href")).toBe("/dashboard/workspace?folder=c");
  fireEvent.change(input,{target:{value:"missing"}});
  expect(screen.getByRole("status").textContent).toBe("empty");
  fireEvent.keyDown(input,{key:"Escape"});
  expect(screen.getByRole("link",{name:"Sport"})).toBeTruthy();
  expect(screen.getByRole("link",{name:"recent"}).getAttribute("href")).toBe("/dashboard/workspace?hub=recent");
});

it("only offers creation to managers when the directory is empty",()=>{
  const ui=render(<WorkspaceNoFolderSelectedPanel folders={[]} canManage={false} />);
  expect(screen.queryByText("Create")).toBeNull();
  expect(screen.getByText("noPermissionNote")).toBeTruthy();
  ui.rerender(<WorkspaceNoFolderSelectedPanel folders={[]} canManage />);
  expect(screen.getByText("Create")).toBeTruthy();
});

it("offers a new root folder even when folders already exist",()=>{
  render(<WorkspaceNoFolderSelectedPanel folders={[folder("a","Sport")]} canManage />);
  expect(screen.getByText("Create")).toBeTruthy();
  expect(screen.getByRole("link",{name:"Sport"})).toBeInTheDocument();
});


it("shows directly accessible root documents even with no visible folders, with search and no create action for readers", () => {
  render(<WorkspaceNoFolderSelectedPanel folders={[]} canManage={false} documents={[
    {id:"root/file",name:"Budget.pdf",updatedAt:"2026-12-29T00:00:00Z",mimeType:"application/pdf",sizeBytes:2048},
    {id:"other",name:"Minutes.txt",updatedAt:"2026-12-29T00:00:00Z",mimeType:"text/plain",sizeBytes:15},
  ]}/>);
  expect(screen.getByRole("link",{name:/Budget.pdf/})).toHaveAttribute("href","/dashboard/workspace?document=root%2Ffile");
  expect(screen.queryByText("Create")).toBeNull();
  expect(screen.queryByText("noPermissionNote")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"budget"}});
  expect(screen.queryByText("Minutes.txt")).toBeNull();
  expect(screen.getByText("Budget.pdf")).toBeInTheDocument();
});
