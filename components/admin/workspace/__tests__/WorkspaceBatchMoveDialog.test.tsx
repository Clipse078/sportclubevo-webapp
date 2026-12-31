// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WorkspaceBatchMoveDialog } from "../WorkspaceBatchMoveDialog";
import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";

const refresh=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("next-intl",()=>({useTranslations:()=>(key:string,values?:Record<string,unknown>)=>key+(values?" "+JSON.stringify(values):"")}));
const folders=[{id:"target",parentId:null,name:"Target",description:null,displayOrder:1,createdByUserId:null,updatedByUserId:null,createdAt:"2026-12-01",updatedAt:"2026-12-01",children:[]}];
const documents:WorkspaceDocumentListItemDto[]=["a","b"].map(id=>({id,name:"File "+id,folderId:"source",canEditDocument:true,status:"ACTIVE",currentVersionId:null,currentVersion:null,createdByUserId:null,updatedByUserId:null,createdAt:new Date(),updatedAt:new Date()}));
const impact=(id:string)=>Response.json({allowed:true,impact:{documentId:id,newFolderId:"target",outcome:"ALLOWED_NO_ACCESS_CHANGE"}});
const moved=(id:string)=>Response.json({success:true,document:{documentId:id,folderId:"target"}});
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()});

it("requires explicit preview and second confirmation, shows accurate partial result and refreshes only on close",async()=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(impact("a")).mockResolvedValueOnce(impact("b")).mockResolvedValueOnce(moved("a")).mockResolvedValueOnce(Response.json({error:"conflict"},{status:409}));
  vi.stubGlobal("fetch",fetchMock);
  const onClose=vi.fn();
  render(<WorkspaceBatchMoveDialog documents={documents} folders={folders} scopeValid onClose={onClose}/>);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("destination"),{target:{value:"target"}});
  expect(screen.queryByRole("button",{name:"confirm"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"check"}));
  await screen.findByText('ready {"count":2}');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls.every(call=>String(call[0]).endsWith("move-impact"))).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"confirm"}));
  await screen.findByText('moved {"count":1,"total":2}');
  expect(screen.getByText('rejected {"name":"File b"}')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"closeRefresh"}));
  expect(onClose).toHaveBeenCalledWith(true);
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("does not expose confirmation after a denied preview",async()=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(Response.json({allowed:false,impact:{outcome:"DENIED_ACCESS_WIDENING"}}));
  vi.stubGlobal("fetch",fetchMock);
  const onClose=vi.fn();
  render(<WorkspaceBatchMoveDialog documents={documents} folders={folders} scopeValid onClose={onClose}/>);
  fireEvent.change(screen.getByLabelText("destination"),{target:{value:"target"}});
  fireEvent.click(screen.getByRole("button",{name:"check"}));
  await screen.findByText("denied");
  expect(screen.queryByRole("button",{name:"confirm"})).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button",{name:"cancel"}));
  expect(onClose).toHaveBeenCalledWith(false);
  expect(refresh).not.toHaveBeenCalled();
});

it("cannot confirm a preview after the selection or permissions change",async()=>{
  const fetchMock=vi.fn().mockResolvedValueOnce(impact("a")).mockResolvedValueOnce(impact("b"));
  vi.stubGlobal("fetch",fetchMock);
  const onClose=vi.fn();
  const {rerender}=render(<WorkspaceBatchMoveDialog documents={documents} folders={folders} scopeValid onClose={onClose}/>);
  fireEvent.change(screen.getByLabelText("destination"),{target:{value:"target"}});
  fireEvent.click(screen.getByRole("button",{name:"check"}));
  await screen.findByText('ready {"count":2}');
  rerender(<WorkspaceBatchMoveDialog documents={documents} folders={folders} scopeValid={false} onClose={onClose}/>);
  await waitFor(()=>expect(screen.getByText("scopeChanged")).toBeVisible());
  expect(screen.queryByRole("button",{name:"confirm"})).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
