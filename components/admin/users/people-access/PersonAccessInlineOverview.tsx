"use client";

import { AccountHelp } from "./AccountHelp";
import { buildPersonDetailTabHref } from "@/lib/admin/users/person-detail-workspace-config";
import Link from "next/link";
import { useOverrideReview } from "./useOverrideReview";
import { useRolePreview } from "./useRolePreview";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import ImpersonateButton from "@/components/admin/users/ImpersonateButton";
import { PersonAccessQuickViewBody } from "@/components/admin/users/people-access/PersonAccessDrawer";
import SceContextTabsBoundary from "@/components/sce/context-tabs/SceContextTabsBoundary";
import SceClubDevelopmentSectionShell from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import type { PermissionMatrixModuleGroup } from "@/components/admin/roles/NavAlignedPermissionEditor";
import { resolvePeopleAccessAccountStatus } from "@/lib/admin/people-access/people-access-account-status";
import { groupRoleChipsForDisplay } from "@/lib/admin/people-access/role-display";
import { buildVereinsentwicklungAccessRows } from "@/lib/admin/people-access/vereinsentwicklung-access-presentation";
import {
  buildPersonDetailAdminHref,
  buildPersonDetailZugriffHref,
  buildPersonQuickViewTabNavigationConfig,
} from "@/lib/admin/users/person-quick-view-config";
import { canShowImpersonateTenantUserAction } from "@/lib/admin/users/tenant-impersonation-eligibility";
import type { TenantUserItem } from "@/lib/users/queries";

const QUICK_VIEW_TAB_PREFIX = "person-quick-view-tab";
const quickViewTabConfig = buildPersonQuickViewTabNavigationConfig();

type Props = {
  user: TenantUserItem;
  currentUserId: string;
  actorUserId?: string;
  canImpersonateTenant?: boolean;
  canManagePeople?: boolean;
  canRequestReset?: boolean;
  canManage: boolean;
  canInvite: boolean;
  permissionModuleGroups?: PermissionMatrixModuleGroup[];
  onEditAccess: (userId: string) => void;
};

export default function PersonAccessInlineOverview({
  user,
  currentUserId,
  actorUserId = currentUserId,
  canImpersonateTenant = false,
  canManagePeople = false,
  canRequestReset = false,
  canManage,
  canInvite,
  permissionModuleGroups = [],
  onEditAccess,
}: Props) {
  const preview = useRolePreview(user);
  const { summaryGroups, permissionKeys, roleNamesByKey } = preview;
  const review = useOverrideReview(canManage ? user.userId : undefined);

  const accountStatus = resolvePeopleAccessAccountStatus(user);
  const isSelf = user.userId === currentUserId;
  const roleChips = groupRoleChipsForDisplay(user.roles);
  const scopeLabels = user.scopedRoles?.map((s) => `${s.name} · ${s.orgUnitName}`) ?? [];
  const vlRows = buildVereinsentwicklungAccessRows(new Set(permissionKeys));

  const canImpersonateTarget = canShowImpersonateTenantUserAction({
    actorCanImpersonate: canImpersonateTenant,
    actorUserId,
    targetUserId: user.userId,
    pendingInvitation: user.pendingInvitation,
    membershipIsActive: user.membershipIsActive,
    userIsActive: user.userIsActive,
    isPlatformSystemIdentity: user.isPlatformSystemIdentity,
  });

  return (
    <div
      className="border-b border-[var(--border)] bg-white px-4 py-4 md:px-5"
      data-testid={`people-access-inline-overview-${user.userId}`}
      data-sce-people-access-flow="inline-expand"
    >
      <SceClubDevelopmentSectionShell title="Konto und Zugriffsrechte">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <AdminStatusPill label={accountStatus.label} tone={accountStatus.tone} />
          {!accountStatus.loginActive ? (
            <span className="text-xs text-[var(--muted)]">Der Kontostatus und die Rollen bestimmen den Zugriff.</span>
          ) : null}
          {user.linkedPersonName ? (
            <span className="text-xs text-[var(--muted)]">Person: {user.linkedPersonName}</span>
          ) : null}
        </div>

        {!user.isPlatformSystemIdentity && (canManage || canManagePeople || isSelf) && (
          <AccountHelp targetId={canManage && !isSelf && actorUserId === currentUserId ? user.userId : undefined} key={user.userId + user.email} email={user.email} self={isSelf && actorUserId === currentUserId}
            active={user.userIsActive && user.membershipIsActive} pending={!!user.pendingInvitation}
            canRequest={canRequestReset && !isSelf}
            contactId={canManagePeople ? user.linkedPersonId : null} />
        )}
        <nav
          className="mb-4 flex flex-wrap items-center gap-2"
          aria-label="Person Aktionen"
        >
          {canManage && !user.isPlatformSystemIdentity ? (
            <>
              <Link className="fca-button-primary text-sm" href={buildPersonDetailTabHref({ userId: user.userId, tab: "rollen-funktionen" })}>Vereinsrollen</Link>
              <Link className="fca-button-secondary text-sm" href={buildPersonDetailTabHref({ userId: user.userId, tab: "bereiche" })}>Bereiche</Link>
              <Link
                href={buildPersonDetailZugriffHref(user.userId)}
                className="fca-button-secondary text-sm"
                data-testid="person-inline-edit-access"
                onClick={() => onEditAccess(user.userId)}
              >
                Zugriff bearbeiten
              </Link>
              <Link
                href={buildPersonDetailAdminHref(user.userId)}
                className="fca-button-secondary text-sm"
                data-testid="person-inline-detail"
              >
                Detailseite
              </Link>
            </>
          ) : null}
          {canImpersonateTarget ? (
            <ImpersonateButton userId={user.userId} variant="person-detail" />
          ) : null}
        </nav>
        <details className="mb-3">
          <summary className="cursor-pointer py-2 text-sm font-medium">Vereinsentwicklung &amp; Sitzungen · Zugriff prüfen</summary>
        <div className="mb-4 rounded-lg border border-[var(--border)]/80 bg-[var(--surface-2)]/40 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Vereinsentwicklung & Sitzungen
          </p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {vlRows.map((row) => (
              <li key={row.navLabel} className="flex justify-between gap-3">
                <span>{row.navLabel}</span>
                <span className="text-right text-[var(--muted)]">
                  {row.state === "deny" ? "Kein Zugriff" : row.detail}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Modulberechtigungen steuern Menüs und Bearbeitung. Einzelne Inhalte (z. B. Sitzungen)
            können zusätzlich über Sichtbarkeitsregeln eingeschränkt sein — ohne Titel oder Anzahl
            preiszugeben.
          </p>
        </div>

        </details>
        <SceContextTabsBoundary
          config={quickViewTabConfig}
          tabStateMode="local"
          ariaLabel="Person Schnellansicht"
          testId="person-quick-view-nav"
          idPrefix={QUICK_VIEW_TAB_PREFIX}
        >
          <PersonAccessQuickViewBody
            user={user}
            isSelf={isSelf}
            status={{
              label: accountStatus.label,
              tone: accountStatus.tone,
            }}
            roleChips={roleChips}
            scopeLabels={scopeLabels}
            canInvite={canInvite}
            canManage={canManage && !isSelf && review.ready && preview.ready}
            permissionModuleGroups={permissionModuleGroups}
            summaryGroups={summaryGroups}
            permissionKeys={permissionKeys}
            roleNamesByKey={roleNamesByKey}
            overrideDraft={review.draft}
            overrideSaving={review.saving}
            overrideError={preview.error ?? review.error}
            reloadOverrides={preview.error ? preview.retry : review.retry}
            onOverrideDraftChange={next => void review.save(next)}
            onResetOverrides={() => void review.save({})}
            profileHeaderMode="compact"
          />
        </SceContextTabsBoundary>


      </SceClubDevelopmentSectionShell>
    </div>
  );
}