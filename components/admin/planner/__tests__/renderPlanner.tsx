import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { NextIntlClientProvider } from "next-intl";
import deMessages from "@/messages/de.json";
import { ToastProvider } from "@/components/ui/ToastProvider";

export function renderPlanner(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="de" messages={deMessages}>
        <ToastProvider>{children}</ToastProvider>
      </NextIntlClientProvider>
    ),
  });
}
