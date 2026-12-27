/**
 * @vitest-environment jsdom
 * SCE-SELECTOR-01 — generic list selector engine
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SceListSelectorPanel } from "@/components/sce/list-selector/SceListSelectorPanel";
import type { SceListSelectorFetchParams } from "@/lib/sce/list-selector/use-sce-list-selector-query";

const browseGroups = [
  {
    type: "ORG_UNIT" as const,
    heading: "Organisation",
    items: [{ id: "ou1", type: "ORG_UNIT" as const, label: "Vereinsleitung" }],
  },
  {
    type: "TEAM" as const,
    heading: "Teams",
    items: [{ id: "t1", type: "TEAM" as const, label: "F2 Junioren", description: "Junioren F" }],
  },
];

function mockFetch(
  impl?: (params: SceListSelectorFetchParams) => Promise<{
    groups: typeof browseGroups;
    noAccess?: boolean;
    error?: string;
  }>,
) {
  return vi.fn(
    impl ??
      (async () => ({
        groups: browseGroups,
        noAccess: false,
      })),
  );
}

describe("SceListSelectorPanel", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("min-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("discards pending recipients and ignores returned rows after access is lost", async () => {
    const user = userEvent.setup();
    const fetchResults = mockFetch(async ({ query }) => ({ groups: browseGroups, noAccess: !!query }));
    render(<SceListSelectorPanel open onOpenChange={() => {}} title="Auswahl" mode="multiple"
      enabledTypes={["ORG_UNIT", "TEAM"]} fetchResults={fetchResults} />);
    await user.click(await screen.findByTestId("sce-list-selector-option-TEAM-t1"));
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeEnabled();
    await user.type(screen.getByTestId("sce-list-selector-search"), "test");
    await screen.findByTestId("sce-list-selector-no-access");
    expect(screen.queryByTestId("sce-list-selector-option-TEAM-t1")).toBeNull();
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeDisabled();
    await user.clear(screen.getByTestId("sce-list-selector-search"));
    await screen.findByTestId("sce-list-selector-option-TEAM-t1");
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeDisabled();
  });

  it("OPEN + empty query renders browse results (release-blocking contract)", async () => {
    const fetchResults = mockFetch();
    render(
      <SceListSelectorPanel
        open
        onOpenChange={() => {}}
        title="Auswahl"
        enabledTypes={["ORG_UNIT", "TEAM", "ROLE"]}
        fetchResults={fetchResults}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("sce-list-selector-option-ORG_UNIT-ou1")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("sce-list-selector-option-TEAM-t1")).toBeInTheDocument();
    expect(screen.getByTestId("sce-list-selector-option-ORG_UNIT-ou1")
      .querySelector('[data-sce-product-domain-icon="org-unit"]')).not.toBeNull();
    expect(screen.getByTestId("sce-list-selector-option-TEAM-t1")
      .querySelector('[data-sce-product-domain-icon="team"]')).not.toBeNull();
    expect(screen.queryByTestId("sce-list-selector-loading")).not.toBeInTheDocument();
    expect(fetchResults).toHaveBeenCalledWith(
      expect.objectContaining({ query: "", category: "all" }),
    );
  });

  it("clears skeleton after success", async () => {
    const resolvers: Array<
      (value: { groups: typeof browseGroups; noAccess: boolean }) => void
    > = [];
    const fetchResults = vi.fn(
      () =>
        new Promise<{ groups: typeof browseGroups; noAccess: boolean }>((res) => {
          resolvers.push(res);
        }),
    );

    render(
      <SceListSelectorPanel
        open
        onOpenChange={() => {}}
        title="Auswahl"
        enabledTypes={["TEAM"]}
        fetchResults={fetchResults}
      />,
    );

    await waitFor(() => expect(screen.getByTestId("sce-list-selector-loading")).toBeInTheDocument());
    await waitFor(() => expect(resolvers.length).toBeGreaterThan(0));
    for (const resolve of resolvers) {
      resolve({ groups: browseGroups, noAccess: false });
    }
    await waitFor(() =>
      expect(screen.queryByTestId("sce-list-selector-loading")).not.toBeInTheDocument(),
    );
  });

  it("uses fca-search-input padding for leading search icon", async () => {
    render(
      <SceListSelectorPanel
        open
        onOpenChange={() => {}}
        title="Auswahl"
        enabledTypes={["TEAM"]}
        fetchResults={mockFetch(async () => ({ groups: [], noAccess: false }))}
        searchPlaceholder="Personen, Teams, Organisation oder Rollen suchen …"
      />,
    );

    const input = screen.getByTestId("sce-list-selector-search");
    expect(input.className).toContain("fca-input");
    expect(input.className).toContain("fca-search-input");
    expect(input.className).not.toMatch(/\bpl-10\b/);
  });

  it("shows Mehr anzeigen and loads additional rows", async () => {
    const user = userEvent.setup();
    const fetchResults = vi.fn(async (params: SceListSelectorFetchParams) => {
      if (params.cursors?.TEAM) {
        return {
          groups: [
            {
              type: "TEAM" as const,
              heading: "Teams",
              items: [{ id: "t2", type: "TEAM" as const, label: "F3 Junioren" }],
              hasMore: false,
              nextCursor: null,
            },
          ],
        };
      }
      return {
        groups: [
          {
            type: "TEAM" as const,
            heading: "Teams",
            items: [{ id: "t1", type: "TEAM" as const, label: "F2 Junioren" }],
            hasMore: true,
            nextCursor: "1",
          },
        ],
      };
    });

    render(
      <SceListSelectorPanel
        open
        onOpenChange={() => {}}
        title="Auswahl"
        enabledTypes={["TEAM"]}
        fetchResults={fetchResults}
      />,
    );

    await screen.findByTestId("sce-list-selector-option-TEAM-t1");
    screen.getByTestId("sce-list-selector-load-more-TEAM").focus();
    await user.keyboard("{Enter}");
    await screen.findByTestId("sce-list-selector-option-TEAM-t2");
    expect(fetchResults).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursors: { TEAM: "1" } }),
    );
  });

  it("supports keyboard navigation and multi-select without closing", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <SceListSelectorPanel
        open
        onOpenChange={onOpenChange}
        title="Auswahl"
        enabledTypes={["ORG_UNIT", "TEAM"]}
        mode="multiple"
        fetchResults={mockFetch()}
      />,
    );

    await screen.findByTestId("sce-list-selector-option-ORG_UNIT-ou1");
    const listArea = document.querySelector('[data-testid="sce-list-selector-panel"] [tabindex="0"]');
    expect(listArea).toBeTruthy();
    await user.click(listArea as Element);
    await user.keyboard("{End}");
    await waitFor(() => {
      const lastOption = document.querySelector('[data-sce-selector-option-index="1"]');
      expect(lastOption?.className).toMatch(/surface-2/);
    });
    await user.keyboard(" ");
    await waitFor(() =>
      expect(screen.getByTestId("sce-list-selector-pending-count")).toHaveTextContent(
        "1 ausgewählt",
      ),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("keeps a person's photo and identity when selected by pointer", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const person = {
      id: "p1", type: "PERSON" as const, label: "Lisa Keller",
      metadata: { imageUrl: "/portrait.png", linkedUserId: "u1" },
    };
    render(
      <SceListSelectorPanel open onOpenChange={() => {}} title="Person" enabledTypes={["PERSON"]}
        mode="single" onPick={onPick}
        fetchResults={async () => ({ groups: [{ type: "PERSON", heading: "Personen", items: [person] }] })}
      />,
    );
    const row = await screen.findByTestId("sce-list-selector-option-PERSON-p1");
    expect(row.querySelector("img")?.src).toBe(new URL("/portrait.png", document.baseURI).href);
    await user.click(row);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ metadata: person.metadata }));
  });

  it("multi-select confirm emits picks", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <SceListSelectorPanel
        open
        onOpenChange={() => {}}
        title="Auswahl"
        enabledTypes={["ORG_UNIT", "TEAM"]}
        mode="multiple"
        fetchResults={mockFetch()}
        onConfirm={onConfirm}
      />,
    );

    await user.click(await screen.findByTestId("sce-list-selector-option-ORG_UNIT-ou1"));
    await user.click(screen.getByTestId("sce-list-selector-option-TEAM-t1"));
    await user.click(screen.getByTestId("sce-list-selector-confirm"));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ type: "ORG_UNIT", id: "ou1" }),
        expect.objectContaining({ type: "TEAM", id: "t1" }),
      ]),
    );
  });
  it("excludes disabled, already committed and out-of-scope rows from all selection paths", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const team = (id: string) => ({ type: "TEAM" as const, id, label: id });
    render(<SceListSelectorPanel open host="embedded" mode="multiple" title="Teams"
      enabledTypes={["TEAM"]} onOpenChange={vi.fn()} onConfirm={onConfirm}
      committedKeys={new Set(["TEAM:fixed"])}
      fetchResults={async () => ({ groups: [
        browseGroups[0]!,
        { type: "TEAM", heading: "Teams", items: [
          { ...team("locked"), disabled: true, disabledReason: "Gesperrt" },
          team("fixed"), team("free"), team("other"),
        ] },
      ] })} />);
    const locked = await screen.findByTestId("sce-list-selector-option-TEAM-locked");
    expect(locked).toBeDisabled();
    expect(locked).toHaveTextContent("Gesperrt");
    expect(screen.queryByText("Vereinsleitung")).toBeNull();
    expect(screen.getByTestId("sce-list-selector-option-TEAM-fixed")).toBeDisabled();
    const area = screen.getByRole("region", { name: "Suchergebnisse" });
    area.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeDisabled();
    await user.keyboard("{Home}");
    expect(screen.getByTestId("sce-list-selector-option-TEAM-free")).toHaveFocus();
    act(() => { screen.getByTestId("sce-list-selector-option-TEAM-other").focus(); });
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("sce-list-selector-option-TEAM-other")).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Alle 2 auswählen" }));
    await user.click(screen.getByTestId("sce-list-selector-confirm"));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: "other" }), expect.objectContaining({ id: "free" }),
    ]);
  });

  it("revokes stale bulk actions during search and removes just the hidden choices", async () => {
    const onConfirm = vi.fn();
    const fetchResults = mockFetch(async ({ query }) => ({ groups: query ? [browseGroups[1]!] : browseGroups }));
    render(<SceListSelectorPanel open host="embedded" mode="multiple" title="Auswahl"
      enabledTypes={["TEAM", "ORG_UNIT"]} onOpenChange={vi.fn()} onConfirm={onConfirm} fetchResults={fetchResults} />);
    fireEvent.click(await screen.findByRole("button", { name: "Alle 2 auswählen" }));
    const search = screen.getByLabelText("Suche");
    fireEvent.change(search, { target: { value: "F" } });
    expect(screen.getByTestId("sce-list-selector-empty")).toHaveTextContent("mindestens 2 Zeichen");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    fireEvent.change(search, { target: { value: "F2" } });
    expect(screen.queryByRole("button", { name: "Alle 2 auswählen" })).toBeNull();
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "Ausgeblendete abwählen (1)" }));
    fireEvent.click(screen.getByTestId("sce-list-selector-confirm"));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ id: "t1" })]);
    expect(fetchResults).toHaveBeenCalledTimes(2);
  });

  it("drops revoked pending entries when a continuation overlaps earlier results", async () => {
    const item = { id: "x", type: "TEAM" as const, label: "West" };
    render(<SceListSelectorPanel open host="embedded" title="Auswahl" mode="multiple"
      enabledTypes={["TEAM"]} onOpenChange={vi.fn()}
      fetchResults={async ({ cursors }) => ({ groups: [{
        type: "TEAM", heading: "Teams", hasMore: !cursors, nextCursor: cursors ? null : "1",
        items: cursors ? [{ ...item, disabled: true }, item] : [item],
      }] })} />);
    fireEvent.click(await screen.findByRole("option"));
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeEnabled();
    fireEvent.click(screen.getByText("Mehr anzeigen"));
    await waitFor(() => expect(screen.getByRole("option")).toBeDisabled());
    expect(screen.getByTestId("sce-list-selector-confirm")).toBeDisabled();
    expect(screen.getByTestId("sce-list-selector-pending-count")).toHaveTextContent("0 ausgewählt");
  });
});
