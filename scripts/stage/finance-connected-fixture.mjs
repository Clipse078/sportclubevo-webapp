// Deliberately synthetic, offline-only baseline for the connected finance
// workspace. Owns its disposable in-memory connection; never accepts a DB URL,
// external client, tenant id, or production-derived records.
import { accessDatabase } from "./access-memory.mjs";

export const connectedFinanceTenant = "fictional-finance-ch";
export const foreignFinanceTenant = "fictional-finance-eu";
export const currentYear = tenantId => tenantId + "-2026";
export const previousYear = tenantId => tenantId + "-2025";
const account = (tenantId, kind) => tenantId + "-account-" + kind;
const yearDate = (year, monthDay) => new Date(year + "-" + monthDay + "T00:00:00Z");

async function seedTenant(db, tenantId, currency, multiplier) {
  await db.tenant.create({ data: { id: tenantId, key: tenantId, name: "Fictional club " + currency } });
  const root = tenantId + "-reporting-root";
  await db.financialReportingGroup.create({ data: { id: root, tenantId, name: "Fictional management result" } });
  for (const [kind, semantic] of [["fees", "INCOME"], ["sponsors", "INCOME"], ["facilities", "EXPENSE"], ["equipment", "EXPENSE"]]) {
    const group = tenantId + "-reporting-" + semantic;
    await db.financialReportingGroup.upsert({
      where: { id: group }, update: {},
      create: { id: group, tenantId, parentId: root, name: "Fictional " + semantic },
    });
    await db.financialAccount.create({
      data: { id: account(tenantId, kind), tenantId, reportingGroupId: group, name: "Fictional " + kind, canonicalSemantic: semantic },
    });
  }

  for (const year of [2025, 2026]) {
    const financeYearId = tenantId + "-" + year;
    const previous = year === 2025;
    await db.financeYear.create({
      data: { id: financeYearId, tenantId, name: String(year), startDate: yearDate(year, "01-01"),
        endDate: yearDate(year, "12-31"), status: previous ? "CLOSED" : "ACTIVE" },
    });
    const budgetId = financeYearId + "-budget";
    await db.financeBudget.create({ data: { id: budgetId, tenantId, financeYearId } });
    // Distinct values identify accidental draft/superseded inclusion at a glance.
    const approved = [100000, 50000, 60000, 30000];
    const draft = [120000, 50000, 65000, 35000];
    const amountScale = multiplier * (previous ? 2 : 1);
    const kinds = ["fees", "sponsors", "facilities", "equipment"];
    for (const [version, status, amounts] of [[1, "APPROVED", approved], [2, "DRAFT", draft]]) {
      if (previous && status === "DRAFT") continue;
      const versionId = budgetId + "-v" + version;
      await db.financeBudgetVersion.create({ data: {
        id: versionId, budgetId, status, versionNumber: version, baseCurrency: currency,
        approvedAt: status === "APPROVED" ? yearDate(year, "01-01") : null,
        lines: { create: kinds.map((kind, i) => ({ financialAccountId: account(tenantId, kind), amountMinor: amounts[i] * amountScale })) },
      } });
    }
    await db.financeBudget.update({ where: { id: budgetId }, data: { currentBaselineVersionId: budgetId + "-v1" } });

    const forecastId = financeYearId + "-forecast";
    await db.financeForecast.create({ data: { id: forecastId, tenantId, financeYearId } });
    for (const [version, status, amounts] of [[1, "SUPERSEDED", [100000, 50000, 60000, 30000]], [2, "CURRENT", [110000, 60000, 70000, 25000]]]) {
      await db.financeForecastVersion.create({ data: {
        id: forecastId + "-v" + version, forecastId, versionNumber: version, status,
        asOfDate: yearDate(year, version === 1 ? "03-31" : "06-30"),
        actualsThroughDate: yearDate(year, version === 1 ? "03-31" : "06-30"),
        revisionSource: version === 1 ? "INITIAL_FORECAST" : "MANUAL_REFORECAST",
        previousVersionId: version === 2 ? forecastId + "-v1" : null,
        lines: { create: kinds.map((kind, i) => ({ financialAccountId: account(tenantId, kind), amountMinor: amounts[i] * amountScale })) },
      } });
    }
    await db.financeForecast.update({ where: { id: forecastId }, data: { currentVersionId: forecastId + "-v2" } });

    // Book measured management actuals directly, not invoices or settlement
    // events. Include cutoff boundaries, a correction and 31 December.
    const measured = [
      ["fees", "01-01", 30000], ["fees", "06-30", 20000], ["fees", "07-01", 10000],
      ["sponsors", "02-20", 25000], ["sponsors", "11-10", 12000],
      ["facilities", "03-15", 15000], ["facilities", "06-30", 18000],
      ["facilities", "07-01", -2000], ["equipment", "06-15", 5000],
      ["equipment", "12-31", 7000],
    ];
    await db.financeActualEntry.createMany({ data: measured.map(([kind, date, amount], i) => ({
      id: financeYearId + "-actual-" + i, tenantId, financeYearId, financialAccountId: account(tenantId, kind),
      effectiveDate: yearDate(year, date), amountMinor: amount * amountScale, currency,
      description: "Fictional measured outcome " + (i + 1),
    })) });
  }

  await db.financeConfiguration.create({ data: { tenantId, baseCurrency: currency, currentFinanceYearId: currentYear(tenantId) } });
}

export async function createConnectedFinanceFixture() {
  const fixture = await accessDatabase();
  try {
    await seedTenant(fixture.db, connectedFinanceTenant, "CHF", 1);
    await seedTenant(fixture.db, foreignFinanceTenant, "EUR", 10);
    return fixture;
  } catch (error) {
    await fixture.close();
    throw error;
  }
}
