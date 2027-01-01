import { Barlow_Semi_Condensed } from "next/font/google";

// The actual SCE 800 italic page-title face was requested only after a delayed
// first paint on the material route. Preload this one used face here, not all
// ten display weights globally. Other display typography uses the existing
// root family and CSS; the title retains exactly its brand face and fallback.
export const materialTitleFont = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: "800",
  style: "italic",
  variable: "--font-workspace-page-title",
  preload: true,
  display: "swap",
});
