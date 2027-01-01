import type { SceIconGlyphProps } from "./SceIcon.types";
import { CopperArtwork } from "./CopperArtwork";
import { selected } from "./copper-selection";

export const copperPaths = selected;

export function isCopperIconName(name: string): name is keyof typeof selected {
  return Object.hasOwn(copperPaths, name);
}

export function CopperGlyph({ name, ...props }: SceIconGlyphProps & {name: keyof typeof selected; svgRef?: React.Ref<SVGSVGElement>}) {
  const [drawing,treatment] = selected[name];
  return <CopperArtwork {...props} drawing={drawing} treatment={treatment} />;
}
