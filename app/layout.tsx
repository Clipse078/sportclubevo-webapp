import type { Metadata } from "next";
import { Inter, Barlow_Semi_Condensed } from "next/font/google";
import { getTimeZone } from "next-intl/server";
import { WorkspaceMessages } from "@/i18n/WorkspaceMessages";
import { IconPaint } from "@/components/design-system/icons/IconPaint";
import "./globals.css";
import "./warm-layout.css";
import "./status-colors.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const barlowSemiCondensed = Barlow_Semi_Condensed({
  subsets: ["latin"],
  variable: "--font-display",
  // Load only the display faces used by this route. Inter stays preloaded.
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
      <body className={`${inter.variable} ${barlowSemiCondensed.variable}`}>
        <IconPaint />
        <WorkspaceMessages timeZone={await getTimeZone()}>{children}</WorkspaceMessages>
      </body>
    </html>
  );
}
