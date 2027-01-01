import "server-only";
import type {Prisma,PrismaClient} from "@prisma/client";
import {requireFinanceBudgetView,type FinanceAuthContext} from "../finance-authorization";
import {isSupportedIso4217CurrencyCode} from "../currency/iso4217-currency";
import {isoDate} from "./season-funding-preview";
import {readSeasonFundingContext} from "./season-funding-preview-server";
import {orderedFundingYears,type ApprovedFundingYear,type CrossYearFundingContext,type CrossYearFundingLoad,type CrossYearFundingSelection} from "./cross-year-season-funding-preview";
const LIMIT=25;
const id=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=128&&/^[\w-]+$/.test(v);
const date=(d:Date)=>d.toISOString().slice(0,10);
type YearOptions={kind:"ready";years:ApprovedFundingYear[]}|{kind:"unavailable";reason:"LIMIT"|"PLAN"};
const select={id:true,financeYearId:true,currentBaselineVersionId:true,financeYear:{select:{tenantId:true,name:true,status:true,archivedAt:true,startDate:true,endDate:true}},currentBaselineVersion:{select:{id:true,budgetId:true,status:true,approvedAt:true,baseCurrency:true}}} satisfies Prisma.FinanceBudgetSelect;
type YearRow=Prisma.FinanceBudgetGetPayload<{select:typeof select}>;
function toYear(row:YearRow,tenantId:string):ApprovedFundingYear|null{
  const y=row.financeYear,b=row.currentBaselineVersion;
  if(y.tenantId!==tenantId||y.status!=="ACTIVE"||y.archivedAt||!b||b.id!==row.currentBaselineVersionId||b.budgetId!==row.id||b.status!=="APPROVED"||!b.approvedAt||!b.baseCurrency||!isSupportedIso4217CurrencyCode(b.baseCurrency))return null;
  const from=date(y.startDate),through=date(y.endDate);
  if(!isoDate(from)||!isoDate(through)||from>through)return null;
  return {yearId:row.financeYearId,baselineId:b.id,name:y.name,currency:b.baseCurrency,from,through};
}
export async function listCrossYearFundingOptions(db:PrismaClient,ctx:FinanceAuthContext):Promise<YearOptions>{
  requireFinanceBudgetView(ctx);
  const rows=await db.financeBudget.findMany({where:{tenantId:ctx.tenantId,financeYear:{tenantId:ctx.tenantId,status:"ACTIVE",archivedAt:null},currentBaselineVersion:{is:{status:"APPROVED",approvedAt:{not:null}}}},select,orderBy:[{financeYear:{startDate:"asc"}},{id:"asc"}],take:LIMIT+1});
  if(rows.length>LIMIT)return {kind:"unavailable",reason:"LIMIT"};
  const years=rows.map(r=>toYear(r,ctx.tenantId));
  if(years.some(y=>!y)||new Set(rows.map(r=>r.financeYearId)).size!==rows.length)return {kind:"unavailable",reason:"PLAN"};
  return {kind:"ready",years:years.filter((y):y is ApprovedFundingYear=>y!==null)};
}
export async function loadCrossYearSeasonFundingContext(db:PrismaClient,ctx:FinanceAuthContext,selection:unknown):Promise<CrossYearFundingLoad>{
  requireFinanceBudgetView(ctx);
  if(!Array.isArray(selection)||selection.length!==2||selection.some(s=>!s||typeof s!=="object"||!id(s.yearId)||!id(s.baselineId)))return {kind:"unavailable",reason:"SELECTION"};
  const requested=selection as CrossYearFundingSelection[];
  if(new Set(requested.map(r=>r.yearId)).size!==2||new Set(requested.map(r=>r.baselineId)).size!==2)return {kind:"unavailable",reason:"SELECTION"};
  return db.$transaction(async (tx):Promise<CrossYearFundingLoad>=>{
    const rows=await tx.financeBudget.findMany({where:{tenantId:ctx.tenantId,financeYearId:{in:requested.map(r=>r.yearId)},financeYear:{tenantId:ctx.tenantId}},select,take:3});
    if(rows.length!==2)return {kind:"unavailable",reason:"BASELINE"};
    const years=rows.map(r=>toYear(r,ctx.tenantId));
    if(years.some(y=>!y))return {kind:"unavailable",reason:"BASELINE"};
    const ready=years.filter((y):y is ApprovedFundingYear=>y!==null);
    if(ready.some(y=>requested.find(r=>r.yearId===y.yearId)?.baselineId!==y.baselineId))return {kind:"unavailable",reason:"BASELINE"};
    const ordered=orderedFundingYears(ready);
    if(!ordered)return {kind:"unavailable",reason:"OVERLAP"};
    if(ordered[0].currency!==ordered[1].currency)return {kind:"unavailable",reason:"CURRENCY"};
    const contexts:CrossYearFundingContext[]=[];
    for(const year of ordered){
      const context=await readSeasonFundingContext(tx,ctx,year.yearId,year.baselineId);
      if(context.kind!=="ready")return {kind:"unavailable",reason:context.reason};
      // The scenario is non-binding: avoid returning saved funding plan or review metadata.
      const {baselineId,financeYearName,currency,teams,lines}=context;
      contexts.push({year,context:{kind:"ready",baselineId,financeYearName,currency,teams,lines}});
    }
    return {kind:"ready",years:contexts as [CrossYearFundingContext,CrossYearFundingContext]};
  },{isolationLevel:"RepeatableRead"});
}
