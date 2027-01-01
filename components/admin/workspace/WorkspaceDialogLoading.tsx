"use client";

import { useTranslations } from "next-intl";

export function WorkspaceDialogLoading() {
  const t = useTranslations("Workspace.discovery");
  return <p role="status" className="fixed bottom-4 right-4 z-50 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)] shadow-lg">{t("loading")}</p>;
}
