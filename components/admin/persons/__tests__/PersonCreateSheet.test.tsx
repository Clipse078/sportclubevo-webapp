// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import PersonCreateSheet from "../PersonCreateSheet";
const {push, refresh} = vi.hoisted(() => ({push:vi.fn(), refresh:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh,push})}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("uses a keyboard-accessible switch to reveal and hide optional team assignment",async()=>{
 const user=userEvent.setup();
 render(<PersonCreateSheet open canAssign onClose={vi.fn()} orgUnits={[{id:"synthetic",name:"Testgruppe"}]}
  teams={[]} activeSeason={{id:"test-season",name:"Testsaison"}}/>);
 const control=screen.getByRole("switch",{name:/Zuordnung hinzufügen/});
 expect(control).not.toBeChecked();
 expect(screen.queryByText("Organisationseinheit *")).toBeNull();
 control.focus();
 await user.keyboard(" ");
 expect(control).toBeChecked();
 expect(screen.getByText("Organisationseinheit *")).toBeTruthy();
 await user.keyboard(" ");
 expect(control).not.toBeChecked();
 expect(screen.queryByText("Organisationseinheit *")).toBeNull();
});

it("discards delayed or denied duplicate results after identity changes", async () => {
  let resolveOld!: (value: Response) => void;
  const fetchMock = vi.fn()
    .mockImplementationOnce(() => new Promise<Response>(resolve => { resolveOld = resolve; }))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ duplicates: [{ id: "fictional-current", name: "Current Test", email: null }] }) })
    .mockResolvedValueOnce({ ok: false, json: async () => ({ duplicates: [{ id: "fictional-denied", name: "Denied Test", email: null }] }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<PersonCreateSheet open onClose={vi.fn()} orgUnits={[]} teams={[]} activeSeason={null}/>);
  const first = screen.getByPlaceholderText("Vorname");
  const last = screen.getByPlaceholderText("Nachname");
  fireEvent.change(first, { target: { value: "First" } });
  fireEvent.change(last, { target: { value: "Test" } });
  fireEvent.blur(last);
  expect(screen.getByRole("status")).toHaveTextContent("Ähnliche Personen");
  fireEvent.change(first, { target: { value: "Current" } });
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  fireEvent.blur(first);
  expect(await screen.findByRole("link", { name: /Current Test/ })).toBeTruthy();
  await act(async () => resolveOld({ ok: true, json: async () => ({ duplicates: [{ id: "fictional-old", name: "Old Test", email: null }] }) } as Response));
  expect(screen.queryByRole("link", { name: /Old Test/ })).toBeNull();
  expect(screen.getByRole("link", { name: /Current Test/ })).toBeTruthy();
  await act(async () => { fireEvent.blur(last); });
  expect(screen.queryByRole("link", { name: /Current Test/ })).toBeNull();
  expect(screen.queryByRole("link", { name: /Denied Test/ })).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("aborts an outstanding lookup when the person sheet closes", async () => {
  let resolve!: (value: Response) => void;
  const fetchMock = vi.fn(() => new Promise<Response>(r => { resolve = r; }));
  vi.stubGlobal("fetch", fetchMock);
  const props = { onClose: vi.fn(), orgUnits: [], teams: [], activeSeason: null };
  const { rerender } = render(<PersonCreateSheet {...props} open/>);
  fireEvent.change(screen.getByPlaceholderText("Vorname"), { target: { value: "Fictional" } });
  const last = screen.getByPlaceholderText("Nachname");
  fireEvent.change(last, { target: { value: "Test" } });
  fireEvent.blur(last);
  const request = fetchMock.mock.calls as unknown as [string, RequestInit][];
  rerender(<PersonCreateSheet {...props} open={false}/>);
  expect(request[0][1].signal?.aborted).toBe(true);
  rerender(<PersonCreateSheet {...props} open/>);
  await act(async () => resolve({ ok: true, json: async () => ({ duplicates: [{ id: "fictional-closed", name: "Closed Test", email: null }] }) } as Response));
  expect(screen.queryByRole("link", { name: /Closed Test/ })).toBeNull();
});

const syntheticProps = { orgUnits: [{id:"fictional-unit", name:"Testgruppe"}], teams: [], activeSeason: null };
function fillIdentity() {
  fireEvent.change(screen.getByLabelText("Vorname *"), { target: { value: "Fiktiv" } });
  fireEvent.change(screen.getByLabelText("Nachname *"), { target: { value: "Testperson" } });
}
function fillAssignment() {
  fireEvent.click(screen.getByRole("switch", {name:/Zuordnung hinzufügen/}));
  fireEvent.change(screen.getByLabelText("Organisationseinheit *"), { target: { value: "fictional-unit" } });
  fireEvent.change(screen.getByLabelText("Funktion *"), { target: { value: "ANDERE" } });
  fireEvent.change(screen.getByLabelText("Funktionsbezeichnung *"), {target: {value:"Testbetreuung"}});
}
function submit() {
  const form = screen.getByLabelText("Vorname *").closest("form")!;
  fireEvent.submit(form);
}

it("shows assignment only with the independently authorized right", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ok:true,json:async()=>({person:{id:"fictional-person"}})});
  vi.stubGlobal("fetch", fetchMock);
  render(<PersonCreateSheet {...syntheticProps} open onClose={vi.fn()} />);
  expect(screen.queryByRole("switch", {name:/Zuordnung hinzufügen/})).toBeNull();
  fillIdentity();
  await act(async () => submit());
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledWith("/dashboard/persons/fictional-person");
});

it.each(["denial","network"] as const)("does not retry creation after an uncertain assignment (%s)", async kind => {
  const fetchMock = vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({person:{id:"fictional-person"}})});
  if (kind === "denial") fetchMock.mockResolvedValueOnce({ok:false,status:403});
  else fetchMock.mockRejectedValueOnce(new Error("simulated offline"));
  vi.stubGlobal("fetch", fetchMock);
  const close = vi.fn();
  render(<PersonCreateSheet {...syntheticProps} open canAssign onClose={close} />);
  fillIdentity(); fillAssignment();
  await act(async () => submit());
  expect(screen.getByRole("alert")).toHaveTextContent("Person erstellt – Zuordnung prüfen");
  expect(screen.queryByRole("button", {name:"Person erstellen"})).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({functionKey:"ANDERE",customFunction:"Testbetreuung"});
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Person öffnen"}));
  expect(push).toHaveBeenCalledWith("/dashboard/persons/fictional-person");
  expect(close).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("blocks duplicate submit and dismiss during create, then requires list check after a lost response", async () => {
  let reject!: (error: Error) => void;
  const fetchMock = vi.fn(() => new Promise((_resolve, r) => { reject = r; }));
  vi.stubGlobal("fetch",fetchMock);
  const close = vi.fn();
  render(<PersonCreateSheet {...syntheticProps} open onClose={close} />);
  fillIdentity(); submit(); submit();
  fireEvent.click(screen.getByRole("button",{name:"Schließen"}));
  expect(close).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await act(async()=>reject(new Error("lost response")));
  expect(screen.getByRole("alert")).toHaveTextContent("Speicherstatus unklar");
  expect(screen.queryByRole("button",{name:"Person erstellen"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Personenliste prüfen"}));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
});

it("allows corrected submission after explicit validation failure", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ok:false,status:400,json:async()=>({error:"Ungültige Eingabe."})})
    .mockResolvedValueOnce({ok:true,json:async()=>({person:{id:"fictional-person"}})});
  vi.stubGlobal("fetch", fetchMock);
  render(<PersonCreateSheet {...syntheticProps} open onClose={vi.fn()} />);
  fillIdentity(); await act(async()=>submit());
  expect(screen.getByRole("alert")).toHaveTextContent("Ungültige Eingabe.");
  fireEvent.change(screen.getByLabelText("Nachname *"),{target:{value:"Korrigiert"}});
  await act(async()=>submit());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(push).toHaveBeenCalledWith("/dashboard/persons/fictional-person");
});
