// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BacklogPanel, RowMenu } from "../DevelopmentBacklog";
const { request, refresh } = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); request.mockReset(); refresh.mockReset(); });
const row = { id: "synthetic-goal", kind: "Target" as const, title: "Synthetic goal", href: "/vereinsleitung/targets/synthetic-goal", edit: true };

it("discards the previous scope's open selection and does not refresh a new scope on late write completion", async () => {
  let finish!: (res: unknown) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", request);
  const view = (key: string) => <BacklogPanel storageKey={key} rows={[row]} counts={[0,1,0]} choices={[row]}>
    <RowMenu row={row} parked/>
  </BacklogPanel>;
  const rendered = render(view("tenant-a:user-a"));
  fireEvent.click(screen.getByRole("button", { name: /^Backlog/ }));
  fireEvent.click(screen.getByLabelText("Aktionen · Synthetic goal"));
  fireEvent.click(screen.getByRole("button", { name: "Reaktivieren · Synthetic goal" }));
  expect(request).toHaveBeenCalledOnce();
  rendered.rerender(view("tenant-b:user-b"));
  expect(screen.queryByRole("button", { name: "Reaktivieren · Synthetic goal" })).toBeNull();
  await act(async () => finish({ status: 204, redirected: false }));
  expect(refresh).not.toHaveBeenCalled();
});
