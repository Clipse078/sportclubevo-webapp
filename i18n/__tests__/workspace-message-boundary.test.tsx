// @vitest-environment jsdom
import {render,screen} from "@testing-library/react";
import {expect,it} from "vitest";
import {useLocale,useMessages,useTimeZone,useTranslations} from "next-intl";
import {WorkspaceMessages} from "../WorkspaceMessages";
import {FinanceWorkspaceMessages} from "../FinanceWorkspaceMessages";
import common from "../generated/de-common.json";
import finance from "../generated/de-finance.json";
import canonical from "../../messages/de.json";

function CommonProbe(){
  const t=useTranslations("AppShell");
  const messages=useMessages();
  return <p>{t("more")} | {useLocale()} | {useTimeZone()} | {"Finance" in messages ? "Finance present" : "Finance absent"}</p>;
}
function FinanceProbe(){
  const t=useTranslations("Finance.financeHub");
  return <p>{t("customers")}</p>;
}
it("partitions the canonical German catalogue without losing or changing any message",()=>{
  expect(common).not.toHaveProperty("Finance");
  expect({...common,Finance:finance}).toEqual(canonical);
});
it("keeps common pages lean, and restores Finance plus the parent locale, timezone and common translations only inside its layout",()=>{
  render(<WorkspaceMessages timeZone="Europe/Zurich"><CommonProbe/><FinanceWorkspaceMessages><CommonProbe/><FinanceProbe/></FinanceWorkspaceMessages></WorkspaceMessages>);
  expect(screen.getByText("Mehr | de | Europe/Zurich | Finance absent")).toBeInTheDocument();
  expect(screen.getByText("Mehr | de | Europe/Zurich | Finance present")).toBeInTheDocument();
  expect(screen.getByText("Debitoren")).toBeInTheDocument();
});
