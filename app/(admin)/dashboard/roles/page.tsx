import Link from "next/link";
import { ArrowRight, KeyRound } from "lucide-react";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import GovernanceWorkspaceTabs from "@/components/admin/roles/GovernanceWorkspaceTabs";
import { EmptyState, PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { KpiCard } from "@/components/admin/dashboard/KpiCard";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { requirePlatformPagePermission } from "@/lib/permissions/require-platform-page-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRolesWithCountsData, type RoleListItem } from "@/lib/roles/queries";

export default async function RolesPage() {
  await requirePlatformPagePermission(PERMISSIONS.USERS_MANAGE);
  const roles = await getRolesWithCountsData();

  const totalUsers = roles.reduce((sum: number, r: RoleListItem) => sum + r.userCount, 0);
  const totalPermissions = roles.reduce((sum: number, r: RoleListItem) => sum + r.permissionCount, 0);
  const rolesWithUsers = roles.filter((r: RoleListItem) => r.userCount > 0).length;

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Governance"
        title="Rollen"
        description="Alle Systemrollen im Überblick — Benutzer-Zuweisungen, Berechtigungen und Org-Einheiten auf einen Blick."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Rollen" },
        ]}
        contextTabs={<GovernanceWorkspaceTabs />}
        headerActions={
          <Link
            href="/dashboard/permissions"
            className="fca-button-secondary flex h-auto min-h-11 max-w-full items-center gap-2 whitespace-normal py-2"
          >
            <KeyRound className="h-4 w-4" />
            Berechtigungen
          </Link>
        }
      >
      {/* KPI Strip */}
      <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Rollen gesamt"
          value={String(roles.length)}
          subtext="Definierte Systemrollen"
          trend="neutral"
          icon={<ProductDomainSceIcon name="roles-access" size={20} />}
        />
        <KpiCard
          label="Rollen mit Benutzern"
          value={String(rolesWithUsers)}
          subtext="Aktiv vergeben"
          trend="neutral"
          icon={<ProductDomainSceIcon name="roles-access" size={20} />}
        />
        <KpiCard
          label="Benutzerzuweisungen"
          value={String(totalUsers)}
          subtext="Rollenzuweisungen gesamt"
          trend="neutral"
          icon={<ProductDomainSceIcon name="people" size={20} />}
        />
        <KpiCard
          label="Berechtigungen"
          value={String(totalPermissions)}
          subtext="Rollenberechtigungen gesamt"
          trend="neutral"
          icon={<ProductDomainSceIcon name="roles-access" size={20} />}
        />
      </div>

      {/* Roles Table */}
      <div className="sce-detail-section">
        <div className="sce-detail-section-header">
          <div className="min-w-0 flex-1">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.10em] text-[var(--muted)]">
              Systemrollen
            </p>
            <p className="text-sm font-semibold text-[var(--foreground)]">
              Alle Rollen
            </p>
          </div>
          <Link
            href="/dashboard/permissions"
            className="flex shrink-0 items-center gap-1.5 text-[0.75rem] font-medium text-[var(--blue)] transition-opacity hover:opacity-70"
          >
            Berechtigungen
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {roles.length === 0 ? (
          <div className="sce-detail-section-body">
            <EmptyState
              icon={<ProductDomainSceIcon name="roles-access" size={48} />}
              heading="Keine Rollen vorhanden"
              description="Rollen werden über das System-Setup konfiguriert und hier angezeigt."
            />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table aria-label="Rollen" className="w-full text-sm [overflow-wrap:anywhere]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                    <th scope="col" className="px-5 py-3 text-left text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      Rolle
                    </th>
                    <th scope="col" className="px-5 py-3 text-left text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      Beschreibung
                    </th>
                    <th scope="col" className="px-5 py-3 text-right text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      Benutzer
                    </th>
                    <th scope="col" className="px-5 py-3 text-right text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      Org-Einheiten
                    </th>
                    <th scope="col" className="px-5 py-3 text-right text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      Berechtigungen
                    </th>
                    <th scope="col" className="px-5 py-3 text-left text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3"><span className="sr-only">Aktionen</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {roles.map((role: RoleListItem) => (
                    <tr
                      key={role.id}
                      className="group transition-colors duration-100 hover:bg-[var(--surface-2)]"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--blue-light)]">
                            <ProductDomainSceIcon name="roles-access" size={16} className="h-4 w-4 text-[var(--blue)]" />
                          </div>
                          <div>
                            <p className="font-semibold text-[var(--foreground)]">
                              {role.name}
                            </p>
                            <p className="font-mono text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">
                              {role.key}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[280px] px-5 py-4">
                        {role.description ? (
                          <p className="min-w-0 [overflow-wrap:anywhere] text-[0.82rem] text-[var(--text-2)]">
                            {role.description}
                          </p>
                        ) : (
                          <span className="text-[0.82rem] text-[var(--muted)]">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <ProductDomainSceIcon name="people" size={12} className="h-3.5 w-3.5 text-[var(--muted)]" />
                          <span className="font-semibold tabular-nums text-[var(--foreground)]">
                            {role.userCount}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <ProductDomainSceIcon name="org-unit" size={12} className="h-3.5 w-3.5 text-[var(--muted)]" />
                          <span className="font-semibold tabular-nums text-[var(--foreground)]">
                            {role.orgUnitCount}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <KeyRound className="h-3.5 w-3.5 text-[var(--muted)]" />
                          <span className="font-semibold tabular-nums text-[var(--foreground)]">
                            {role.permissionCount}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          <AdminStatusPill label="Plattform" tone="default" />
                          {role.isSystem && <AdminStatusPill label="Geschützt" tone="warning" />}
                          {role.userCount > 0 ? (
                            <AdminStatusPill label="Aktiv" tone="success" />
                          ) : (
                            <AdminStatusPill label="Leer" tone="muted" />
                          )}
                          {role.canAccessVereinsleitung && (
                            <AdminStatusPill label="Vereinsleitung" tone="default" />
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`/dashboard/roles/${role.id}`}
                          className="inline-flex items-center gap-1 text-[0.78rem] font-medium text-[var(--blue)] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                        >
                          Details
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="space-y-3 p-4 md:hidden">
              {roles.map((role: RoleListItem) => (
                <Link
                  key={role.id}
                  href={`/dashboard/roles/${role.id}`}
                  className="group flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-xs)] transition-all duration-150 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-sm)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--blue-light)]">
                        <ProductDomainSceIcon name="roles-access" size={16} className="h-4.5 w-4.5 text-[var(--blue)]" />
                      </div>
                      <div>
                        <p className="font-semibold text-[var(--foreground)]">
                          {role.name}
                        </p>
                        <p className="font-mono text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">
                          {role.key}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[var(--muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                  </div>

                  {role.description && (
                    <p className="text-[0.82rem] text-[var(--text-2)] line-clamp-2">
                      {role.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-[0.78rem] text-[var(--text-2)]">
                    <span className="flex items-center gap-1">
                      <ProductDomainSceIcon name="people" size={12} className="h-3.5 w-3.5 text-[var(--muted)]" />
                      <strong className="font-semibold text-[var(--foreground)]">
                        {role.userCount}
                      </strong>{" "}
                      Benutzer
                    </span>
                    <span className="flex items-center gap-1">
                      <ProductDomainSceIcon name="org-unit" size={12} className="h-3.5 w-3.5 text-[var(--muted)]" />
                      <strong className="font-semibold text-[var(--foreground)]">
                        {role.orgUnitCount}
                      </strong>{" "}
                      Org-Einheiten
                    </span>
                    <span className="flex items-center gap-1">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--muted)]" />
                      <strong className="font-semibold text-[var(--foreground)]">
                        {role.permissionCount}
                      </strong>{" "}
                      Berechtigungen
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <AdminStatusPill label="Plattform" tone="default" />
                    {role.isSystem && <AdminStatusPill label="Geschützt" tone="warning" />}
                    {role.userCount > 0 ? (
                      <AdminStatusPill label="Aktiv" tone="success" />
                    ) : (
                      <AdminStatusPill label="Leer" tone="muted" />
                    )}
                    {role.canAccessVereinsleitung && (
                      <AdminStatusPill label="Vereinsleitung" tone="default" />
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
      </ListPagePattern>
    </PageShell>
  );
}
