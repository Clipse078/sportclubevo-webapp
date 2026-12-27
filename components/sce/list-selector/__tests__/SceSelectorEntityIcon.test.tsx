// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SceSelectorEntityIcon } from "../SceSelectorEntityIcon";
import { SCE_SELECTOR_SOURCE_TYPES, type SceSelectorSourceType } from "@/lib/sce/list-selector/types";

const expected: Record<SceSelectorSourceType, string> = {
  PERSON: "people",
  USER: "people",
  TEAM: "team",
  ORG_UNIT: "org-unit",
  ROLE: "roles-access",
  TARGET_GROUP: "target-group",
  EXTERNAL_CONTACT: "contact",
};

describe("canonical selector domain artwork", () => {
  it.each(SCE_SELECTOR_SOURCE_TYPES)("uses the existing approved domain master for %s at both sizes", (type) => {
    const { container } = render(<>
      <SceSelectorEntityIcon type={type} size={16} />
      <SceSelectorEntityIcon type={type} />
    </>);
    const icons = Array.from(container.querySelectorAll("[data-sce-product-domain-icon]"));
    expect(icons).toHaveLength(2);
    icons.forEach((icon, index) => {
      expect(icon).toHaveAttribute("data-sce-product-domain-icon", expected[type]);
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(icon.querySelector("[data-sce-icon-missing]")).toBeNull();
      const svg = icon.querySelector("svg");
      expect(svg).toHaveAttribute("width", index === 0 ? "16" : "20");
      expect(svg).toHaveAttribute("height", index === 0 ? "16" : "20");
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg?.querySelector(".sce-glint")).not.toBeNull();
    });
  });
});
