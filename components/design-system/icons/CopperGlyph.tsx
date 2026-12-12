import type { SceIconGlyphProps } from "./SceIcon.types";
import { CopperArtwork } from "./CopperArtwork";
import { selected } from "./copper-selection";

export const copperPaths = selected;

export function CopperGlyph({ name, ...props }: SceIconGlyphProps & {name: keyof typeof selected}) {
  const [drawing,treatment] = selected[name];
  return <CopperArtwork {...props} drawing={drawing} treatment={treatment} />;
}
