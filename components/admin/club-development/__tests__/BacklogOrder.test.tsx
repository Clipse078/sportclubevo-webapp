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

it("moves a non-adjacent selection in original order and undoes before saving", () => {
  render(<BacklogOrder rows={rows} onClose={vi.fn()} />);
  fireEvent.click(screen.getByText("Jugend"));
  fireEvent.click(screen.getByText("Personal"), { ctrlKey: true });
  fireEvent.click(screen.getByText("Ganz nach oben"));
  expect(screen.getByLabelText("Position · Personal")).toHaveValue(1);
  expect(screen.getByLabelText("Position · Jugend")).toHaveValue(2);
  fireEvent.click(screen.getByText("Rückgängig"));
  expect(screen.getByLabelText("Position · Jugend")).toHaveValue(3);
});

it("moves a range across pages of a thousand entries without losing hidden rows", async () => {
  const many = Array.from({length:1000}, (_,n) => ({...rows[0],id:String(n),title:"Test "+n}));
  const request = vi.fn().mockResolvedValue(Response.json({changed:1000}));
  vi.stubGlobal("fetch", request);
  render(<BacklogOrder rows={many} onClose={vi.fn()} />);
  fireEvent.click(screen.getByText("Test 1"));
  fireEvent.click(screen.getByText("Test 4"), {shiftKey:true});
  fireEvent.click(screen.getByText("Ganz nach unten"));
  expect(screen.getByLabelText("Position · Test 1")).toHaveValue(997);
  fireEvent.click(screen.getByText("Speichern"));
  const ids = JSON.parse(request.mock.calls[0][1].body).order.map((entry:{id:string})=>entry.id);
  expect(new Set(ids).size).toEqual(1000);
  expect(ids.slice(-4)).toEqual(["1","2","3","4"]);
});

it("offers contextual group ranking and scoped Jira key sequences", () => {
  render(<BacklogOrder rows={rows} onClose={vi.fn()} />);
  fireEvent.click(screen.getByText("Personal"));
  fireEvent.click(screen.getByText("Jugend"), {metaKey:true});
  fireEvent.contextMenu(screen.getByText("Personal"));
  fireEvent.click(screen.getByRole("button",{name:"An den Anfang"}));
  expect(screen.getByLabelText("Position · Jugend")).toHaveValue(2);
  const title = screen.getByText("Jugend");
  fireEvent.keyDown(title,{key:"s"});
  fireEvent.keyDown(title,{key:"b"});
  expect(screen.getByLabelText("Position · Jugend")).toHaveValue(3);
  expect(screen.getByLabelText("Position · Personal")).toHaveValue(2);
});

for (const kind of ["goal","planned"] as const) {
  it(kind+" saves a group against the original order even after a refresh",async()=>{
    const request=vi.fn().mockResolvedValue(Response.json({error:"Veraltet"},{status:409}));
    vi.stubGlobal("fetch",request);
    const close=vi.fn();
    const {rerender}=render(<BacklogOrder rows={rows} kind={kind} onClose={close}/>);
    fireEvent.click(screen.getByText("Personal"));
    fireEvent.click(screen.getByText("Finanzen"),{shiftKey:true});
    fireEvent.click(screen.getByText("Ganz nach unten"));
    rerender(<BacklogOrder rows={[...rows].reverse()} kind={kind} onClose={close}/>);
    fireEvent.click(screen.getByText("Speichern"));
    await screen.findByText("Neu laden");
    expect(request.mock.calls[0][0]).toContain("/"+kind+"-order");
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      before:["Personal","Finanzen","Jugend"],orderedIds:["Jugend","Personal","Finanzen"]
    });
    expect(close).not.toHaveBeenCalled();
  });
}

it("moves the latest selection from an unchanged row control", () => {
  render(<BacklogOrder rows={rows} onClose={vi.fn()} />);
  const down = screen.getByLabelText(/Nach unten .* Personal/);
  fireEvent.click(screen.getByLabelText(/Ausw.hlen .* Personal/));
  fireEvent.click(screen.getByLabelText(/Ausw.hlen .* Finanzen/));
  fireEvent.click(down);
  expect(screen.getByLabelText(/Position .* Jugend/)).toHaveValue(1);
  expect(screen.getByLabelText(/Position .* Personal/)).toHaveValue(2);
  expect(screen.getByLabelText(/Position .* Finanzen/)).toHaveValue(3);
});

it("keeps mobile actions collapsed on first selection and resets after clearing", () => {
  render(<BacklogOrder rows={rows} onClose={vi.fn()} />);
  const check = screen.getByLabelText(/Ausw.hlen .* Personal/);
  fireEvent.click(check);
  const options = screen.getByRole("button", { name: /1 gew.hlt .* Auswahloptionen/ });
  expect(options).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(options);
  expect(options).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(check);
  expect(options).not.toBeInTheDocument();
  fireEvent.click(check);
  expect(screen.getByLabelText(/Auswahloptionen/)).toHaveAttribute("aria-expanded", "false");
});


it("uses binary switches with an explicit partial selection count and preserves Shift range selection",()=>{
  const request=vi.fn();vi.stubGlobal("fetch",request);
  render(<BacklogOrder rows={rows} onClose={vi.fn()} />);
  const all=screen.getByRole("switch",{name:"Alle auswählen"});
  const first=screen.getByRole("switch",{name:"Auswählen · Personal"});
  const last=screen.getByRole("switch",{name:"Auswählen · Jugend"});
  expect(screen.queryByRole("checkbox")).toBeNull();expect(all).not.toBeChecked();
  fireEvent.click(first);expect(first).toBeChecked();expect(all).not.toBeChecked();
  expect(screen.getByText("1 ausgewählt")).toBeInTheDocument();
  fireEvent.click(last,{shiftKey:true});expect(all).toBeChecked();
  fireEvent.click(all);expect(first).not.toBeChecked();expect(last).not.toBeChecked();
  expect(request).not.toHaveBeenCalled();
});
