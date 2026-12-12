/** @vitest-environment jsdom */
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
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
  const ids = Array.from(container.querySelectorAll("[id]"), el => el.id);
  expect(ids).toEqual(["sce-copper-24", "sce-copper-40", "sce-copper-64", "sce-highlight"]);
  expect(container.querySelectorAll('svg.sce-icon[aria-hidden="true"]')).toHaveLength(SCE_ICON_REGISTRY_NAMES.length);
  expect(container.querySelector('svg[role="img"] title')).toHaveTextContent("Aufgaben");
  expect(container.querySelectorAll(".sce-glint")).toHaveLength(Object.keys(copperPaths).length + 1);
  expect(container.querySelector("image, foreignObject")).toBeNull();
});
