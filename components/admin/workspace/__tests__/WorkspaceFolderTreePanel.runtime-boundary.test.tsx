/**
 * @vitest-environment jsdom
 * W08-07A — render boundary: WorkspaceFolderTreePanel mounts without server function props.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WorkspaceFolderTreePanel } from "@/components/admin/workspace/WorkspaceFolderTreePanel";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "de-CH",
}));

vi.mock("@/app/(admin)/dashboard/workspace/actions", () => ({
  moveWorkspaceFolderAction: vi.fn(),
  createChildWorkspaceFolderAction: vi.fn(),
}));

const folders: WorkspaceFolderDto[] = [
  {
    id: "folder-a",
    name: "Alpha",
    parentId: null,
    description: null,
    displayOrder: 0,
    createdByUserId: null,
    updatedByUserId: null,
    children: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

describe("WorkspaceFolderTreePanel W08-07A runtime boundary", () => {
  it("renders selected-folder subfolder affordance without function-valued props", () => {
    render(
      <WorkspaceFolderTreePanel
        folders={folders}
        selectedFolderId="folder-a"
        canManage={true}
      />,
    );

    expect(screen.getByRole("link", { name: /Alpha/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "toggleButton" })).toBeInTheDocument();
  });

  it("does not show subfolder affordance when canManage is false", () => {
    render(
      <WorkspaceFolderTreePanel
        folders={folders}
        selectedFolderId="folder-a"
        canManage={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "toggleButton" })).not.toBeInTheDocument();
  });
});

it("finds authorized folders without losing their ancestor context and clears the query", () => {
  const nested = [{ ...folders[0]!, name: "Vorstand", children: [
    { ...folders[0]!, id: "child", name: "Übersicht", parentId: "folder-a" },
    { ...folders[0]!, id: "other", name: "Andere", parentId: "folder-a" },
  ] }, { ...folders[0]!, id: "second", name: "Zweit" }];
  render(<WorkspaceFolderTreePanel folders={nested} selectedFolderId="child" canManage={false} />);
  fireEvent.change(screen.getByRole("searchbox", { name: "searchFolders" }), { target: { value: "ubersicht" } });
  expect(screen.getByRole("link", { name: "Vorstand" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Übersicht" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: "Andere" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Zweit" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox", { name: "searchFolders" }), { target: { value: "unbekannt" } });
  expect(screen.getByText("noMatchingFolders")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "clearSearch" }));
  expect(screen.getByRole("link", { name: "Andere" })).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "sortFolders" }), { target: { value: "name" } });
  expect(screen.getAllByRole("link").map(link => link.textContent)).toEqual(["Vorstand", "Andere", "Übersicht", "Zweit"]);
});
