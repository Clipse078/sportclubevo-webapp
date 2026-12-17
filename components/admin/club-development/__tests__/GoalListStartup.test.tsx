// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import type { ComponentProps } from "react";
import ZieleWorkspacePanel from "../ZieleWorkspacePanel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean | null }) =>
    <a {...props} data-auto={String(prefetch !== false)} />,
}));

it("keeps 1,000 goals navigable without scheduling every visible destination at startup", () => {
  const targets = Array.from({ length: 1000 }, (_, i) => ({
    id: "g" + i, title: "Test goal " + i, status: "ACTIVE",
    deliveryProgressCaption: "Noch keine Aufgaben",
  })) as unknown as ComponentProps<typeof ZieleWorkspacePanel>["targets"];
  const view = render(<ZieleWorkspacePanel targets={targets} strategies={[]}
    focusTargetIds={new Set()} canManageTargets={false} />);
  const eligible = () => view.container.querySelectorAll('a[data-auto="true"]');
  const titles = view.getAllByTestId("vereinsentwicklung-backlog-title-link");
  expect(titles).toHaveLength(20);
  expect(view.container.querySelectorAll("a[href]")).toHaveLength(40);
  expect(eligible()).toHaveLength(0);
  fireEvent.focus(titles[2]);
  expect(eligible()).toHaveLength(1);
  expect(eligible()[0]).toBe(titles[2]);
  expect(titles[2].getAttribute("href")).toContain("g2");
});
