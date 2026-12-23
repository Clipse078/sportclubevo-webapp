"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { matchesAssignment, matchesText } from "@/lib/admin/review";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { PeopleAccessDenseUserRow } from "@/components/admin/users/PeopleAccessDenseUserRow";
import { SceEmptyState } from "@/components/sce/feedback/SceEmptyState";
import {
  SceDenseGridHeader,
  SceDenseGridHeaderCell,
  SceDenseResultCount,
  SceDenseSurface,
  SceDenseToolbar,
  SceEntityIdentity,
} from "@/components/sce/dense";
import { SceSearchField } from "@/components/sce/forms/SceSearchField";
import SceToolbarSelect from "@/components/ui/SceToolbarSelect";
import PeopleAccessInlineCreateCard from "@/components/admin/users/people-access/PeopleAccessInlineCreateCard";
import VlBulkInvitationWorkspace from "@/components/admin/users/vl-onboarding/VlBulkInvitationWorkspace";
import PersonAccessInlineOverview from "@/components/admin/users/people-access/PersonAccessInlineOverview";
import PeopleAccessStatusSummary from "@/components/admin/users/people-access/PeopleAccessStatusSummary";
import { buildPersonDetailZugriffHref } from "@/lib/admin/users/person-quick-view-config";
import type { WizardRoleOption } from "@/components/admin/users/people-access/PeopleAccessWizard";
import type { PermissionMatrixModuleGroup } from "@/components/admin/roles/NavAlignedPermissionEditor";
import { userHasPrivilegedRole } from "@/lib/admin/people-access/privileged-utils";
import { SCE_PEOPLE_ACCESS_DENSE_GRID } from "@/lib/design-system/sce-dense-ui-foundation";
import { SCE_DENSE_META_TEXT_CLASS } from "@/lib/design-system/sce-dense-ui-micro-ux";
import { SCE_DENSE_TOOLBAR_RESPONSIVE_GRID_CLASS } from "@/lib/design-system/sce-responsive-accessibility-micro-ux";
import type { TenantUserItem, TenantPersonWithoutUser } from "@/lib/users/queries";
import { canShowImpersonateTenantUserAction } from "@/lib/admin/users/tenant-impersonation-eligibility";

export type PeopleAccessWizardConfig = {
  availableRoles: WizardRoleOption[];
  availableOrgUnits: { id: string; name: string }[];
  permissionModuleGroups: PermissionMatrixModuleGroup[];
  clubAdminRoleKey: string;
  privilegedRoleIds: string[];
};

type Props = {
  initialUsers: TenantUserItem[];
  personsWithoutUser: TenantPersonWithoutUser[];
  currentUserId: string;
  /** Real authenticated actor (defaults to currentUserId when omitted). */
  actorUserId?: string;
  canImpersonateTenant?: boolean;
  canInvite: boolean;
  allowRecovery?: boolean;
  canManagePeople?: boolean;
  canManage?: boolean;
  canGlobalDelete?: boolean;
  wizardConfig?: PeopleAccessWizardConfig;
  vlOnboardingEnabled?: boolean;
};

const PAGE_SIZE = 50;

type StatusFilter = "all" | "active" | "deactivated" | "pending" | "not_invited" | "privileged";

function getAccessStatusLabel(
  user: TenantUserItem,
): { label: string; tone: "success" | "warning" | "muted" } {
  const isEffectivelyActive = user.membershipIsActive && user.userIsActive;
  if (user.pendingInvitation) {
    return { label: "Einladung ausstehend", tone: "warning" };
  }
  if (isEffectivelyActive) {
    return { label: "Aktiv", tone: "success" };
  }
  return { label: "Deaktiviert", tone: "muted" };
}

export default function TenantUsersSearchableList({
  initialUsers,
  personsWithoutUser,
  currentUserId,
  actorUserId = currentUserId,
  canImpersonateTenant = false,
  canInvite,
  allowRecovery = false,
  canManagePeople = false,
  canManage = false,
  canGlobalDelete = false,
  wizardConfig,
  vlOnboardingEnabled = false,
}: Props) {
  const router = useRouter();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [scopeQuery, setScopeQuery] = useState("");
  const [createExpanded, setCreateExpanded] = useState(false);
  const [wizardPersonId, setWizardPersonId] = useState("");
  const [wizardEmail, setWizardEmail] = useState("");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const privilegedRoleIds = useMemo(
    () => wizardConfig?.privilegedRoleIds ?? [],
    [wizardConfig?.privilegedRoleIds],
  );

  const uniqueRoles = useMemo(() => {
    const seen = new Map<string, string>();
    for (const u of initialUsers) {
      for (const r of u.roles) {
        if (!seen.has(r.id)) seen.set(r.id, r.name);
      }
      for (const s of u.scopedRoles ?? []) {
        if (!seen.has(s.id)) seen.set(s.id, s.name);
      }
    }
    return Array.from(seen.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
  }, [initialUsers]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scopeQ = scopeQuery.trim().toLowerCase();
    return initialUsers.filter((u) => {
      const isEffectivelyActive = u.membershipIsActive && u.userIsActive;
      const allRoleIds = [...u.roles.map((r) => r.id), ...(u.scopedRoles?.map((s) => s.id) ?? [])];
      const isPrivileged = userHasPrivilegedRole(allRoleIds, privilegedRoleIds);

      if (statusFilter === "active" && (!isEffectivelyActive || u.pendingInvitation)) return false;
      if (statusFilter === "deactivated" && (isEffectivelyActive || u.pendingInvitation)) return false;
      if (statusFilter === "pending" && !u.pendingInvitation) return false;
      if (statusFilter === "not_invited") return false;
      if (statusFilter === "privileged" && !isPrivileged) return false;

      if (!matchesAssignment(u, roleFilter, scopeQ)) return false;
      if (!q) return true;
      return matchesText([u.name, u.email, ...u.roles.map(r => r.name),
        ...(u.scopedRoles ?? []).map(s => s.name + " " + s.orgUnitName)].join(" "), q);
    });
  }, [initialUsers, query, statusFilter, roleFilter, scopeQuery, privilegedRoleIds]);

  const filteredPersons = useMemo(() => {
    if (roleFilter !== "all" || scopeQuery.trim()) return [];
    if (statusFilter !== "all" && statusFilter !== "not_invited") return [];
    const q = query.trim().toLowerCase();
    return personsWithoutUser.filter((p) => {
      if (q) {
        const matches =
          matchesText(p.name + " " + (p.email ?? ""), q);
        if (!matches) return false;
      }
      return true;
    });
  }, [personsWithoutUser, query, statusFilter, roleFilter, scopeQuery]);

  const activeCount = initialUsers.filter((u) => u.membershipIsActive && u.userIsActive && !u.pendingInvitation).length;
  const pendingCount = initialUsers.filter((u) => u.pendingInvitation).length;
  const inactiveCount = initialUsers.filter(
    (u) => !(u.membershipIsActive && u.userIsActive) && !u.pendingInvitation,
  ).length;
  const noAccountCount = personsWithoutUser.length;
  const privilegedCount = initialUsers.filter((u) =>
    userHasPrivilegedRole(
      [...u.roles.map((r) => r.id), ...(u.scopedRoles?.map((s) => s.id) ?? [])],
      privilegedRoleIds,
    ),
  ).length;

  const isFiltered =
    query.trim() !== "" ||
    statusFilter !== "active" ||
    roleFilter !== "all" ||
    scopeQuery.trim() !== "";
  const totalShown = filteredUsers.length + filteredPersons.length;
  const grandTotal = initialUsers.length + personsWithoutUser.length;

  function openWizardForPerson(personId?: string, email?: string) {
    setWizardPersonId(personId ?? "");
    setWizardEmail(email ?? "");
    setCreateExpanded(true);
    setExpandedUserId(null);
  }

  function toggleExpandedUser(user: TenantUserItem) {
    setExpandedUserId((prev) => (prev === user.userId ? null : user.userId));
    setCreateExpanded(false);
  }

  return (
    <div className="space-y-4">
      <PeopleAccessStatusSummary
        activeCount={activeCount}
        pendingCount={pendingCount}
        inactiveCount={inactiveCount}
        noAccountCount={noAccountCount}
        privilegedCount={privilegedCount}
        showPrivileged={privilegedRoleIds.length > 0}
        statusFilter={statusFilter}
        onStatusFilter={(value) => { setLimit(PAGE_SIZE); setStatusFilter(value); }}
      />

      {wizardConfig && canInvite ? (
        <PeopleAccessInlineCreateCard
          expanded={createExpanded}
          onExpandedChange={setCreateExpanded}
          availableRoles={wizardConfig.availableRoles}
          availableOrgUnits={wizardConfig.availableOrgUnits}
          permissionModuleGroups={wizardConfig.permissionModuleGroups}
          clubAdminRoleKey={wizardConfig.clubAdminRoleKey}
          privilegedRoleIds={wizardConfig.privilegedRoleIds}
          initialPersonId={wizardPersonId}
          initialEmail={wizardEmail}
          onComplete={(userId) => {
            if (userId) {
              router.push(`/dashboard/admin/users/${userId}`);
            }
            router.refresh();
          }}
          vlOnboardingEnabled={vlOnboardingEnabled}
          canInvite={canInvite}
        />
      ) : null}

      {vlOnboardingEnabled && canInvite ? <VlBulkInvitationWorkspace canInvite={canInvite} /> : null}

      <SceDenseSurface feedbackSurfaceId="people-access-list" aria-label="Personenliste">
        <SceDenseToolbar
          footer={
            (isFiltered || statusFilter !== "all") ? <SceDenseResultCount shown={totalShown} total={grandTotal} label="Einträge" /> : undefined
          }
        >
          <div
            className={cn(
              SCE_DENSE_TOOLBAR_RESPONSIVE_GRID_CLASS,
              "lg:grid-cols-[minmax(12rem,1fr)_minmax(7.5rem,auto)_minmax(7.5rem,auto)_minmax(8rem,auto)_auto]",
            )}
          >
            <SceSearchField
              value={query}
              onChange={(value) => { setLimit(PAGE_SIZE); setQuery(value); }}
              placeholder="Name, E-Mail oder Rolle suchen…"
              ariaLabel="Personen suchen"
              testId="people-access-search"
              className="min-h-11"
              shellClassName="sm:col-span-2 md:col-span-1 lg:col-span-1"
            />

            <SceToolbarSelect
              value={statusFilter}
              onChange={(e) => { setLimit(PAGE_SIZE); setStatusFilter(e.target.value as StatusFilter); }}
              className="min-h-11 max-w-full lg:w-auto"
              aria-label="Status filtern"
            >
              <option value="all">Alle Status</option>
              <option value="active">Aktiv ({activeCount})</option>
              <option value="pending">Einladung ausstehend ({pendingCount})</option>
              <option value="deactivated">Deaktiviert ({inactiveCount})</option>
              <option value="not_invited">Nicht eingeladen ({noAccountCount})</option>
              {privilegedRoleIds.length > 0 ? (
                <option value="privileged">Privilegiert ({privilegedCount})</option>
              ) : null}
            </SceToolbarSelect>

            {initialUsers.length > 0 ? (
              <SceToolbarSelect
                value={roleFilter}
                onChange={(e) => { setLimit(PAGE_SIZE); setRoleFilter(e.target.value); }}
                className="min-h-11 max-w-full lg:w-auto"
                aria-label="Rolle filtern"
              >
                <option value="all">Alle Rollen</option>
                <option value="none">Ohne Rollenzuweisung</option>
                {uniqueRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </SceToolbarSelect>
            ) : null}

            <input
              type="search"
              placeholder="Alle Bereiche"
              value={scopeQuery}
              onChange={(e) => { setLimit(PAGE_SIZE); setScopeQuery(e.target.value); }}
              className="fca-input min-h-11 w-full min-w-0 text-sm lg:w-auto"
              aria-label="Bereich filtern"
            />

            {canInvite && wizardConfig ? (
              <Button
                type="button"
                onClick={() => openWizardForPerson()}
                className="min-h-11 w-full sm:col-span-2 md:col-span-3 lg:col-span-1 lg:w-auto"
                data-sce-action-hierarchy="PRIMARY"
                data-testid="people-access-add-person"
              >
                <UserPlus className="mr-1.5 h-4 w-4 shrink-0" aria-hidden />
                Person hinzufügen
              </Button>
            ) : null}
          </div>
        </SceDenseToolbar>

        {grandTotal === 0 ? (
          <SceEmptyState
            variant="FIRST_USE"
            layout="compact-stacked"
            contained
            icon={<ProductDomainSceIcon name="people" size={24} />}
            title="Noch keine Personen mit Zugang"
            description="Füge die erste Person hinzu, um Zugang zu SportClubEvo zu vergeben."
            primaryAction={
              canInvite && wizardConfig ? (
                <Button type="button" onClick={() => openWizardForPerson()} data-sce-action-hierarchy="PRIMARY">
                  <UserPlus className="mr-1.5 h-4 w-4 shrink-0" aria-hidden />
                  Person hinzufügen
                </Button>
              ) : undefined
            }
            data-testid="people-access-empty-first-use"
          />
        ) : totalShown === 0 ? (
          <SceEmptyState
            variant="FILTERED_NO_RESULTS"
            layout="compact-stacked"
            contained
            title="Keine Personen gefunden"
            description="Für die aktuellen Such- oder Filterkriterien wurden keine Personen gefunden."
            primaryAction={
              isFiltered ? (
                <button
                  type="button"
                  onClick={() => {
                    setLimit(PAGE_SIZE);
                    setQuery("");
                    setStatusFilter("active");
                    setRoleFilter("all");
                    setScopeQuery("");
                  }}
                  className="fca-button-secondary text-sm"
                  data-testid="people-access-reset-filters"
                >
                  Filter zurücksetzen
                </button>
              ) : undefined
            }
            data-testid="people-access-empty-filtered"
          />
        ) : (
          <div role="table" aria-label="Personen und Zugänge" className="bg-[var(--surface)]">
            <SceDenseGridHeader gridClassName={SCE_PEOPLE_ACCESS_DENSE_GRID}>
              <SceDenseGridHeaderCell>Person</SceDenseGridHeaderCell>
              <SceDenseGridHeaderCell>Rollen</SceDenseGridHeaderCell>
              <SceDenseGridHeaderCell>Bereich</SceDenseGridHeaderCell>
              <SceDenseGridHeaderCell>Zugriff</SceDenseGridHeaderCell>
              <SceDenseGridHeaderCell>Status</SceDenseGridHeaderCell>
              <SceDenseGridHeaderCell align="end">Letzte Aktivität</SceDenseGridHeaderCell>
              <SceDenseGridHeaderCell align="end">
                <span className="sr-only">Aktionen</span>
              </SceDenseGridHeaderCell>
            </SceDenseGridHeader>

            {filteredUsers.slice(0, limit).map((user) => {
              const isCurrentUser = user.userId === currentUserId;
              const canImpersonateTarget = canShowImpersonateTenantUserAction({
                actorCanImpersonate: canImpersonateTenant,
                actorUserId,
                targetUserId: user.userId,
                pendingInvitation: user.pendingInvitation,
                membershipIsActive: user.membershipIsActive,
                userIsActive: user.userIsActive,
                isPlatformSystemIdentity: user.isPlatformSystemIdentity,
              });
              const status = getAccessStatusLabel(user);
              const expanded = expandedUserId === user.userId;

              return (
                <div key={user.userId} data-testid={`people-access-user-block-${user.userId}`}>
                  <PeopleAccessDenseUserRow
                    user={user}
                    isCurrentUser={isCurrentUser}
                    status={status}
                    expanded={expanded}
                    onToggleExpand={() => toggleExpandedUser(user)}
                    actorUserId={actorUserId}
                    canImpersonateTarget={canImpersonateTarget}
                    canManage={canManage}
                    canGlobalDelete={canGlobalDelete}
                    onEditAccess={(userId) => router.push(buildPersonDetailZugriffHref(userId))}
                  />
                  {expanded ? (
                    <PersonAccessInlineOverview
                      canManagePeople={canManagePeople}
                      canRequestReset={allowRecovery && canManage && !!wizardConfig && actorUserId === currentUserId &&
                        !userHasPrivilegedRole([...user.roles, ...(user.scopedRoles ?? [])].map(role => role.id), privilegedRoleIds)}
                      user={user}
                      currentUserId={currentUserId}
                      actorUserId={actorUserId}
                      canImpersonateTenant={canImpersonateTenant}
                      canManage={canManage}
                      canInvite={canInvite}
                      permissionModuleGroups={wizardConfig?.permissionModuleGroups ?? []}
                      onEditAccess={(userId) => router.push(buildPersonDetailZugriffHref(userId))}
                    />
                  ) : null}
                </div>
              );
            })}

            {filteredPersons.slice(0, Math.max(0, limit - filteredUsers.length)).map((person) => (
              <div
                key={person.personId}
                className={cn(
                  "flex flex-col gap-3 border-b border-[var(--border)] bg-[var(--surface-2)]/30 px-4 py-3 md:grid md:items-center md:gap-3 md:px-5 md:py-3.5",
                  SCE_PEOPLE_ACCESS_DENSE_GRID,
                )}
                data-testid={`people-access-person-row-${person.personId}`}
              >
                <SceEntityIdentity
                  primary={canManagePeople ? (
                    <Link className="hover:underline" href={`/dashboard/persons/${encodeURIComponent(person.personId)}/edit`}>
                      {person.name}
                    </Link>
                  ) : person.name}
                  secondary={canManagePeople ? <span className="flex flex-wrap items-center gap-2">
                    {person.email ?? "Keine E-Mail"}
                    <Link className="text-[var(--sce-primary)] hover:underline" href={`/dashboard/persons/${encodeURIComponent(person.personId)}/edit`}>
                      {person.email ? "Kontakt bearbeiten" : "E-Mail ergänzen"}
                    </Link>
                  </span> : person.email ?? "Keine E-Mail"}
                  leading={<AdminAvatar name={person.name} imageSrc={person.imageUrl} size="sm" />}
                />
                <div className={`hidden md:block ${SCE_DENSE_META_TEXT_CLASS}`}>—</div>
                <div className={`hidden md:block ${SCE_DENSE_META_TEXT_CLASS}`}>—</div>
                <div className={`hidden md:block ${SCE_DENSE_META_TEXT_CLASS}`}>Kein Zugriff</div>
                <div className="hidden md:block">
                  <AdminStatusPill label="Nicht eingeladen" tone="muted" />
                </div>
                <div className={`hidden md:block ${SCE_DENSE_META_TEXT_CLASS}`}>—</div>
                <div className="flex justify-end md:justify-end">
                  {canInvite && wizardConfig ? (
                    <button
                      type="button"
                      onClick={() => openWizardForPerson(person.personId, person.email ?? undefined)}
                      className="text-xs font-medium text-[var(--blue,#2563EB)] hover:underline"
                    >
                      Zugang einrichten
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
        {totalShown > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-[var(--border)] p-3 text-sm">
            <span role="status">{Math.min(limit, totalShown)} von {totalShown} angezeigt</span>
            {limit < totalShown && (
              <button
                type="button"
                className="min-h-11 rounded-xl border border-[var(--border)] px-4 font-semibold hover:bg-[var(--surface)]"
                onClick={() => setLimit((count) => count + PAGE_SIZE)}
              >
                Weitere anzeigen
              </button>
            )}
          </div>
        )}
      </SceDenseSurface>

    </div>
  );
}
