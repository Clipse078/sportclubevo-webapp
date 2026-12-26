// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { editableKeys, type Review } from "@/lib/permissions/access-matrix";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import TemporaryReadEditor from "../TemporaryReadEditor";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/permissions/temporary-read-action", () => ({ temporaryReadAction: send }));
const review: Review = {
  tenantId: "club", userId: "member", role: "USER", temporaryReads: true, revision: "r",
  current: [P.TEAMS_VIEW], individual: [P.TRAININGS_VIEW], editable: editableKeys,
  installed: editableKeys, history: [], separate: [], scopedAssignments: [],
};
afterEach(() => { cleanup(); vi.resetAllMocks(); });
test("preview filters existing and denied reads and confirms the exact reviewed deadline", async () => {
  const user = userEvent.setup();
  const saved = vi.fn();
  send.mockImplementationOnce(async (_club, _user, key, expiresAt) =>
    ({ status: "preview", key, expiresAt, revision: "reviewed" })).mockResolvedValueOnce({ status: "issued" });
  render(<TemporaryReadEditor review={review} name="Ada" onClose={vi.fn()} onSaved={saved} />);
  expect(screen.queryByText("Teams")).toBeNull();
  expect(screen.queryByText("Trainings")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Lesebereich"), P.EVENTS_VIEW);
  await user.selectOptions(screen.getByLabelText("Dauer"), "24");
  await user.click(screen.getByText("Leserecht prüfen"));
  expect(await screen.findByText(/Gültig bis/)).toBeTruthy();
  expect(saved).not.toHaveBeenCalled();
  await user.click(screen.getByText("Leserecht bestätigen"));
  expect(send).toHaveBeenLastCalledWith("club", "member", P.EVENTS_VIEW, send.mock.calls[0][3], "reviewed");
  expect(saved).toHaveBeenCalledOnce();
});
test("no controls outside the rehearsal", () => {
  render(<TemporaryReadEditor review={{ ...review, temporaryReads: false }} name="Ada" onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.queryByRole("button")).toBeNull();
});
