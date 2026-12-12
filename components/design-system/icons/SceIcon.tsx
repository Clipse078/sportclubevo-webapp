"use client";

import { CopperGlyph, copperPaths } from "./CopperGlyph";
import type { SceIconProps } from "./SceIcon.types";
import { SCE_ICON_REGISTRY, type SceIconRegistryName } from "./registry";

/**
 * SportClubEvo canonical icon component.
 *
 * Decorative by default (`aria-hidden`). Pass `title` for standalone accessible names.
 */
export function SceIcon({
  name,
  artwork = "master",
  size = 24,
  className,
  title,
}: SceIconProps) {
  const entry = SCE_ICON_REGISTRY[name];
  if (!entry) {
    return (
      <span
        data-sce-icon-missing={name}
        className={className}
        aria-hidden="true"
      />
    );
  }

  if (artwork === "tulip" && Object.hasOwn(copperPaths, name)) {
    return (
      <CopperGlyph
        name={name as keyof typeof copperPaths}
        size={size}
        title={title}
        className={className}
      />
    );
  }

  const { Glyph } = entry;
  return <Glyph size={size} className={className} title={title} />;
}

export type { SceIconRegistryName as SceIconName };
