/**
 * @vitest-environment jsdom
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import deMessages from "@/messages/de.json";
import { PersonalQuickAccess } from "../PersonalQuickAccess";

function renderQuickAccess(createMenu?: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="de" messages={deMessages}>
      <PersonalQuickAccess
        initialItems={[
          {
            key: "navigation.aufgaben",
            kind: "navigate",
            label: "Aufgaben",
            href: "/dashboard/aufgaben",
          },
        ]}
        initialActiveKeys={["navigation.aufgaben"]}
        customizeCatalog={[
          {
            key: "navigation.aufgaben",
            kind: "navigate",
            label: "Aufgaben",
            href: "/dashboard/aufgaben",
          },
        ]}
        maxPins={8}
        createMenu={createMenu}
      />
    </NextIntlClientProvider>,
  );
}

describe("PersonalQuickAccess", () => {
  it("renders navigation shortcuts and optional canonical create menu slot", () => {
    renderQuickAccess(
      <button type="button" aria-label="Erstellen">
        Erstellen
      </button>,
    );

    expect(screen.getByTestId("personal-quick-access")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Aufgaben" })).toHaveAttribute(
      "href",
      "/dashboard/aufgaben",
    );
    expect(screen.getByTestId("personal-quick-access-create")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Erstellen" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Spiel planen/i })).not.toBeInTheDocument();
  });

  it("opens customizer with move controls for reorder without pointer-only dependency", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            items: [],
            activeKeys: [],
          }),
        }),
      ) as unknown as typeof fetch,
    );

    renderQuickAccess();
    const trigger=screen.getByRole("button", {name:"Anpassen"});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded","false");
    trigger.focus();
    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog", {name:"Schnellzugriff anpassen"})).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Nach oben" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Nach unten" }).length).toBeGreaterThan(0);
    const heading=screen.getByRole("heading",{name:"Schnellzugriff anpassen"});
    expect(heading).toHaveFocus();
    fireEvent.keyDown(heading,{key:"Escape"});
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(()=>expect(trigger).toHaveFocus());
    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog",{name:"Schnellzugriff anpassen"})).toBeVisible();
    const cancel=screen.getByRole("button",{name:"Abbrechen"});
    cancel.focus();
    fireEvent.keyDown(cancel,{key:"Escape"});
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(()=>expect(trigger).toHaveFocus());
    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog",{name:"Schnellzugriff anpassen"})).toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
    await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetch).toHaveBeenCalledWith("/api/dashboard/quick-access",expect.objectContaining({method:"PUT",body:JSON.stringify({pinnedKeys:["navigation.aufgaben"]})}));
    await waitFor(()=>expect(trigger).toHaveFocus());
    vi.unstubAllGlobals();
  });
});
