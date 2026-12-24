// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SceChipMultiSelectorField } from "../SceChipMultiSelectorField";
import ClubEventOrganisationalAudienceEditor from "@/components/admin/veranstaltungen/ClubEventOrganisationalAudienceEditor";
import type { SceSelectorPick } from "@/lib/sce/list-selector/types";

vi.mock("@/lib/sce/list-selector/sce-generic-discover-client", () => ({
  sceGenericDiscoverFetch: () => vi.fn(),
}));
vi.mock("@/components/sce/list-selector/SceListSelectorPanel", () => ({
  SceListSelectorPanel: ({ open, onConfirm }: { open: boolean; onConfirm: (items: SceSelectorPick[]) => void }) =>
    open ? (
      <button type="button" onClick={() => onConfirm([
        { type: "TEAM", id: "a", label: "West" },
        { type: "ORG_UNIT", id: "a", label: "West" },
        { type: "TEAM", id: "a", label: "West" },
        { type: "PERSON", id: "other", label: "Other" },
      ])}>Übernehmen</button>
    ) : null,
}));
afterEach(cleanup);
const button = (name: string) => screen.getByRole("button", { name });
const chips = Array.from({ length: 1000 }, (_, i) => ({
  id: String(i), label: (i < 16 ? "West " : "Ost ") + i,
}));
const props = {
  label: "Teams", fieldName: "teams", selected: chips, selectedIds: chips.map(c => c.id),
  lockedIds: ["0", "15", "16"], authContext: "CLUB_EVENT_ORGANISATIONAL_AUDIENCE",
  sourceTypes: ["TEAM"], mapPickToId: (pick: SceSelectorPick) => pick.id,
  mapPickToChip: (pick: SceSelectorPick) => ({ id: pick.id, label: pick.label }),
} as const;

it("bounds the display while keeping locked and non-matching IDs across pages", () => {
  const change = vi.fn();
  const { container } = render(<form>
    <SceChipMultiSelectorField {...props} onSelectedIdsChange={change} />
  </form>);
  const search = screen.getByLabelText("Teams durchsuchen");
  expect(fireEvent.keyDown(search, { key: "Enter" })).toBe(false);
  expect(screen.getByText("1–12 von 1000 · 1000 ausgewählt")).toBeTruthy();
  expect(screen.queryByText("West 12")).toBeNull();
  expect(screen.queryByRole("button", { name: "West 0 entfernen" })).toBeNull();
  fireEvent.change(search, { target: { value: "WEST " } });
  fireEvent.click(button("Nächste"));
  expect(screen.getByText("13–16 von 16 · 1000 ausgewählt")).toBeTruthy();
  expect(change).not.toHaveBeenCalled();
  expect(new FormData(container.querySelector("form")!).get("teams")).toBe(props.selectedIds.join(","));
  fireEvent.click(button("Alle bearbeitbaren Treffer abwählen (14)"));
  expect(change).toHaveBeenCalledExactlyOnceWith(["0", ...props.selectedIds.slice(15)]);
});

it("hides old entries and respects read-only and individual-only controls", () => {
  const change = vi.fn();
  const field = (disabled: boolean) => <SceChipMultiSelectorField {...props}
    selectedIds={["1", "2"]} allowBulkRemove={false} disabled={disabled} onSelectedIdsChange={change} />;
  const ui = render(field(true));
  expect(screen.queryByText("West 3")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  ui.rerender(field(false));
  expect(screen.queryByText(/Alle bearbeitbaren/)).toBeNull();
  fireEvent.click(button("West 1 entfernen"));
  expect(change).toHaveBeenCalledExactlyOnceWith(["2"]);
});

it("commits mixed event targets once and preserves names and distinct kinds for the same ID", () => {
  const onChange = vi.fn();
  render(<ClubEventOrganisationalAudienceEditor
    initial={{ scope: "SELECTED_ORG_UNITS", targets: [], teamIds: [], orgUnitIds: [] }}
    onChange={onChange} />);
  fireEvent.click(button("Organisationseinheit hinzufügen"));
  fireEvent.click(button("Übernehmen"));
  const team = { kind: "TEAM", id: "a", label: "West" };
  const unit = { kind: "ORG_UNIT", id: "a", label: "West" };
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ scope: "SELECTED_ORG_UNITS", targets: [team, unit] });
  expect(button("West · Organisationseinheit entfernen")).toBeTruthy();
  fireEvent.click(button("West · Team entfernen"));
  expect(onChange).toHaveBeenLastCalledWith({ scope: "SELECTED_ORG_UNITS", targets: [unit] });
  fireEvent.click(button("West · Organisationseinheit entfernen"));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(onChange).toHaveBeenLastCalledWith({ scope: "SELECTED_ORG_UNITS", targets: [] });
});
