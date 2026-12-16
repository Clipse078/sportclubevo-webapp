// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TaskCommentComposer } from "@/components/admin/aufgaben/TaskCommentComposer";
import { searchTaskMentionCandidatesAction } from "@/app/(admin)/dashboard/aufgaben/actions";
import { InternalCommentComposer } from "../InternalCommentComposer";
import { restoreMarks, updateMarks } from "../useCommentMentions";

vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => ({
  searchTaskMentionCandidatesAction: vi.fn(),
}));

const people = ["Ada", "Alva"].map((firstName, index) => ({
  displayName: firstName + " Test", id: "id" + index, userId: "id" + index, firstName, lastName: "Test", email: firstName + "@example.invalid",
}));
const choices = () => Response.json({ candidates: people });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each(["task", "registration"])("keeps arrow selection and omits erased mentions in a %s", async kind => {
  const submit = vi.fn().mockResolvedValue(undefined);
  const fetch = vi.fn().mockImplementation(async () => choices());
  vi.stubGlobal("fetch", fetch);
  vi.mocked(searchTaskMentionCandidatesAction).mockResolvedValue({ ok: true, options: people });
  render(kind === "task"
    ? <TaskCommentComposer taskId="qa" onSubmit={submit} />
    : <InternalCommentComposer tenantSlug="qa" onSubmit={submit} />);
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "@A" } });
  const options = await screen.findAllByRole("option");
  expect(options[0].closest("[data-floating-layer]")).toHaveAttribute("data-floating-layer", "composer");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyUp(input, { key: "ArrowDown" });
  expect(options[1]).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.keyUp(input, { key: "Enter" });
  expect(input).toHaveValue("@Alva Test ");
  fireEvent.change(input, { target: { value: "@Alva Test Text" } });
  await act(async () => { await new Promise(r => setTimeout(r, 250)); });
  expect(kind === "task" ? searchTaskMentionCandidatesAction : fetch).toHaveBeenCalledTimes(1);
  const send = screen.getByRole("button", { name: kind === "task" ? "Senden" : "Kommentieren" });
  fireEvent.click(send);
  await waitFor(() => expect(input).toHaveValue(""));
  expect(submit).toHaveBeenCalledWith({ body: "@Alva Test Text", mentionedUserIds: ["id1"] });

  fireEvent.change(input, { target: { value: "@A" } });
  fireEvent.click(await screen.findByText("Ada Test"));
  expect(input).toHaveValue("@Ada Test ");
  fireEvent.change(input, { target: { value: "No mention" } });
  fireEvent.click(send);
  await waitFor(() => expect(submit).toHaveBeenLastCalledWith({ body: "No mention", mentionedUserIds: [] }));
});

it("discards delayed candidates and respects Escape before lookup completes", async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>(done => { resolve = done; });
  const request = vi.fn<typeof fetch>().mockReturnValueOnce(pending);
  vi.stubGlobal("fetch", request);
  render(<InternalCommentComposer tenantSlug="qa" onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "@A" } });
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  fireEvent.change(input, { target: { value: "@B" } });
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  fireEvent.keyDown(input, { key: "Escape" });
  fireEvent.keyUp(input, { key: "Escape" });
  await act(async () => { resolve(choices()); await new Promise(r => setTimeout(r, 230)); });
  expect(screen.queryByRole("option")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("tracks exact occurrences across edits without assigning an ambiguous stored name", () => {
  const one = { userId: "1", displayName: "A Test" };
  const two = { ...one, userId: "2" };
  const body = "@A Test @A Test";
  expect(restoreMarks(body, [one, two])).toEqual([]);
  const marks = [{ ...one, start: 0 }, { ...two, start: 8 }];
  expect(updateMarks(body, "@A Test", 0, marks)).toEqual([{ ...two, start: 0 }]);
  expect(updateMarks(body, "@A Test", 7, marks)).toEqual([{ ...one, start: 0 }]);
  expect(restoreMarks("@A Tester", [one])).toEqual([]);
  expect(updateMarks("@A Test", "Hi @A Test!", 3, [marks[0]])).toEqual([]);
  expect(updateMarks("@A Test", "Hi @A Test", 3, [marks[0]])).toEqual([{ ...one, start: 3 }]);
});
