/** @vitest-environment jsdom */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { WorkspaceListViewOptions } from "../WorkspaceListViewOptions";
import { readStoredWorkspaceListColumns, readStoredWorkspaceListDensity } from "@/lib/workspace/ui/workspace-view-preferences";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
beforeEach(() => localStorage.clear());
it("uses an accessible preferences dialog with independent persistent switches and returns focus", async () => {
  const user = userEvent.setup(), changed = vi.fn();
  const { unmount } = render(<WorkspaceListViewOptions onColumnsChange={changed} />);
  const trigger = screen.getByRole("button", { name: "menuAriaLabel" });
  await user.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "menuAriaLabel" });
  expect(dialog).toBeVisible();
  expect(screen.queryByRole("checkbox")).toBeNull();
  const modified = screen.getByRole("switch", { name: "columnModified" });
  const uploader = screen.getByRole("switch", { name: "columnUploadedBy" });
  expect(modified).toHaveAttribute("aria-checked","true");
  expect(uploader).toHaveAttribute("aria-checked","false");
  modified.focus(); await user.keyboard(" ");
  await user.click(uploader);
  expect(changed).toHaveBeenLastCalledWith({modified:false,size:true,version:true,uploadedBy:true});
  expect(readStoredWorkspaceListColumns()).toEqual({modified:false,size:true,version:true,uploadedBy:true});
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(trigger).toHaveFocus());
  await user.click(trigger);
  await user.click(screen.getByRole("button",{name:"densityCompact"}));
  expect(readStoredWorkspaceListDensity()).toBe("compact");
  unmount();
  render(<WorkspaceListViewOptions />);
  await user.click(screen.getByRole("button",{name:"menuAriaLabel"}));
  expect(screen.getByRole("switch",{name:"columnModified"})).toHaveAttribute("aria-checked","false");
  expect(screen.getByRole("switch",{name:"columnUploadedBy"})).toHaveAttribute("aria-checked","true");
  expect(screen.getByRole("button",{name:"densityCompact"})).toHaveAttribute("aria-pressed","true");
});
