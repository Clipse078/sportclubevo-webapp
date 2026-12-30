// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";
import { WorkspaceDocumentTable } from "../WorkspaceDocumentTable";
import { discoverWorkspaceFiles } from "@/lib/workspace/ui/workspace-list-discovery";

vi.mock("next-intl", () => ({ useLocale: () => "de-CH", useTranslations: () => (key: string, values?: Record<string, unknown>) => key + (values ? " " + JSON.stringify(values) : "") }));
vi.mock("../WorkspaceDocumentRow", () => ({ WorkspaceDocumentRow: ({ document }: { document: WorkspaceDocumentListItemDto }) => <tr><td>{document.name}</td></tr> }));
vi.mock("../WorkspaceListViewOptions", () => ({ WorkspaceListViewOptions: () => null }));

function document(id: string, name: string, version: { filename: string; mimeType: string } | null, updatedAt: string): WorkspaceDocumentListItemDto {
  return { id, folderId: "folder", name, status: "ACTIVE", currentVersionId: version ? "v-" + id : null, createdByUserId: null, updatedByUserId: null, createdAt: new Date("2026-12-01"), updatedAt: new Date(updatedAt),
    currentVersion: version ? { ...version, id: "v-" + id, versionNumber: 1, sizeBytes: 100, createdAt: new Date("2026-12-01") } : null };
}
const documents = [
  document("a", "Protokoll 10", { filename: "Übersicht.pdf", mimeType: "application/pdf" }, "2026-12-20"),
  document("b", "Protokoll 2", { filename: "bild.png", mimeType: "image/png" }, "2026-12-29"),
  document("c", "Entwurf", null, "2026-12-24"),
];
it("searches only authorized DTOs with accent-insensitive matching and stable natural sort without mutating input", () => {
  expect(discoverWorkspaceFiles(documents, { query: "ubersicht protokoll", sort: "name", filter: "pdf", locale: "de-CH" }).map(item => item.id)).toEqual(["a"]);
  expect(discoverWorkspaceFiles(documents, { query: "protokoll", sort: "name", filter: "all", locale: "de-CH" }).map(item => item.id)).toEqual(["b", "a"]);
  expect(discoverWorkspaceFiles(documents, { query: "", sort: "modified", filter: "all", locale: "de-CH" }).map(item => item.id)).toEqual(["b", "c", "a"]);
  expect(documents.map(item => item.id)).toEqual(["a", "b", "c"]);
});
it("filters and sorts mounted rows, distinguishes no matches from an empty folder, and resets the filters", () => {
  render(<WorkspaceDocumentTable documents={documents} />);
  fireEvent.change(screen.getByRole("searchbox", { name: "searchInFolder" }), { target: { value: "übersicht" } });
  expect(screen.getByText("Protokoll 10")).toBeInTheDocument();
  expect(screen.queryByText("Protokoll 2")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "fileTypeLabel" }), { target: { value: "image" } });
  expect(screen.getByText("noMatchingFiles")).toBeInTheDocument();
  expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "clearFilters" }));
  fireEvent.change(screen.getByRole("combobox", { name: "sortLabel" }), { target: { value: "modified" } });
  expect(within(screen.getByRole("grid")).getAllByRole("row").slice(1).map(row => row.textContent)).toEqual(["Protokoll 2", "Entwurf", "Protokoll 10"]);
});
