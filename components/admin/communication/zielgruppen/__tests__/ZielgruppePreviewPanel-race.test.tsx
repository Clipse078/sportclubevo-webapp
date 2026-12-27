// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { EMPTY_ZIELGRUPPE_EDITOR_DEFINITION as empty } from "@/lib/communication/zielgruppen/editor-model";
import ZielgruppePreviewPanel from "../ZielgruppePreviewPanel";

const { preview }=vi.hoisted(()=>({preview:vi.fn()}));
vi.mock("@/app/(admin)/dashboard/communication/zielgruppen/actions",()=>({previewZielgruppeRecipientsAction:preview}));
const first={...empty,includePersonIds:["first"]};
const second={...empty,includePersonIds:["second"]};
function result(name:string) {
  return {ok:true,data:{candidates:1,excluded:0,effective:1,externalCount:0,scopeNotice:null,hasMore:false,
    recipients:[{kind:"PERSON",personId:name,displayName:name,includedPaths:[]}]}};
}
beforeEach(()=>{vi.resetAllMocks();});
it("never displays a late result from the preceding audience definition",async()=>{
  let complete!: (value: ReturnType<typeof result>)=>void;
  preview.mockReturnValueOnce(new Promise(resolve=>{complete=resolve;})).mockResolvedValueOnce(result("Aktuelle Person"));
  const stats=vi.fn();
  const view=render(<ZielgruppePreviewPanel definition={first} onStatsChange={stats}/>);
  fireEvent.click(screen.getByRole("button",{name:"Vorschau aktualisieren"}));
  view.rerender(<ZielgruppePreviewPanel definition={second} onStatsChange={stats}/>);
  fireEvent.click(screen.getByRole("button",{name:"Vorschau aktualisieren"}));
  expect(await screen.findByText("Aktuelle Person")).toBeVisible();
  await act(async()=>complete(result("Veraltete Person")));
  expect(screen.queryByText("Veraltete Person")).toBeNull();
  expect(screen.getByText("Aktuelle Person")).toBeVisible();
  expect(stats).toHaveBeenLastCalledWith({totalRecipients:1,personCount:1,externalCount:0,excluded:0});
  view.rerender(<ZielgruppePreviewPanel definition={empty} onStatsChange={stats}/>);
  expect(screen.queryByText("Aktuelle Person")).toBeNull();
  expect(stats).toHaveBeenLastCalledWith(null);
});
it("clears earlier rows after a failed retry and exposes a retry control",async()=>{
  preview.mockResolvedValueOnce(result("Alt")).mockRejectedValueOnce(new Error("private error"));
  render(<ZielgruppePreviewPanel definition={first}/>);
  const button=screen.getByRole("button",{name:"Vorschau aktualisieren"});
  fireEvent.click(button);
  expect(await screen.findByText("Alt")).toBeVisible();
  fireEvent.click(button);
  await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Bitte erneut versuchen"));
  expect(screen.queryByText("Alt")).toBeNull();
  expect(screen.getByRole("button",{name:"Vorschau aktualisieren"})).toBeEnabled();
});
