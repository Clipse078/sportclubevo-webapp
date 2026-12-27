import { evaluateRuntimeConfiguration } from "@/lib/server/runtime";
import { getDeploymentMetadata } from "@/lib/server/deployment";
import { requirePlatformPagePermission } from "@/lib/permissions/require-platform-page-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PageShell, SectionCard } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

export const dynamic = "force-dynamic";

export default async function DashboardRuntimePage() {
  await requirePlatformPagePermission(PERMISSIONS.USERS_MANAGE);

  const runtime = evaluateRuntimeConfiguration();
  const deployment = getDeploymentMetadata();

  return (
    <PageShell>
      <ListPagePattern
        eyebrow="System"
        title="Runtime & Deployment"
        description="Deployment-Konfiguration, Umgebungsvariablen und Systemstatus auf einen Blick."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Runtime" },
        ]}
      >
      <SectionCard title="Deployment" description="Aktive Konfiguration und Build-Informationen">
        <dl className="space-y-3 text-sm">
          <div className="grid min-w-0 gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4 border-b border-[var(--border)] pb-3">
            <dt className="font-medium text-[var(--text-2)]">Environment</dt>
            <dd className="font-semibold text-[var(--foreground)]">{deployment.environment}</dd>
          </div>
          <div className="grid min-w-0 gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4 border-b border-[var(--border)] pb-3">
            <dt className="font-medium text-[var(--text-2)]">Vercel Env</dt>
            <dd className="min-w-0 font-mono text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">{deployment.vercelEnv ?? "not set"}</dd>
          </div>
          <div className="grid min-w-0 gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4 border-b border-[var(--border)] pb-3">
            <dt className="font-medium text-[var(--text-2)]">Commit</dt>
            <dd className="min-w-0 font-mono text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">{deployment.commitSha ?? "not available"}</dd>
          </div>
          <div className="grid min-w-0 gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
            <dt className="font-medium text-[var(--text-2)]">Deployment ID</dt>
            <dd className="min-w-0 font-mono text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">{deployment.deploymentId ?? "not available"}</dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard title="Runtime Status" description="Systemgesundheit und Konfigurationsstatus">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={
              runtime.ok
                ? "inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700"
                : "inline-flex rounded-full border border-red-200 bg-red-50 px-3 py-1 text-sm font-semibold text-red-700"
            }
          >
            {runtime.ok ? "Healthy" : "Action required"}
          </div>
          <span className="text-sm text-[var(--muted)]">
            {runtime.ok
              ? "Alle Systemkonfigurationen sind valide."
              : "Konfigurationsfehler erkannt — Details in den Server-Logs."}
          </span>
        </div>
      </SectionCard>
      </ListPagePattern>
    </PageShell>
  );
}
