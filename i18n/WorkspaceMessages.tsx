"use client";

import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import commonMessages from "./generated/de-common.json";
import { WORKSPACE_LOCALE } from "./locale";

/** Shared messages are cacheable; Finance is mounted only in the Finance route layout. */
export function WorkspaceMessages({ children, timeZone }: { children: ReactNode; timeZone: string }) {
  return (
    <NextIntlClientProvider locale={WORKSPACE_LOCALE} messages={commonMessages} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
