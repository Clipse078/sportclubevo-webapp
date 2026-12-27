import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db/prisma";
import { resolveFinanceIdentity } from "@/lib/finance/server/finance-identity";
import { canViewFinancePublicationHistory } from "@/lib/finance/publishing/finance-publishing-authorization";
import { FinanceDomainError } from "@/lib/finance/errors";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { generateFinancePublicationPdfArtifactForTenant } from "@/lib/finance/services/finance-publication-artifact-service";
import { financePublicationPdfContentDisposition } from "@/lib/finance/artifacts/finance-publication-pdf/sanitize-finance-publication-pdf-filename";
import { buildFinancePublicationPdfLabels } from "@/lib/finance/presentation/load-finance-publication-pdf-labels";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ publicationId: string; versionNumber: string }>;
};

function parseVersionNumber(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed > 2147483647) return null;
  return parsed;
}

export async function GET(_request: NextRequest, context: RouteContext): Promise<NextResponse> {
  let ctx: FinanceAuthContext;
  try {
    ({ ctx } = await resolveFinanceIdentity("action", [PERMISSIONS.FINANCE_VIEW]));
    if (!canViewFinancePublicationHistory(ctx)) throw new FinanceDomainError("FINANCE_FORBIDDEN", "Download unavailable", 403);
  } catch (error) {
    const status = error instanceof FinanceDomainError ? error.status : 500;
    return NextResponse.json({ error: "Download unavailable" }, { status, headers: { "Cache-Control": "private, no-store" } });
  }

  const { publicationId, versionNumber: versionRaw } = await context.params;
  const versionNumber = parseVersionNumber(versionRaw);
  if (!versionNumber) {
    return NextResponse.json({ error: "Publication not found." }, { status: 404 });
  }

  const overview = await getTranslations("Finance.overview");
  const pub = await getTranslations("Finance.reporting.publication");
  const pnl = await getTranslations("Finance.reporting.pnl");
  const actuals = await getTranslations("Finance.actuals");
  const labels = buildFinancePublicationPdfLabels({
    overview: (key) => overview(key),
    publication: (key, values) => pub(key, values),
    pnl: (key, values) => pnl(key, values),
    actuals: (key) => actuals(key),
  });

  const result = await generateFinancePublicationPdfArtifactForTenant(prisma, ctx, {
    publicationId: publicationId.trim(),
    versionNumber,
    labels,
    reportTypeContentLabel: pub("pdfReportTypeSubtitle"),
  });

  if (!result.ok) {
    if ("forbidden" in result && result.forbidden) {
      return NextResponse.json(
        { error: pub("pdfDownloadForbidden") },
        { status: 403 },
      );
    }
    if ("notFound" in result && result.notFound) {
      return NextResponse.json({ error: pub("pdfDownloadNotFound") }, { status: 404 });
    }
    return NextResponse.json(
      { error: pub("pdfDownloadGenerationFailed") },
      { status: 500 },
    );
  }

  // A permission can change while a PDF is being assembled. Reauthorize the
  // same actor and tenant before returning any bytes.
  const latest = await resolveFinanceIdentity("action").catch(() => null);
  if (!latest || latest.ctx.tenantId !== ctx.tenantId || latest.ctx.userId !== ctx.userId ||
      !canViewFinancePublicationHistory(latest.ctx)) {
    return NextResponse.json({ error: pub("pdfDownloadForbidden") }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  return new NextResponse(Buffer.from(result.pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": financePublicationPdfContentDisposition(result.filename),
      "Cache-Control": "private, no-store",
      "X-Finance-Publication-Version": String(versionNumber),
    },
  });
}
