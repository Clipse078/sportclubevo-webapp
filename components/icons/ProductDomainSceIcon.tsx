"use client";

import { CopperGlyph, copperPaths } from "@/components/design-system/icons/CopperGlyph";
import type { SceIconSize } from "@/components/design-system/icons/SceIcon.types";
import type { SceIconRegistryName } from "@/components/design-system/icons/registry";
import { cn } from "@/lib/cn";

type ProductDomainSceIconProps = {
  svgRef?: React.Ref<SVGSVGElement>;
  name: SceIconRegistryName;
  size?: SceIconSize;
  className?: string;
  title?: string;
};

/** Decorative domain semantic icon — pair with visible text unless `title` is set. */
export function ProductDomainSceIcon({
  name,
  svgRef,
  size = 20,
  className,
  title,
}: ProductDomainSceIconProps) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      aria-hidden={title ? undefined : true}
      data-sce-product-domain-icon={name}
    >
      {/* This surface always uses the copper set. Keep the other artwork out of its imports. */}
      {Object.hasOwn(copperPaths, name) ? (
        <CopperGlyph svgRef={svgRef} name={name} size={size} title={title} />
      ) : (
        <span data-sce-icon-missing={name} aria-hidden="true" />
      )}
    </span>
  );
}
