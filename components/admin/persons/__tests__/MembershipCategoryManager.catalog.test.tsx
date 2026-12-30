// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MembershipCategoryManager, { type CategoryRow } from "../MembershipCategoryManager";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const version="2026-12-27T16:38:00.000Z";
const row:CategoryRow={id:"a",name:"Kinderfussball",legacyType:"ACTIVE_MEMBER",colorHex:"#26694B",archivedAt:null,updatedAt:version};
const archived:CategoryRow={...row,id:"b",name:"Historisch",archivedAt:version};

it("searches actual catalogue records; shows counts only to taxonomy managers",()=>{
  const {rerender}=render(<MembershipCategoryManager initialCategories={[row,archived]} canManage initialUsage={{a:12,b:4}}/>);
  expect(screen.getByText("12")).toBeTruthy();
  expect(screen.queryByText("Historisch")).toBeNull();
  fireEvent.click(screen.getByRole("switch",{name:/Archivierte anzeigen/}));
  expect(screen.getByText("Historisch")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"historisch"}});
  expect(screen.queryByText("Kinderfussball")).toBeNull();
  expect(screen.getByText("1 von 2 Typen")).toBeTruthy();
  rerender(<MembershipCategoryManager initialCategories={[row,archived]} canManage={false} initialUsage={{a:12,b:4}}/>);
  expect(screen.queryByText("4")).toBeNull();
  expect(screen.queryByRole("button",{name:/wiederherstellen/})).toBeNull();
});
it("requires explicit confirmation before archive and preserves the selected version",async()=>{
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({category:{...row,archivedAt:version}})});
  vi.stubGlobal("fetch",fetcher);
  render(<MembershipCategoryManager initialCategories={[row]} canManage initialUsage={{a:12}}/>);
  fireEvent.click(screen.getByRole("button",{name:"Kinderfussball archivieren"}));
  const dialog=screen.getByRole("region",{name:"Statusänderung bestätigen"});
  expect(within(dialog).getByText("12 verknüpfte Mitgliedschaften")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button",{name:"Jetzt archivieren"}));
  expect(await screen.findByText("Gespeichert.")).toBeTruthy();
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({action:"archive",id:"a",version});
  expect(screen.queryByText("Kinderfussball")).toBeNull();
});
it("supports keyboard-editable custom hex and accessible palette without invalid save",()=>{
  render(<MembershipCategoryManager initialCategories={[row]} canManage/>);
  fireEvent.click(screen.getByRole("button",{name:"Kinderfussball bearbeiten"}));
  fireEvent.click(screen.getByRole("button",{name:"Gold"}));
  const hex=screen.getByRole("textbox",{name:"Hex-Farbwert"});
  expect(hex).toHaveValue("#D1B178");
  fireEvent.change(hex,{target:{value:"#12"}});
  expect(screen.getByRole("button",{name:"Speichern"})).toBeDisabled();
  fireEvent.change(hex,{target:{value:"#FFFFFF"}});
  expect(screen.getByText("Kontrast 21.00:1")).toBeTruthy();
  expect(screen.getByRole("button",{name:"Speichern"})).toBeEnabled();
});
