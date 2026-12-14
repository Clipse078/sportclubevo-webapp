"use client";

import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { catalog } from "./catalog";

/** The fixed catalog travels in a cacheable chunk instead of every HTML response. */
export function WorkspaceMessages({ children, timeZone }: { children: ReactNode; timeZone: string }) {
  return (
    <NextIntlClientProvider {...catalog} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
