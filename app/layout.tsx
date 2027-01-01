import type { Metadata } from "next";
import { Inter, Barlow_Semi_Condensed } from "next/font/google";
import { getTimeZone } from "next-intl/server";
import { WorkspaceMessages } from "@/i18n/WorkspaceMessages";
import { IconPaint } from "@/components/design-system/icons/IconPaint";
import { rootStyles } from "@/app/root-styles";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  // Do not compete with render-blocking CSS on the first mobile connection.
  // next/font still serves the identical face with its metric-adjusted fallback.
  preload: false,
  display: "swap",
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
  return (
    <html lang="de">
      <head>
        {/* Universal blocking styles are the initial paint dependency. Let the
            browser deprioritize nonmatching media, rather than compete with hydration. */}
        {rootStyles.map(({href,media}) => <link key={href} rel="stylesheet" precedence="root" href={href} media={media} fetchPriority={media ? undefined : "high"} />)}
      </head>
      <body className={`${inter.variable} ${barlowSemiCondensed.variable}`}>
        <IconPaint />
        <WorkspaceMessages timeZone={await getTimeZone()}>{children}</WorkspaceMessages>
      </body>
    </html>
  );
}
