"use client";

import { NextIntlClientProvider, useLocale, useMessages, useTimeZone } from "next-intl";
import { useMemo, type ReactNode } from "react";
import financeMessages from "./generated/de-finance.json";

/** Finance namespace is isolated to the layout that owns every Finance client consumer. */
export function FinanceWorkspaceMessages({ children }: { children: ReactNode }) {
  const parent = useMessages();
  const locale = useLocale();
  const timeZone = useTimeZone();
  const messages = useMemo(() => ({ ...parent, Finance: financeMessages }), [parent]);
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
