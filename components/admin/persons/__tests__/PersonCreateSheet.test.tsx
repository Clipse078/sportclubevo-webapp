// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import PersonCreateSheet from "../PersonCreateSheet";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("uses a keyboard-accessible switch to reveal and hide optional team assignment",async()=>{
 const user=userEvent.setup();
 render(<PersonCreateSheet open onClose={vi.fn()} orgUnits={[{id:"synthetic",name:"Testgruppe"}]}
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
