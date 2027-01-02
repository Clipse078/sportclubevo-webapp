"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type AppShellNavigation from "./AppShellNavigation";

// The legacy platform menu is not part of the ordinary club's initial
// client-reference graph. Keep its normal server-rendered markup and load
// its own interaction code only when this authorized workspace is rendered.
const PlatformNavigation = dynamic(() => import("./AppShellNavigation"), {
  ssr: true,
  loading: () => <div aria-hidden="true" style={{ height: "calc(var(--topnav-height) + 1px)", background: "var(--sce-app-chrome)" }} />,
});

export default function PlatformAppShellNavigation(props: ComponentProps<typeof AppShellNavigation>) {
  return <PlatformNavigation {...props} />;
}
