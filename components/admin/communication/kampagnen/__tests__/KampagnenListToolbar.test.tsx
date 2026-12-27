// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KampagnenListToolbar } from "../KampagnenListToolbar";
const state=vi.hoisted(()=>({push:vi.fn(),query:""}));
vi.mock("next/navigation",()=>({useRouter:()=>({push:state.push}),useSearchParams:()=>new URLSearchParams(state.query)}));
vi.mock("../KampagneCreateTrigger",()=>({default:()=>null}));
afterEach(()=>{cleanup();state.push.mockReset();state.query="";});

it("keeps search and status while toggling the existing own-campaign filter",()=>{
 state.query="q=Test&status=DRAFT";
 const {rerender}=render(<KampagnenListToolbar canSend/>);
 const control=screen.getByRole("switch",{name:"Meine Kampagnen"});
 expect(control).not.toBeChecked();
 fireEvent.click(control);
 expect(state.push).toHaveBeenLastCalledWith("?q=Test&status=DRAFT&mine=1");
 state.query="q=Test&status=DRAFT&mine=1";
 rerender(<KampagnenListToolbar canSend/>);
 expect(control).toBeChecked();
 fireEvent.click(control);
 expect(state.push).toHaveBeenLastCalledWith("?q=Test&status=DRAFT");
});

it("does not offer a sender-only filter to a reader",()=>{
 render(<KampagnenListToolbar canSend={false}/>);
 expect(screen.queryByRole("switch")).toBeNull();
 expect(state.push).not.toHaveBeenCalled();
});
