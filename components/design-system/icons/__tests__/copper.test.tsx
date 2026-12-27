/** @vitest-environment jsdom */
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { IconPaint } from "../IconPaint";
import { copperPaths } from "../CopperGlyph";
import { SceIcon } from "../SceIcon";
import { SCE_ICON_REGISTRY_NAMES } from "../registry";

it("covers the registry with a shared palette and accessible local artwork", () => {
  const { container } = render(
    <>
      <IconPaint />
      {SCE_ICON_REGISTRY_NAMES.map(name =>
        <SceIcon key={name} artwork="tulip" name={name} size={20} />
      )}
      <SceIcon artwork="tulip" name="tasks" title="Aufgaben" />
    </>,
  );
  expect(Object.keys(copperPaths).sort()).toEqual([...SCE_ICON_REGISTRY_NAMES].sort());
  expect(container.querySelectorAll('svg.sce-icon[viewBox="0 0 40 40"]')).toHaveLength(SCE_ICON_REGISTRY_NAMES.length + 1);
  const ids = Array.from(container.querySelectorAll("[id]"), el => el.id);
  expect(ids).toEqual(["sce-copper-24", "sce-copper-40", "sce-copper-64", "sce-highlight"]);
  expect(container.querySelectorAll('svg.sce-icon[aria-hidden="true"]')).toHaveLength(SCE_ICON_REGISTRY_NAMES.length);
  expect(container.querySelector('svg[role="img"] title')).toHaveTextContent("Aufgaben");
  expect(container.querySelectorAll(".sce-glint")).toHaveLength(Object.keys(copperPaths).length + 1);
  expect(container.querySelector("image, foreignObject")).toBeNull();
});

it("keeps optical adjustments inside the drawing and preserves the control size", () => {
  const { container } = render(<>
    <SceIcon artwork="tulip" name="calendar" size={16} />
    <SceIcon artwork="tulip" name="calendar" size={32} />
  </>);
  const [small, large] = Array.from(container.querySelectorAll("svg"));
  expect(small).toHaveAttribute("width", "16");
  expect(large).toHaveAttribute("width", "32");
  expect(small?.querySelector("g")).toHaveAttribute("transform", expect.stringContaining("scale("));
  expect(large?.querySelector("g")).toHaveAttribute("transform", small?.querySelector("g")?.getAttribute("transform"));
  expect(small?.querySelector("path")?.getAttribute("stroke-width")).not.toBe(large?.querySelector("path")?.getAttribute("stroke-width"));
});

it("preserves the canonical SVG for every product icon with and without an accessible name", () => {
  for (const title of [undefined, "Aufgaben"]) {
    const { container, unmount } = render(<>
      {SCE_ICON_REGISTRY_NAMES.map(name => (
        <div key={name}>
          <ProductDomainSceIcon name={name} title={title} />
          <SceIcon artwork="tulip" name={name} size={20} title={title} />
        </div>
      ))}
    </>);
    for (const pair of Array.from(container.children)) {
      const [actual, expected] = pair.querySelectorAll("svg");
      expect(actual.outerHTML).toEqual(expected.outerHTML);
      expect(actual.parentElement?.getAttribute("aria-hidden")).toBe(title ? null : "true");
    }
    unmount();
  }
});

it("scales the approved Copper Flow colour stops across icon grids", () => {
  const { container } = render(<IconPaint />);
  for (const grid of [24, 40, 64]) {
    const paint = container.querySelector("#sce-copper-" + grid)!;
    expect(paint.getAttribute("gradientUnits")).toBe("userSpaceOnUse");
    expect(Number(paint.getAttribute("x2"))).toBeCloseTo(grid * 22 / 24);
    expect(Array.from(paint.querySelectorAll("stop"), stop => stop.getAttribute("stop-color")))
      .toEqual(["#82330e", "#e16d20"]);
  }
});
