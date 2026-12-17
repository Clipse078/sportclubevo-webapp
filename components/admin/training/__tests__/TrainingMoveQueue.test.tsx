/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TrainingMoveQueue } from "../TrainingMoves";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("loads the embedded queue on demand and keeps history separate", async()=>{
  const read=vi.fn().mockImplementation(async()=>Response.json([]));
  vi.stubGlobal("fetch",read);
  render(<TrainingMoveQueue/>);
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(/Verschiebungsanfragen/));
  await screen.findByText("Keine offenen Anfragen");
  fireEvent.click(screen.getByRole("button",{name:"Verlauf"}));
  await screen.findByText("Noch keine Entscheidungen");
  expect(read).toHaveBeenCalledTimes(2);
  expect(read.mock.calls[1][0]).toContain("history=1");
});

it("retries a failed list read without submitting a decision",async()=>{
  const read=vi.fn().mockResolvedValueOnce(new Response(null,{status:503})).mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal("fetch",read);
  render(<TrainingMoveQueue expanded/>);
  fireEvent.click(await screen.findByRole("button",{name:"Erneut versuchen"}));
  await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Keine offenen Anfragen"));
  expect(read.mock.calls.map(call=>call[1].method ?? "GET")).toEqual(["GET","GET"]);
});
