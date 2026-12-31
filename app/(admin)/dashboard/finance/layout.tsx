import type {ReactNode} from "react";
import {currentFinanceSeason} from "@/lib/finance/server/current-finance-season";
import {FinanceWorkspaceMessages} from "@/i18n/FinanceWorkspaceMessages";
import {SeasonProvider} from "@/components/admin/finance/SeasonProvider";

export default async function FinanceLayout({children}:{children:ReactNode}){
  const period=await currentFinanceSeason();
  return <FinanceWorkspaceMessages><SeasonProvider {...period}>{children}</SeasonProvider></FinanceWorkspaceMessages>;
}
