/** @vitest-environment jsdom */
import { render, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import CreateTargetWorkspaceCollapsibleCard, { warmGoalEditor } from "../../targets/CreateTargetWorkspaceCollapsibleCard";

const loaded = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../../targets/TargetNewPageClient", () => {
  loaded();
  return {
    default: ({strategyId, onCancel}: {strategyId: string; onCancel: () => void}) =>
      <button type="button" onClick={onCancel}>Cancel {strategyId}</button>,
  };
});

it("defers the editor until permitted opening and retains strategy context and cancellation", async () => {
  const close = vi.fn();
  const props = { hideToolbarTrigger:true, onExpandedChange:close, strategy:{id:"s1", title:"Test"} };
  const ui = render(<CreateTargetWorkspaceCollapsibleCard {...props} expanded canCreate={false} />);
  expect(loaded).not.toHaveBeenCalled();
  ui.rerender(<CreateTargetWorkspaceCollapsibleCard {...props} expanded={false} canCreate />);
  expect(loaded).not.toHaveBeenCalled();
  vi.stubGlobal("navigator", {connection:{saveData:true}});
  try {
    warmGoalEditor();
    await vi.dynamicImportSettled();
    expect(loaded).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
  ui.rerender(<CreateTargetWorkspaceCollapsibleCard {...props} expanded canCreate />);
  fireEvent.click(await ui.findByText("Cancel s1"));
  expect(loaded).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledWith(false);
});
