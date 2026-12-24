// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SceInlineMultiPersonPicker } from "../SceInlineMultiPersonPicker";
import { SceInlineTaskAssigneeMultiPicker } from "../SceInlineTaskAssigneeMultiPicker";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const button = (name: string) => screen.getByRole("button", { name });
const result = (data: unknown) => ({ ok: true, json: async () => data });
function search(value: string) {
  const input = screen.getByRole("combobox");
  act(() => { input.focus(); });
  fireEvent.change(input, { target: { value } });
}

it("filters a thousand selected assignees without changing submitted IDs or removing locks", async () => {
  const ids = Array.from({ length: 1000 }, (_, i) => "u" + i);
  const known = new Map(ids.map((userId, i) => [userId, {
    userId, personId: "p" + i, label: "Person " + i, description: i < 15 ? "West" : "Ost",
  }]));
  const change = vi.fn();
  const { container } = render(<form>
    <SceInlineTaskAssigneeMultiPicker selectedUserIds={ids} onSelectedUserIdsChange={change}
      knownByUserId={known} lockedUserIds={["u0", "u13", "u99"]} fieldName="assignees" />
  </form>);
  expect(await screen.findByText("1–12 von 1000 · 1000 ausgewählt")).toBeTruthy();
  expect(screen.queryByText("Person 12")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "west" } });
  fireEvent.click(button("Nächste"));
  expect(screen.getByText("13–15 von 15 · 1000 ausgewählt")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Person 13 entfernen" })).toBeNull();
  expect(new FormData(container.querySelector("form")!).get("assignees")).toBe(ids.join(","));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(button("Alle bearbeitbaren Treffer abwählen (13)"));
  expect(change).toHaveBeenCalledExactlyOnceWith(["u0", "u13", ...ids.slice(15)]);
});

it("keeps disabled and duplicate task accounts out of loaded additions", async () => {
  const item = (id: string, linkedUserId: string, disabled = false) => ({
    type: "PERSON", id, label: "Test " + id, disabled, metadata: { linkedUserId },
  });
  const request = vi.fn().mockResolvedValue(result({ groups: [{ type: "PERSON", items: [
    item("a", "u1"), item("b", "u1", true), item("c", "u2"), item("d", "u2"),
    item("e", ""), item("f", "u3"), item("g", "fixed"),
  ] }] }));
  vi.stubGlobal("fetch", request);
  const change = vi.fn();
  render(<SceInlineTaskAssigneeMultiPicker selectedUserIds={["fixed"]} lockedUserIds={["fixed"]}
    onSelectedUserIdsChange={change} />);
  search("Test");
  fireEvent.click(await screen.findByRole("button", { name: "Alle 2 geladenen Treffer auswählen" }));
  expect(change).toHaveBeenCalledExactlyOnceWith(["fixed", "u2", "u3"]);
  expect(request.mock.calls[0]![0]).toContain("authContext=TASK_ASSIGNMENT");
});

it("discards a meeting search when the field becomes read-only", async () => {
  let finish!: (value: unknown) => void;
  const pending = new Promise(done => { finish = done; });
  const request = vi.fn().mockReturnValue(pending);
  vi.stubGlobal("fetch", request);
  const change = vi.fn();
  const picker = (disabled: boolean) => <SceInlineMultiPersonPicker disabled={disabled}
    selectedIds={["kept"]} onSelectedIdsChange={change} />;
  const ui = render(picker(false));
  search("Test");
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  ui.rerender(picker(true));
  expect(request.mock.calls[0]![1].signal.aborted).toBe(true);
  await act(async () => { finish(result([{ id: "a", displayName: "Test" }])); await pending; });
  expect(screen.queryByRole("option")).toBeNull();
  expect(screen.getByRole("combobox")).toBeDisabled();
  expect(change).not.toHaveBeenCalled();
});

it("deduplicates reminder results, respects current choices and supports native click activation", async () => {
  const request = vi.fn().mockResolvedValue(result(["a","a","b","c"].map(id => ({ id, displayName: "Test " + id }))));
  vi.stubGlobal("fetch", request);
  const change = vi.fn();
  const field = (ids: string[]) => <SceInlineMultiPersonPicker selectedIds={ids} onSelectedIdsChange={change}
    searchEndpoint="/api/sponsoring/reminder-recipients" />;
  const ui = render(field(["b"]));
  search("Test");
  await screen.findByRole("button", { name: "Alle 2 geladenen Treffer auswählen" });
  ui.rerender(field(["a","b"]));
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.click(button("Test c"));
  expect(request.mock.calls[0]![0]).toContain("/api/sponsoring/reminder-recipients?");
  expect(change).toHaveBeenCalledExactlyOnceWith(["a","b","c"]);
});

it("continues past a fully selected page and keeps a thousand identifiers out of the URL", async () => {
  const people = (index: number) => ({
    type: "PERSON", id: "p" + index, label: "Test " + index, metadata: { linkedUserId: "u" + index },
  });
  const response = (items: ReturnType<typeof people>[], more: boolean) => result({ groups: [{
    type: "PERSON", heading: "Personen", items, hasMore: more, nextCursor: more ? "10" : null,
  }] });
  const request = vi.fn()
    .mockResolvedValueOnce(response(Array.from({ length: 10 }, (_, i) => people(i)), true))
    .mockResolvedValueOnce(response([people(9), people(1000)], false));
  vi.stubGlobal("fetch", request);
  const ids = Array.from({ length: 1000 }, (_, i) => "u" + i);
  const change = vi.fn();
  render(<SceInlineTaskAssigneeMultiPicker selectedUserIds={ids} onSelectedUserIdsChange={change} />);
  search("Test");
  fireEvent.click(await screen.findByRole("button", { name: "Weitere Treffer laden" }));
  expect(await screen.findByRole("option")).toHaveTextContent("Test 1000");
  expect(request).toHaveBeenCalledTimes(2);
  for (const [url] of request.mock.calls) {
    expect(url).not.toContain("excludeUserIds");
    expect(url.length).toBeLessThan(200);
  }
  expect(new URL(request.mock.calls[1]![0], "https://test.invalid").searchParams.get("cursors"))
    .toBe(JSON.stringify({ PERSON: "10" }));
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  expect(change).toHaveBeenCalledExactlyOnceWith([...ids, "u1000"]);
});
