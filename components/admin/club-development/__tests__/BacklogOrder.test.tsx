// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import BacklogOrder from "../BacklogOrder";

const rows = ["Personal","Finanzen","Jugend"].map(title => ({id:title,title,updatedAt:"2026-08-12T12:00:00.000Z"}));
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
it("moves with arrows or a position, then saves only the ordered revisions",async()=>{
  const request = vi.fn().mockResolvedValue(Response.json({changed:2}));
  vi.stubGlobal("fetch",request);
  const close=vi.fn();
  render(<BacklogOrder rows={rows} onClose={close}/>);
  const save=screen.getByRole("button",{name:"Speichern"});
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Nach unten · Personal"));
  expect(screen.getByLabelText("Position · Personal")).toHaveValue(2);
  const position=screen.getByLabelText("Position · Jugend");
  fireEvent.change(position,{target:{value:"1"}});
  fireEvent.keyDown(position,{key:"Enter"});
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(save);
  await waitFor(()=>expect(close).toHaveBeenCalledWith("saved"));
  expect(JSON.parse(request.mock.calls[0][1].body).order).toEqual([rows[2],rows[1],rows[0]].map(({id,updatedAt})=>({id,updatedAt})));
});
it("requires reload after a conflict without retrying", async()=>{
  const request=vi.fn().mockResolvedValue(Response.json({error:"Veraltet"},{status:409}));
  vi.stubGlobal("fetch",request);
  const close=vi.fn();
  render(<BacklogOrder rows={rows} onClose={close}/>);
  fireEvent.click(screen.getByLabelText("Nach oben · Jugend"));
  fireEvent.click(screen.getByText("Speichern"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Veraltet");
  fireEvent.click(screen.getByText("Neu laden"));
  expect(close).toHaveBeenCalledWith("reload");
  expect(request).toHaveBeenCalledTimes(1);
});

it("validates numeric positions and supports touch apply or cancel without saving", () => {
  render(<BacklogOrder rows={rows} onClose={vi.fn()}/>);
  const input = screen.getByLabelText("Position · Personal");
  fireEvent.change(input, {target:{value:"4"}});
  expect(screen.getByLabelText("Position übernehmen · Personal")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Position zurücksetzen · Personal"));
  expect(input).toHaveValue(1);
  fireEvent.change(input, {target:{value:"3"}});
  fireEvent.click(screen.getByLabelText("Position übernehmen · Personal"));
  expect(screen.getAllByRole("listitem")[2]).toHaveTextContent("Personal");
  expect(screen.getByText("Speichern")).toBeEnabled();
});

it("ranks using the grip without persisting until confirmed", () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<BacklogOrder rows={rows} onClose={vi.fn()} />);
  const grip = screen.getByLabelText("Verschieben · Jugend");
  fireEvent.keyDown(grip, { key: "Home" });
  expect(screen.getByLabelText("Position · Jugend")).toHaveValue(1);
  fireEvent.keyDown(grip, { key: "ArrowDown" });
  expect(screen.getByLabelText("Position · Jugend")).toHaveValue(2);
  fireEvent.keyDown(grip, { key: "End" });
  expect(screen.getByRole("button", { name: "Speichern" })).toBeDisabled();
  expect(request).not.toHaveBeenCalled();
});
