import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
const fake = vi.hoisted(() => ({
  access: vi.fn(), invoice: vi.fn(), artifact: vi.fn(), invoiceFind: vi.fn(),
}));
vi.mock("@/lib/finance/server/finance-identity", () => ({ resolveFinanceIdentity: fake.access }));
vi.mock("@/lib/finance/invoicing/access", () => ({ invoiceContext: fake.invoice }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { clubInvoice: { findFirst: fake.invoiceFind } } }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/finance/services/finance-publication-artifact-service", () => ({
  generateFinancePublicationPdfArtifactForTenant: fake.artifact,
}));
vi.mock("@/lib/finance/presentation/load-finance-publication-pdf-labels", () => ({
  buildFinancePublicationPdfLabels: () => ({}),
}));
import { GET as reportPdf } from "@/app/api/dashboard/finance/publications/[publicationId]/versions/[versionNumber]/pdf/route";
import { GET as invoicePdf } from "@/app/(admin)/dashboard/finance/invoices/[id]/route";
function authorized(denied: string[] = [], tenantId = "fictional", userId = "fictional-user") {
  return {ctx:{tenantId,userId,permissionKeys:new Set([P.FINANCE_VIEW,P.FINANCE_PUBLICATION_VIEW,P.FINANCE_ADMIN]),deniedPermissionKeys:new Set(denied)}};
}
const report = (versionNumber="1") => reportPdf(new Request("https://example.invalid") as never,{params:Promise.resolve({publicationId:"fictional-report",versionNumber})});
const invoice = () => invoicePdf(new Request("https://example.invalid"),{params:Promise.resolve({id:"fictional-invoice"})});
describe("private Finance downloads recheck authority before returning bytes",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    fake.access.mockResolvedValue(authorized());
    fake.invoice.mockResolvedValue(authorized());
    fake.artifact.mockResolvedValue({ok:true,pdfBytes:new Uint8Array([1,2,3]),filename:"fictional.pdf"});
    fake.invoiceFind.mockResolvedValue({pdf:new Uint8Array([1,2,3]),number:"fictional"});
  });
  it("authorized PDF is private/no-store and scoped",async()=>{
    const response=await report();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(fake.access).toHaveBeenCalledTimes(2);
    expect(fake.artifact).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({tenantId:"fictional"}),expect.objectContaining({versionNumber:1}));
  });
  it.each(["1x","1.2","0","-1","2147483648","0001"])("rejects malformed version %s before artifact query",async version=>{
    expect((await report(version)).status).toBe(404);
    expect(fake.artifact).not.toHaveBeenCalled();
  });
  it("denied source cannot access historical report bytes",async()=>{
    fake.access.mockResolvedValue(authorized([P.FINANCE_ACTUAL_VIEW]));
    expect((await report()).status).toBe(403);
    expect(fake.artifact).not.toHaveBeenCalled();
  });
  it("late source denial suppresses even already-generated PDF",async()=>{
    fake.access.mockResolvedValueOnce(authorized()).mockResolvedValueOnce(authorized([P.FINANCE_BUDGET_VIEW]));
    const response=await report();
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(fake.artifact).toHaveBeenCalledTimes(1);
    expect(response.headers.get("Content-Type")).not.toBe("application/pdf");
  });
  it("invoice PDF lookup is exact-tenant and late tenant/role change blocks bytes",async()=>{
    fake.invoice.mockResolvedValueOnce(authorized()).mockResolvedValueOnce(authorized([],"other"));
    expect((await invoice()).status).toBe(403);
    expect(fake.invoiceFind).toHaveBeenCalledWith({where:{tenantId:"fictional",id:"fictional-invoice"},select:{pdf:true,number:true}});
    fake.invoice.mockResolvedValueOnce(authorized()).mockRejectedValueOnce(new Error("revoked"));
    expect((await invoice()).status).toBe(403);
  });
});
