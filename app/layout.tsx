import type { Metadata } from "next";
import { preload } from "react-dom";
import { Inter, Barlow_Semi_Condensed } from "next/font/google";
import { getTimeZone } from "next-intl/server";
import { WorkspaceMessages } from "@/i18n/WorkspaceMessages";
import { IconPaint } from "@/components/design-system/icons/IconPaint";
import { rootStyles } from "@/app/root-styles";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  // Keep the brand body face and metric-adjusted fallback. On a slow first
  // navigation, prefer a stable fallback for that paint to a late text reflow;
  // cached/fast requests still use Inter. Display typography remains unchanged.
  preload: false,
  display: "optional",
});

const barlowSemiCondensed = Barlow_Semi_Condensed({
  subsets: ["latin"],
  variable: "--font-display",
  // Load only the display faces used by this route. The matching CSS faces load on demand.
  preload: false,
  weight: ["400", "500", "600", "700", "800"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "SportClubEvo",
    template: "%s · SportClubEvo",
  },
  description: "Club Management WebApp — powered by SportClubEvo",
};

type RootLayoutProps = {
  children: React.ReactNode;
};

export default async function RootLayout({ children }: RootLayoutProps) {
  // Make unconditional styles discoverable before the translated shell settles.
  // Conditional links keep their media queries and normal browser scheduling.
  for (const { href, media } of rootStyles) {
    if (!media) preload(href, { as: "style", fetchPriority: "high" });
  }
  return (
    <html lang="de">
      <head>
        {/* Preserve stylesheet cascade order regardless of preload completion. */}
        {rootStyles.map(({href,media}) => <link key={href} rel="stylesheet" precedence="root" href={href} media={media} />)}
      </head>
      <body className={`${inter.variable} ${barlowSemiCondensed.variable}`}>
        <IconPaint />
        <WorkspaceMessages timeZone={await getTimeZone()}>{children}</WorkspaceMessages>
      </body>
    </html>
  );
}
