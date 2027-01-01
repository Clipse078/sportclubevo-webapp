import type { SceIconGlyphProps } from "./SceIcon.types";
import { SceIconSvg } from "./SceIconSvg";

export type Drawing = readonly [string, string, (number | null)?, (readonly [number, number])?];
export type Treatment = "Signature" | "Contour" | "Enamel" | "Badge" | "Velocity" | "Optical";

export function CopperArtwork({ drawing, treatment, size=24, title, className, svgRef }: SceIconGlyphProps & {
  svgRef?: React.Ref<SVGSVGElement>;
  drawing: Drawing; treatment: Treatment;
}) {
  const [outline, detail, line, fit] = drawing;
  const thin = treatment === "Contour";
  const badge = treatment === "Badge";
  const speed = treatment === "Velocity";
  const tint = treatment === "Enamel";
  const weight = (size < 24 ? (fit?.[1] ?? 2.8) : 2.1) + (badge ? .5 : thin ? -.25 : speed ? .25 : 0);
  const transform = fit ? "translate(20 20) scale("+fit[0]+") translate(-20 -20)" : badge ? "translate(7 7) scale(.65)" : speed ? "translate(8 3) scale(.83 .85)" : tint ? "translate(1 1) scale(.95)" : undefined;
  return (
    <SceIconSvg svgRef={svgRef} viewBox="0 0 40 40" size={size} title={title} className={className} monochrome>
      {badge && <circle cx="20" cy="20" r="17.7" strokeWidth={size < 24 ? 2.2 : 1.65} />}
      {speed && <path d="M3 14h5M2 20h4m-3 6h5" strokeWidth={2.5} />}
      <g transform={transform} strokeLinecap="round" strokeLinejoin="round">
        {tint && <path d={outline} transform="translate(1.5 1.5)" fill="currentColor" strokeWidth="3" opacity=".2" />}
        <path d={outline} strokeWidth={weight} />
        <path className="sce-glint" d={outline} stroke="none" strokeWidth=".55" />
        {detail && (line || thin
          ? <path d={detail} strokeWidth={thin ? (size < 24 ? 2 : 1.55) : size < 24 ? (fit?.[1] ?? 2.8) : line ?? undefined} />
          : <path d={detail} fill="currentColor" fillRule="evenodd" stroke="none" />)}
      </g>
    </SceIconSvg>
  );
}
