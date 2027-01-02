// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";
import { WorkspaceDocumentTable } from "../WorkspaceDocumentTable";
import { discoverWorkspaceFiles } from "@/lib/workspace/ui/workspace-list-discovery";

vi.mock("next-intl", () => ({ useLocale: () => "de-CH", useTranslations: () => (key: string, values?: Record<string, unknown>) => key + (values ? " " + JSON.stringify(values) : "") }));
vi.mock("../WorkspaceDocumentRow", () => ({ WorkspaceDocumentRow: ({ document, rowIndex, bulkSelected, bulkDisabled, onToggleBulk }: { document: WorkspaceDocumentListItemDto; rowIndex?: number; bulkSelected?: boolean; bulkDisabled?: boolean; onToggleBulk?: (id: string) => void }) => <tr aria-rowindex={rowIndex}><td>{document.name}{bulkSelected !== undefined ? <button type="button" role="switch" aria-checked={bulkSelected} disabled={bulkDisabled} aria-label={"Select " + document.name} onClick={() => onToggleBulk?.(document.id)}>Toggle</button> : null}</td></tr> }));
vi.mock("../WorkspaceListViewOptions", () => ({ WorkspaceListViewOptions: () => null }));
vi.mock("../WorkspaceBatchMoveDialog", () => ({ WorkspaceBatchMoveDialog: ({documents,scopeValid}:{documents:WorkspaceDocumentListItemDto[];scopeValid:boolean}) => <div role="dialog" aria-label="Batch move">{documents.map(document=>document.id).join(",")};{String(scopeValid)}</div> }));

function document(id: string, name: string, version: { filename: string; mimeType: string } | null, updatedAt: string): WorkspaceDocumentListItemDto {
  return { id, folderId: "folder", name, status: "ACTIVE", currentVersionId: version ? "v-" + id : null, createdByUserId: null, updatedByUserId: null, createdAt: new Date("2026-12-01"), updatedAt: new Date(updatedAt),
    currentVersion: version ? { ...version, id: "v-" + id, versionNumber: 1, sizeBytes: 100, createdAt: new Date("2026-12-01") } : null };
}
const documents = [
  document("a", "Protokoll 10", { filename: "Übersicht.pdf", mimeType: "application/pdf" }, "2026-12-20"),
  document("b", "Protokoll 2", { filename: "bild.png", mimeType: "image/png" }, "2026-12-29"),
  document("c", "Entwurf", null, "2026-12-24"),
];
it("searches only authorized DTOs with accent-insensitive matching and stable natural sort without mutating input", () => {
  expect(discoverWorkspaceFiles(documents, { query: "ubersicht protokoll", sort: "name", filter: "pdf", locale: "de-CH" }).map(item => item.id)).toEqual(["a"]);
  expect(discoverWorkspaceFiles(documents, { query: "protokoll", sort: "name", filter: "all", locale: "de-CH" }).map(item => item.id)).toEqual(["b", "a"]);
  expect(discoverWorkspaceFiles(documents, { query: "", sort: "modified", filter: "all", locale: "de-CH" }).map(item => item.id)).toEqual(["b", "c", "a"]);
  expect(documents.map(item => item.id)).toEqual(["a", "b", "c"]);
});
it("filters and sorts mounted rows, distinguishes no matches from an empty folder, and resets the filters", () => {
  render(<WorkspaceDocumentTable documents={documents} />);
  fireEvent.change(screen.getByRole("searchbox", { name: "searchInFolder" }), { target: { value: "übersicht" } });
  expect(screen.getByText("Protokoll 10")).toBeInTheDocument();
  expect(screen.queryByText("Protokoll 2")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "fileTypeLabel" }), { target: { value: "image" } });
  expect(screen.getByText("noMatchingFiles")).toBeInTheDocument();
  expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "clearFilters" }));
  fireEvent.change(screen.getByRole("combobox", { name: "sortLabel" }), { target: { value: "modified" } });
  expect(within(screen.getByRole("grid")).getAllByRole("row").slice(1).map(row => row.textContent)).toEqual(["Protokoll 2", "Entwurf", "Protokoll 10"]);
});

it("copies only selected visible active internal links, clears on filter or access-list change and reports clipboard failure", async () => {
  const writeText=vi.fn<(text:string)=>Promise<void>>().mockResolvedValue(undefined);
  const previous=Object.getOwnPropertyDescriptor(navigator,"clipboard");
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
  try {
    const archived={...documents[2],id:"archived",name:"Archived",status:"ARCHIVED" as const};
    const {rerender}=render(<WorkspaceDocumentTable documents={[...documents,archived]} />);
    fireEvent.click(screen.getByRole("button",{name:"bulkSelection"}));
    expect(screen.queryByRole("switch",{name:"Select Archived"})).toBeNull();
    const selectA=screen.getByRole("switch",{name:"Select Protokoll 10"});
    fireEvent.click(selectA);
    expect(selectA).toHaveAttribute("aria-checked","true");
    fireEvent.click(screen.getByRole("switch",{name:"Select Protokoll 2"}));
    fireEvent.click(screen.getByRole("button",{name:"bulkCopyLinks"}));
    await waitFor(()=>expect(screen.getByText('bulkCopied {"count":2}')).toBeVisible());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(window.location.origin+"/dashboard/workspace?document=a\n"+window.location.origin+"/dashboard/workspace?document=b");
    expect(writeText.mock.calls[0]?.[0]??"").not.toMatch(/storage|token|Protokoll|archived/i);

    fireEvent.change(screen.getByRole("searchbox",{name:"searchInFolder"}),{target:{value:"übersicht"}});
    expect(screen.getByRole("button",{name:"bulkCopyLinks"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"bulkSelectVisible"}));
    expect(screen.getByRole("switch",{name:"Select Protokoll 10"})).toHaveAttribute("aria-checked","true");
    fireEvent.change(screen.getByRole("searchbox",{name:"searchInFolder"}),{target:{value:""}});
    fireEvent.click(screen.getByRole("switch",{name:"Select Protokoll 10"}));
    rerender(<WorkspaceDocumentTable documents={[documents[1],documents[2]]}/>);
    expect(screen.getByRole("button",{name:"bulkCopyLinks"})).toBeDisabled();
    rerender(<WorkspaceDocumentTable documents={documents}/>);
    expect(screen.getByRole("switch",{name:"Select Protokoll 10"})).toHaveAttribute("aria-checked","false");
    fireEvent.click(screen.getByRole("switch",{name:"Select Protokoll 2"}));
    writeText.mockRejectedValueOnce(new Error("Clipboard denied"));
    fireEvent.click(screen.getByRole("button",{name:"bulkCopyLinks"}));
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("bulkCopyFailed"));
    expect(screen.getByRole("switch",{name:"Select Protokoll 2"})).toHaveAttribute("aria-checked","true");
    fireEvent.click(screen.getByRole("button",{name:"bulkClear"}));
    expect(screen.getByRole("button",{name:"bulkCopyLinks"})).toBeDisabled();
  } finally {
    if(previous)Object.defineProperty(navigator,"clipboard",previous);else Reflect.deleteProperty(navigator,"clipboard");
  }
});

it("bounds select-all to 50 active files and prevents selection above the cap", () => {
  const many=Array.from({length:51},(_,i)=>document("many-"+i,"File "+i,null,"2026-12-24"));
  render(<WorkspaceDocumentTable documents={many}/>);
  fireEvent.click(screen.getByRole("button",{name:"bulkSelection"}));
  expect(screen.queryByRole("button",{name:"bulkSelectVisible"})).toBeNull();
  expect(screen.getByText('bulkLimit {"count":50}')).toBeVisible();
  // Every one of the 50 individual selections remains accessible; paging
  // does not reset the selection scope or relax the original cap.
  for(let i=0;i<50;i++){
    if(i>0&&i%10===0)fireEvent.click(screen.getByRole("button",{name:"paginationNext"}));
    fireEvent.click(screen.getByRole("switch",{name:"Select File "+i,exact:true}));
  }
  fireEvent.click(screen.getByRole("button",{name:"paginationNext"}));
  expect(screen.getByRole("switch",{name:"Select File 50",exact:true})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"bulkClear"}));
  expect(screen.getByRole("switch",{name:"Select File 50",exact:true})).toBeEnabled();
});

it("exposes bulk move only for a bounded same-folder editable selection and invalidates its dialog when access changes",async()=>{
  const editable=documents.map(document=>({...document,canEditDocument:true}));
  const folders=[{id:"target",parentId:null,name:"Target",description:null,displayOrder:1,createdByUserId:null,updatedByUserId:null,createdAt:"2026-12-01",updatedAt:"2026-12-01",children:[]}];
  const {rerender}=render(<WorkspaceDocumentTable documents={editable} folders={folders}/>);
  fireEvent.click(screen.getByRole("button",{name:"bulkSelection"}));
  const move=screen.getByRole("button",{name:"bulkMove"});
  expect(move).toBeDisabled();
  fireEvent.click(screen.getByRole("switch",{name:"Select Protokoll 10"}));
  expect(move).toBeDisabled();
  fireEvent.click(screen.getByRole("switch",{name:"Select Protokoll 2"}));
  expect(move).toBeEnabled();
  fireEvent.click(move);
  expect(await screen.findByRole("dialog",{name:"Batch move"})).toHaveTextContent("a,b;true");
  rerender(<WorkspaceDocumentTable documents={[{...editable[0]!,canEditDocument:false},editable[1]!,editable[2]!]} folders={folders}/>);
  expect(screen.getByRole("dialog",{name:"Batch move"})).toHaveTextContent("a,b;false");
  expect(move).toBeDisabled();
});

it("pages all authorized matches, preserves cross-page selection and exact total row semantics",()=>{
  const many=Array.from({length:50},(_,i)=>document("many-"+i,"File "+i,null,"2026-12-24"));
  render(<WorkspaceDocumentTable documents={many}/>);
  const grid=screen.getByRole("grid");
  expect(grid).toHaveAttribute("aria-rowcount","51");
  expect(within(grid).getAllByRole("row")).toHaveLength(11);
  expect(screen.queryByText("File 10")).not.toBeInTheDocument();
  const next=screen.getByRole("button",{name:"paginationNext"});
  const previous=screen.getByRole("button",{name:"paginationPrevious"});
  expect(previous).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"bulkSelection"}));
  fireEvent.click(screen.getByRole("switch",{name:"Select File 0",exact:true}));
  fireEvent.click(next);
  expect(screen.getByText("File 10").closest("tr")).toHaveAttribute("aria-rowindex","12");
  fireEvent.click(screen.getByRole("switch",{name:"Select File 10",exact:true}));
  expect(screen.getByText('bulkSelectedCount {"count":2}')).toBeVisible();
  for(let i=0;i<3;i++)fireEvent.click(next);
  expect(within(grid).getAllByRole("row")).toHaveLength(11);
  expect(screen.getByText("File 49").closest("tr")).toHaveAttribute("aria-rowindex","51");
  expect(next).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"bulkSelectVisible"}));
  expect(screen.getByText('bulkSelectedCount {"count":50}')).toBeVisible();
  for(let i=0;i<4;i++)fireEvent.click(previous);
  expect(screen.getByRole("switch",{name:"Select File 0",exact:true})).toHaveAttribute("aria-checked","true");
  fireEvent.change(screen.getByRole("searchbox",{name:"searchInFolder"}),{target:{value:"File 49"}});
  expect(screen.getByText("File 49")).toBeVisible();
  expect(screen.queryByText("File 0")).not.toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"paginationNext"})).toBeNull();
  expect(screen.getByRole("button",{name:"bulkCopyLinks"})).toBeDisabled();
  fireEvent.change(screen.getByRole("searchbox",{name:"searchInFolder"}),{target:{value:""}});
  expect(screen.getByText("File 0")).toBeVisible();
  expect(screen.getByRole("switch",{name:"Select File 0",exact:true})).toHaveAttribute("aria-checked","false");
});
it("reveals a deep-linked selected document, respects manual paging, resets sort, and clamps after removal",()=>{
  const many=Array.from({length:45},(_,i)=>document("many-"+i,"File "+i,null,"2026-12-24"));
  const {rerender}=render(<WorkspaceDocumentTable documents={many} selectedDocumentId="many-44"/>);
  expect(screen.getByText("File 44")).toBeVisible();
  expect(screen.getByRole("button",{name:"paginationNext"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"paginationPrevious"}));
  expect(screen.getByText("File 30")).toBeVisible();
  rerender(<WorkspaceDocumentTable documents={many} selectedDocumentId="many-44"/>);
  expect(screen.getByText("File 30")).toBeVisible();
  rerender(<WorkspaceDocumentTable documents={many} selectedDocumentId="many-1"/>);
  expect(screen.getByText("File 1")).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"paginationNext"}));
  fireEvent.change(screen.getByRole("combobox",{name:"sortLabel"}),{target:{value:"name"}});
  expect(screen.getByText("File 0")).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"paginationNext"}));
  fireEvent.click(screen.getByRole("button",{name:"paginationNext"}));
  rerender(<WorkspaceDocumentTable documents={many.slice(0,12)} selectedDocumentId="many-1"/>);
  expect(screen.getByRole("button",{name:"paginationNext"})).toBeDisabled();
  expect(screen.getByText("File 11")).toBeVisible();
  expect(screen.getByRole("grid")).toHaveAttribute("aria-rowcount","13");
});
