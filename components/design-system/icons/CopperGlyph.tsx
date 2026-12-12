import type { SceIconGlyphProps } from "./SceIcon.types";
import { SceIconSvg } from "./SceIconSvg";

// [outline, solid detail] on Tulip Digital's 40-unit grid.
export const copperPaths = {
  tasks: ["M8 5h24v30H8z M13 13h14 M13 20h8", "M13 28l3-3 3 3 7-7 3 3-10 10z"],
  search: ["M27 16a11 11 0 1 1-22 0 11 11 0 0 1 22 0Z M24 24l11 11", "M16 10l5 6-5 6-5-6z"],
  website: ["M5 28V10q0-3 3-3h24q3 0 3 3v18 M5 28h30 M15 34h10", "M20 12l6 7-6 5-6-5z"],
  "mobile-app": ["M14 3h12q4 0 4 4v26q0 4-4 4H14q-4 0-4-4V7q0-4 4-4Z M17 8h6m-6 24h6", "M15 14h4v4h-4z M21 14h4v4h-4z M15 21h4v4h-4z M21 21h4v4h-4z"],
  "block-library": ["m5 20 15 8 15-8 M5 27l15 8 15-8", "M20 4l15 8-15 8-15-8z"],
  "website-navigation": ["M35 20a15 15 0 1 1-30 0 15 15 0 0 1 30 0Z", "M27 11q.5 0 .2.7L23 23l-10 6 4-12z"],
  // SCE extensions
  training: ["M5 7v27h15 M5 8h9l-3 4 3 4H5 M15 28q10 0 14-12 M23 18l7-4 2 8", "M29 4a4 4 0 1 0 .01 0 M25 28l2-2 3 3 3-3 2 2-3 3 3 3-2 2-3-3-3 3-2-2 3-3z"],
  receipt: ["M8 5l4 2 4-2 4 2 4-2 4 2 4-2v30l-4-2-4 2-4-2-4 2-4-2-4 2z M14 14h12m-12 6h8", "M14 25h12v3H14z"],
  attendance: ["M23 13a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M4 33q0-10 12-10l4 .4", "M19 28l3-3 4 4 8-9 3 3-11 12z"],
  document: ["M9 5h14l8 8v22H9z M15 19h10m-10 5h10m-10 5h6", "M22 4v10h10z"],
  dashboard: ["M5 6h12v12H5z M5 24h12v10H5z M23 19h12v15H23z", "M22 5h14v9H22z"],
  calendar: ["M5 8h30v26H5z M5 16h30 M13 4v8 M27 4v8 M11 22h3m5 0h2m5 0h3M11 28h3m5 0h2", "M25 26h5v5h-5z"],
  team: ["M22 14a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M4 33v-2q0-7 12-7t12 7v2 M29 23q7 1 7 8v1", "M26 8a6 6 0 0 1 0 12q4-6 0-12"],
  finance: ["M34 17v-5H9a3 3 0 0 1 0-6h19v6 M6 9v21q0 4 4 4h24v-6", "M36 18H25a4 4 0 0 0 0 8h11z M25 20.5a1.5 1.5 0 1 0 .01 0"],
  documents: ["M12 5h14l8 8v16H12z M6 12v23h22 M18 18h10m-10 5h7", "M25 4v10h10z"],
  notification: ["M5 28h30q-5-4-5-11a10 10 0 0 0-20 0q0 7-5 11z M20 4v3", "M15 31a5 5 0 0 0 10 0z"],
  tournament: ["M10 9H4q0 12 10 12 M30 9h6q0 12-10 12 M20 24v10m-8 0h16", "M10 5h20q0 20-10 20T10 5z M20 9l1.5 3 3.5.5-2.5 2.5.6 3.5L20 17l-3.1 1.5.6-3.5-2.5-2.5 3.5-.5z"],
} as const;

export function CopperGlyph({ name, size = 24, title, className }: SceIconGlyphProps & {
  name: keyof typeof copperPaths;
}) {
  const [outline, detail] = copperPaths[name];
  return (
    <SceIconSvg viewBox="0 0 40 40" size={size} title={title} className={className} monochrome>
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d={outline} strokeWidth={size < 24 ? 2.8 : 2.1} />
        <path className="sce-glint" d={outline} stroke="none" strokeWidth=".55" />
      </g>
      <path d={detail} fill="currentColor" fillRule="evenodd" stroke="none" />
    </SceIconSvg>
  );
}
