// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DevelopmentTreeNavigation from "../DevelopmentTreeNavigation";
import { shouldRenderDevelopmentTree } from "@/lib/club-development/development-tree-navigation";

describe("consolidated Vereinsentwicklung navigation", () => {
  it("offers the local authorised pages, carries only the validated org filter and marks the current tree", () => {
    render(<DevelopmentTreeNavigation available={["ziele","uebersicht","aufgaben"]} orgUnitId="unit-a" canSeeMeetings={false} />);
    expect(screen.getByRole("link", {name:"Strategie & Ziele"})).toHaveAttribute("aria-current","page");
    expect(screen.getByRole("link",{name:"Übersicht"})).toHaveAttribute("href","/vereinsleitung/club-entwicklung?ansicht=uebersicht&orgEinheit=unit-a");
    expect(screen.getByRole("link",{name:"Aufgaben"})).toHaveAttribute("href","/vereinsleitung/club-entwicklung?ansicht=aufgaben&orgEinheit=unit-a");
    expect(screen.queryByRole("link",{name:"Sitzungen"})).not.toBeInTheDocument();
    expect(screen.queryByRole("link",{name:"Umsetzungsphasen"})).not.toBeInTheDocument();
  });
  it("exposes the canonical meeting link only for the existing permission", () => {
    render(<DevelopmentTreeNavigation available={["ziele"]} canSeeMeetings />);
    expect(screen.getByRole("link",{name:"Sitzungen"})).toHaveAttribute("href","/vereinsleitung/meetings");
  });
  it("does not intercept an explicitly requested overview or other authorised area with the default tree", () => {
    expect(shouldRenderDevelopmentTree(true,"ziele")).toBe(true);
    expect(shouldRenderDevelopmentTree(true,"strategie")).toBe(true);
    expect(shouldRenderDevelopmentTree(true,"uebersicht")).toBe(false);
    expect(shouldRenderDevelopmentTree(true,"umsetzungsphasen")).toBe(false);
    expect(shouldRenderDevelopmentTree(false,"ziele")).toBe(false);
    expect(shouldRenderDevelopmentTree(true,"ziele","initiative")).toBe(false);
  });
});
