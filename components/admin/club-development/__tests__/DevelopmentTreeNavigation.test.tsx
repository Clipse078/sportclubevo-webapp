// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DevelopmentTreeNavigation from "../DevelopmentTreeNavigation";
import { shouldRenderDevelopmentTree } from "@/lib/club-development/development-tree-navigation";

describe("consolidated Vereinsentwicklung navigation", () => {
  it("omits redundant navigation when only the tree is available", () => {
    render(<DevelopmentTreeNavigation available={["ziele","uebersicht","aufgaben"]} orgUnitId="unit-a" canSeeMeetings={false} />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
  it("exposes the canonical meeting link only for the existing permission", () => {
    render(<DevelopmentTreeNavigation available={["ziele"]} orgUnitId="unit-a" canSeeMeetings />);
    const current=screen.getByRole("link",{name:"Strategie & Ziele"});
    expect(current).toHaveAttribute("aria-current","page");
    expect(current).toHaveAttribute("href","/vereinsleitung/club-entwicklung?orgEinheit=unit-a");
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
