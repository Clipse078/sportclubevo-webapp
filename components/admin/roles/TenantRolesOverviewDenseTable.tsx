"use client";

import { useState } from "react";
import { ReviewBar } from "@/components/admin/shared/AdminReview";
import { matchesText } from "@/lib/admin/review";
import SceToolbarSelect from "@/components/ui/SceToolbarSelect";
import Link from "next/link";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { ArrowRight, KeyRound } from "lucide-react";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import ProtectedRoleBadge from "@/components/admin/roles/ProtectedRoleBadge";
import RoleScopeBadge from "@/components/admin/roles/RoleScopeBadge";
import {
  SceDataTable,
  SceDataTableBody,
  SceDataTableCell,
  SceDataTableHead,
  SceDataTableHeaderCell,
  SceDataTableRow,
  SceDenseList,
  SceDenseListRow,
  SceDenseSurface,
  SceEntityIdentity,
} from "@/components/sce/dense";
import { SceActionLink } from "@/components/sce/actions/SceActionLink";
import { SCE_DENSE_META_TEXT_CLASS } from "@/lib/design-system/sce-dense-ui-micro-ux";
import { SCE_DENSE_TABLE_PAGE_CONTAINMENT_CLASS } from "@/lib/design-system/sce-density-border-micro-ux";

export type TenantRoleOverviewRow = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isArchived: boolean;
  userCount: number;
  permissionCount: number;
  updatedAt: Date;
};

const lastChangeDate = new Intl.DateTimeFormat("de-CH", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Zurich",
});

function RoleChangeDate({ value }: { value: Date }) {
  const date = new Date(value);
  return <time dateTime={date.toISOString()}>{lastChangeDate.format(date)}</time>;
}

type Props = {
  roles: TenantRoleOverviewRow[];
};

export default function TenantRolesOverviewDenseTable({ roles }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [order, setOrder] = useState("default");
  const active = roles.filter(role => !role.isArchived);
  const groups: Record<string, TenantRoleOverviewRow[]> = {
    all: roles, active, archived: roles.filter(role => role.isArchived),
    empty: active.filter(role => !role.userCount), protected: active.filter(role => role.isSystem),
  };
  const results = groups[filter].filter(role => matchesText(role.name + " " + (role.description ?? ""), query));
  if (order === "people") results.sort((a,b) => b.userCount - a.userCount);
  if (order === "rights") results.sort((a,b) => b.permissionCount - a.permissionCount);
  if (order === "recent") results.sort((a,b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  return (
    <>
    <ReviewBar label="Rolle oder Beschreibung suchen" query={query} setQuery={setQuery}
      filter={filter} defaultFilter="active" setFilter={setFilter} count={results.length} options={[
        ["all", "Alle Rollen", roles.length], ["active", "Aktiv", active.length],
        ["empty", "Aktiv ohne Zuweisungen", groups.empty.length],
        ["protected", "Geschützt", groups.protected.length], ["archived", "Archiviert", groups.archived.length],
      ]}>
      <SceToolbarSelect aria-label="Rollen sortieren" value={order} onChange={e => setOrder(e.target.value)}>
        <option value="default">Standardreihenfolge</option>
        <option value="people">Meiste Zuweisungen</option>
        <option value="rights">Meiste Rechte</option>
        <option value="recent">Zuletzt geändert</option>
      </SceToolbarSelect>
    </ReviewBar>
    {results.length === 0 && <p role="status" className="rounded-xl border border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">Keine Rollen für diese Auswahl.</p>}
    {results.length > 0 && <SceDenseSurface
      feedbackSurfaceId="roles-overview-list"
      aria-label="Rollenliste"
      data-testid="roles-dense-surface"
      className={SCE_DENSE_TABLE_PAGE_CONTAINMENT_CLASS}
    >
      <div className="hidden lg:block">
        <SceDataTable aria-label="Rollen">
          <SceDataTableHead>
            <tr>
              <SceDataTableHeaderCell>Rolle</SceDataTableHeaderCell>
              <SceDataTableHeaderCell>Geltungsbereich</SceDataTableHeaderCell>
              <SceDataTableHeaderCell align="right">Zuweisungen</SceDataTableHeaderCell>
              <SceDataTableHeaderCell align="right">Rechte</SceDataTableHeaderCell>
              <SceDataTableHeaderCell>Status</SceDataTableHeaderCell>
              <SceDataTableHeaderCell>Zuletzt geändert</SceDataTableHeaderCell>
              <SceDataTableHeaderCell align="right">
                <span className="sr-only">Aktionen</span>
              </SceDataTableHeaderCell>
            </tr>
          </SceDataTableHead>
          <SceDataTableBody>
            {results.map((role) => (
              <SceDataTableRow key={role.id} className="group">
                <SceDataTableCell>
                  <SceEntityIdentity wrap
                    primary={role.name}
                    secondary={role.description ?? undefined}
                    className="min-w-36 max-w-sm gap-0"
                  />
                </SceDataTableCell>
                <SceDataTableCell>
                  <div className="flex flex-wrap gap-1.5">
                    <RoleScopeBadge scope="TENANT" />
                    {role.isSystem ? <ProtectedRoleBadge /> : null}
                  </div>
                </SceDataTableCell>
                <SceDataTableCell align="right">
                  <div className="flex items-center justify-end gap-1.5">
                    <ProductDomainSceIcon name="people" size={12} className="h-3.5 w-3.5 text-[var(--muted)]" />
                    <span className="font-semibold tabular-nums">{role.userCount}</span>
                  </div>
                </SceDataTableCell>
                <SceDataTableCell align="right">
                  <div className="flex items-center justify-end gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden />
                    <span className="font-semibold tabular-nums">{role.permissionCount}</span>
                  </div>
                </SceDataTableCell>
                <SceDataTableCell>
                  {role.isArchived ? (
                    <AdminStatusPill label="Archiviert" tone="muted" />
                  ) : (
                    <AdminStatusPill label="Aktiv" tone="success" />
                  )}
                </SceDataTableCell>
                <SceDataTableCell className={SCE_DENSE_META_TEXT_CLASS}><RoleChangeDate value={role.updatedAt} /></SceDataTableCell>
                <SceDataTableCell align="right">
                  <div data-sce-row-action="true">
                    <SceActionLink
                      href={`/dashboard/administration/roles/${role.id}`}
                      variant="link"
                      size="sm"
                      data-sce-action-hierarchy="TERTIARY_TEXT"
                      aria-label={`Details zu ${role.name}`}
                      className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-semibold"
                    >
                      Details<span className="sr-only"> für {role.name}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </SceActionLink>
                  </div>
                </SceDataTableCell>
              </SceDataTableRow>
            ))}
          </SceDataTableBody>
        </SceDataTable>
      </div>

      <SceDenseList aria-label="Rollen (Mobile)" className="lg:hidden">
        {results.map((role) => (
          <SceDenseListRow key={role.id} interactive className="flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-3">
              <Link
                href={`/dashboard/administration/roles/${role.id}`}
                className="flex min-h-11 min-w-0 flex-1 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
              >
                <SceEntityIdentity wrap primary={role.name} secondary={role.description ?? undefined} />
              </Link>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <RoleScopeBadge scope="TENANT" />
              {role.isSystem ? <ProtectedRoleBadge /> : null}
              {role.isArchived ? (
                <AdminStatusPill label="Archiviert" tone="muted" />
              ) : (
                <AdminStatusPill label="Aktiv" tone="success" />
              )}
            </div>
            <div className={`flex flex-wrap items-center gap-3 ${SCE_DENSE_META_TEXT_CLASS}`}>
              <span className="flex items-center gap-1">
                <ProductDomainSceIcon name="people" size={12} className="h-3.5 w-3.5 text-[var(--muted)]" />
                <strong className="font-semibold text-[var(--foreground)]">{role.userCount}</strong> Zuweisungen
              </span>
              <span className="flex items-center gap-1">
                <KeyRound className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden />
                <strong className="font-semibold text-[var(--foreground)]">{role.permissionCount}</strong> Rechte
              </span>
              <span>Geändert <RoleChangeDate value={role.updatedAt} /></span>
            </div>
          </SceDenseListRow>
        ))}
      </SceDenseList>
    </SceDenseSurface>}
    </>
  );
}
