// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { WorkspaceMessages } from "../WorkspaceMessages";

function Label() {
  const t = useTranslations("Workspace.navigation");
  return <span>{useLocale()} {useTimeZone()} {t("recent")}</span>;
}

it("retains German messages and the server time zone", () => {
  render(<WorkspaceMessages timeZone="Europe/Zurich"><Label /></WorkspaceMessages>);
  expect(screen.getByText("de Europe/Zurich Zuletzt verwendet")).toBeTruthy();
});
