import {cache} from "react";
import {loadFinanceReadIdentity} from "./finance-identity";
import {prisma} from "@/lib/db/prisma";
import {financeSeason,localDay} from "../finance-season";

export const currentFinanceSeason=cache(async()=>{
  const {tenant}=await loadFinanceReadIdentity();
  const day=localDay(new Date(),tenant.timezone);
  const date=new Date(day+"T00:00:00Z");
  const linked=await prisma.financeYear.findFirst({
    where:{tenantId:tenant.id,archivedAt:null,season:{is:{startDate:{lte:date},endDate:{gte:date}}}},
    orderBy:[{startDate:"desc"},{id:"asc"}],
    select:{season:{select:{startDate:true,endDate:true}}},
  });
  return {season:financeSeason(day,tenant,linked?.season),zone:tenant.timezone,day};
});
