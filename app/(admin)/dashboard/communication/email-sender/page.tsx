import ModuleSenders from "@/components/admin/communication/email-sender/ModuleSenders";
import { prisma } from "@/lib/db/prisma";
import { senderDns } from "@/lib/communication/module-sender";
import { notFound } from "next/navigation";
import EmailSenderWorkspace from "@/components/admin/communication/email-sender/EmailSenderWorkspace";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { PageShell } from "@/components/ui/page";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { EMAIL_SENDER_WORKSPACE_DESCRIPTION } from "@/lib/communication/email-sender-display";
import { loadEmailSenderWorkspaceViewModel } from "@/lib/communication/email-sender-workspace";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { getActiveTenant } from "@/lib/tenants/active-tenant";

export const dynamic = "force-dynamic";

export default async function EmailSenderPage() {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const model = await loadEmailSenderWorkspaceViewModel(tenant.id);

  const rows=await prisma.tenantModuleSender.findMany({where:{tenantId:tenant.id}}).catch(()=>null);
  return (
    <PageShell>
      <SceWorkspaceChrome
        density="dense"
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "E-Mail-Absender" },
        ]}
        header={{
          eyebrow: "Kommunikation",
          title: "E-Mail-Absender",
          description: EMAIL_SENDER_WORKSPACE_DESCRIPTION,
        }}
      >
        <ToastProvider>
          {rows ? <ModuleSenders key={tenant.id} tenant={tenant.id} rows={rows.map(row=>({
            moduleKey:row.moduleKey,displayName:row.displayName,emailAddress:row.emailAddress,
            enabled:row.enabled,revision:row.revision,...senderDns(row),
          }))}/> : <p role="status">Modulabsender momentan nicht verfügbar.</p>}
          <EmailSenderWorkspace initialModel={model} />
        </ToastProvider>
      </SceWorkspaceChrome>
    </PageShell>
  );
}
