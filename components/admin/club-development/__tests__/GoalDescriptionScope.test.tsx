// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GoalStatus, GoalTextField } from "../DevelopmentGoalFields";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/admin/aufgaben/TaskDescriptionMentionSuggest", () => ({ default: () => null }));

// jsdom has no layout. ProseMirror reads these two Range methods to
// scroll a newly selected list into view after the toolbar transaction.
const missingGeometry = typeof Range.prototype.getClientRects !== "function";
beforeAll(() => {
  if (!missingGeometry) return;
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => [] },
    getBoundingClientRect: { configurable: true, value: () => new DOMRect() },
  });
});
afterAll(() => {
  if (!missingGeometry) return;
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function field(id: string, value: string, editable = true) {
  return <GoalTextField id={id} field="description" value={value} editable={editable} />;
}

async function open() {
  fireEvent.click(screen.getByRole("button", { name: "Beschreibung bearbeiten" }));
  return screen.findByTitle("Checkliste", {}, { timeout: 5000 });
}

it("discards draft and baseline instead of posting a prior goal's text to its successor", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const view = render(field("one", "Erster Entwurf"));
  const button = await open();
  fireEvent.mouseDown(button);
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("button", { name: "Speichern" })).toBeEnabled());
  view.rerender(field("two", "Zweites Ziel"));
  expect(screen.queryByTitle("Checkliste")).toBeNull();
  expect(screen.queryByText("Erster Entwurf")).toBeNull();
  expect(screen.getByText("Zweites Ziel")).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it("does not resurrect a draft after loss and restoration of editing rights", async () => {
  const view = render(field("one", "Ausgangslage"));
  const button = await open();
  fireEvent.mouseDown(button);
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("button", { name: "Speichern" })).toBeEnabled());
  view.rerender(field("one", "Ausgangslage", false));
  expect(screen.queryByTitle("Checkliste")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  view.rerender(field("one", "Aktualisiert"));
  expect(screen.queryByTitle("Checkliste")).toBeNull();
  expect(screen.getByText("Aktualisiert")).toBeVisible();
});

it.each([
  ["Aufzählung", "bulletList"],
  ["Nummerierte Liste", "orderedList"],
  ["Checkliste", "taskList"],
])("saves %s with the exact goal and original value", async (title, type) => {
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const { value } = JSON.parse(String(init.body));
    return Response.json({ target: { description: value } });
  });
  vi.stubGlobal("fetch", fetch);
  render(field("one", "Planung"));
  await open();
  fireEvent.mouseDown(screen.getByTitle(title));
  fireEvent.click(screen.getByTitle(title));
  const save = screen.getByRole("button", { name: "Speichern" });
  await waitFor(() => expect(save).toBeEnabled());
  await waitFor(() => expect(screen.getByTitle(title)).toHaveAttribute("aria-pressed", "true"));
  fireEvent.click(save);
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledOnce();
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("/api/targets/one");
  expect(init.method).toBe("PATCH");
  const body = JSON.parse(String(init.body));
  expect(body).toMatchObject({ field: "description", before: "Planung" });
  expect(JSON.parse(body.value).content[0].type).toBe(type);
  expect(screen.getByTestId("task-description-content")).toHaveTextContent("Planung");
});

it.each(["Aufzählung", "Nummerierte Liste", "Checkliste"])(
  "accepts native keyboard activation of %s with no pointer event", async title => {
    render(field("one", "Planung"));
    await open();
    const button = screen.getByTitle(title);
    button.focus();
    fireEvent.click(button, { detail: 0 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Speichern" })).toBeEnabled());
  },
);

it("preserves the original edit baseline when the same goal changes on the server", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ error: "Konflikt" }, { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  const view = render(field("one", "Original"));
  const button = await open();
  fireEvent.mouseDown(button);
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("button", { name: "Speichern" })).toBeEnabled());
  view.rerender(field("one", "Andere Änderung"));
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Konflikt");
  expect(JSON.parse(fetch.mock.calls[0][1].body).before).toBe("Original");
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
  expect(screen.getByText("Andere Änderung")).toBeVisible();
});

it("ignores a late save confirmation after navigating to a different goal", async () => {
  const response = Promise.withResolvers<Response>();
  const fetch = vi.fn(() => response.promise);
  vi.stubGlobal("fetch", fetch);
  const view = render(field("one", "Vorher"));
  fireEvent.click(await open());
  const save = screen.getByRole("button", { name: "Speichern" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  expect(fetch).toHaveBeenCalledOnce();
  view.rerender(field("two", "Nächstes Ziel"));
  await act(async () => {
    response.resolve(Response.json({ target: { description: "Alte Bestätigung" } }));
  });
  expect(screen.getByText("Nächstes Ziel")).toBeVisible();
  expect(screen.queryByText("Alte Bestätigung")).toBeNull();
  expect(refresh).not.toHaveBeenCalled();
});

it("keeps a pending status change scoped to the original goal", async () => {
  const response = Promise.withResolvers<Response>();
  const fetch = vi.fn(() => response.promise);
  vi.stubGlobal("fetch", fetch);
  const status = (id: string) => <GoalStatus id={id} title={id} status="ACTIVE" editable />;
  const view = render(status("one"));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "PAUSED" } });
  expect(screen.getByRole("combobox")).toBeDisabled();
  view.rerender(status("two"));
  expect(screen.getByRole("combobox")).toBeEnabled();
  await act(async () => {
    response.resolve(Response.json({ target: { status: "PAUSED" } }));
  });
  expect(screen.getByRole("combobox")).toHaveValue("ACTIVE");
  expect(refresh).not.toHaveBeenCalled();
});
