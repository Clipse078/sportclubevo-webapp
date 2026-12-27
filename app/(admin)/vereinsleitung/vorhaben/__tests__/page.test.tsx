import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

import VorhabenAufgabenPage from "../page";
import { redirect } from "next/navigation";

describe("/vereinsleitung/vorhaben legacy route", () => {
  it("redirects to the consolidated task view", async () => {
    await VorhabenAufgabenPage({ searchParams: Promise.resolve({}) });
    expect(redirect).toHaveBeenCalledWith("/vereinsleitung/vorhaben-und-umsetzung?ansicht=aufgaben");
  });

  it("preserves bookmark filters without rendering a duplicate workspace", async () => {
    await VorhabenAufgabenPage({ searchParams: Promise.resolve({ targetId: "synthetic-goal" }) });
    expect(redirect).toHaveBeenLastCalledWith(
      "/vereinsleitung/vorhaben-und-umsetzung?ansicht=aufgaben&targetId=synthetic-goal",
    );
  });
});
