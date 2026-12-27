import { MembershipCategoryPill } from "@/components/admin/persons/MembershipCategoryManager";
import { canUserAccessPersonInternalComments } from "@/lib/communication/person-internal-comment-access";
import { clubLabels } from "@/lib/people/directory-labels";
import { membershipDayForTenant, membershipPeriodOnDay } from "@/lib/people/membership-validation";
import { PersonFamilyContacts } from "@/components/admin/persons/PersonFamilyContacts";
import { nationalityLabel } from "@/lib/people/person-nationality";
import { normalizePersonGender } from "@/lib/people/person-gender";
import { membershipMediaDecision } from "@/app/(admin)/dashboard/mitglieder/media-status";
import { readPersonConsentMailStatus } from "@/lib/consent/person-mail-status";
import { PersonConsentMailStatus } from "@/components/admin/persons/PersonConsentMailStatus";
import {ConsentAuthorityReviewPanel} from "@/components/consent/ConsentAuthorityReviewPanel";
/**
 * PERSON-UX-01 — Canonical Person 360° Workspace.
 *
 * /dashboard/persons/[id] is the canonical Person Workspace. A Person is
 * the canonical human record across the entire club and may simultaneously be:
 * player · trainer/staff · management/board · volunteer/employee · member
 *
 * Security principle: "One canonical Person, separately authorized domains."
 * Generic people.view access does NOT grant access to medical, financial, or
 * private document data. Those require dedicated permissions (introduced in later slices).
 */

import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Phone, Calendar } from "lucide-react";
import { requirePermission } from "@/lib/permissions/require-permission";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  getPersonByIdForTenant,
  getPersonAssignments,
  getOrgUnitsForTenant,
  getTeamsForTenant,
  getActiveSeasonForTenant,
  getPersonSquadMemberships,
  getPersonTrainerMemberships,
  getPersonMemberships,
  getPersonAssessments,
  getPersonDocuments,
  getTenantActiveCriteria,
} from "@/lib/people/queries";
import { PersonInternalComments } from "@/components/admin/persons/PersonInternalComments";
import { getActiveTenant, requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { PageShell } from "@/components/ui/page";
import { DetailPagePattern } from "@/components/ui/patterns";
import { Badge } from "@/components/ui";
import { PersonSemanticPill } from "@/components/admin/persons/PersonPresentationPill";
import { normalizeOptionalPresentationLabel } from "@/lib/people/person-presentation-label";
import { MetadataCard } from "@/components/ui/MetadataCard";
import PersonHeaderPhotoAdmin from "@/components/admin/persons/PersonHeaderPhotoAdmin";
import PersonDetailTabs from "@/components/admin/persons/PersonDetailTabs";
import ContextRelatedTasksPanel from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanel";
import PersonDeleteButton from "@/components/admin/persons/PersonDeleteButton";
import { TENANT_ROLES_ASSIGN, TENANT_ROLES_VIEW, canSeeRoleMemberIdentities } from "@/lib/roles/access";
import { getTenantRoleAssignmentForUser, getTenantRolesOverview } from "@/lib/roles/tenant-queries";
import { getPersonFunctionLabel } from "@/lib/people/functions";
import { readAccessMatrixOperator } from "@/lib/permissions/access-matrix-operator";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { personDetailForViewer } from "@/lib/people/person-detail-projection";
import { withPersonRosterPlacements } from "@/lib/people/person-roster-placement";
import { resolvePersonDomainPermissions } from "@/lib/people/person-domain-auth";

type PageProps = { params: Promise<{ id: string }> };

function formatDate(date: Date): string {
  return date.toLocaleDateString("de-CH", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function calculateAge(dateOfBirth: Date): number {
  const today = new Date();
  let age = today.getFullYear() - dateOfBirth.getFullYear();
  const m = today.getMonth() - dateOfBirth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dateOfBirth.getDate())) age--;
  return age;
}

export default async function PersonDetailPage({ params }: PageProps) {
  const session = await requirePermission(PERMISSIONS.PEOPLE_VIEW);
  const tenantId = await requireActiveTenantId();
  const currentUserId = session.user.effectiveUserId ?? session.user.id;

  const { id } = await params;
  const [person, activeTenantContext] = await Promise.all([
    getPersonByIdForTenant(id, tenantId),
    getActiveTenant(),
  ]);
  if (!person) notFound();

  const [assignments, orgUnits, teams, activeSeason, rawSquadMemberships, trainerMemberships, personMemberships] =
    await Promise.all([
      getPersonAssignments(id, tenantId),
      getOrgUnitsForTenant(tenantId),
      getTeamsForTenant(tenantId),
      getActiveSeasonForTenant(tenantId),
      getPersonSquadMemberships(id, tenantId),
      getPersonTrainerMemberships(id, tenantId),
      getPersonMemberships(id, tenantId),
    ]);

  // Independent roster and sensitive-domain reads. Each retains its existing server authority.
  const [squadMemberships, domainPermissions] = await Promise.all([
    withPersonRosterPlacements(tenantId, id, activeSeason?.id, rawSquadMemberships),
    resolvePersonDomainPermissions(prisma, currentUserId, tenantId),
  ]);

  // PERSON-UX-05: Fetch assessment data only when viewer is authorized.
  const [personAssessments, tenantCriteria] = domainPermissions.canViewAssessments && tenantId
    ? await Promise.all([
        getPersonAssessments(id, tenantId),
        getTenantActiveCriteria(tenantId),
      ])
    : [[], []];

  // PERSON-UX-07: Fetch documents only when viewer holds people.private_documents.view.
  const personDocuments = domainPermissions.canViewPrivateDocuments && tenantId
    ? await getPersonDocuments(id, tenantId)
    : [];

  const [consentMailStatus, mediaStatus, federationIds] = await Promise.all([
    (async () => {
      // Match the existing media-decision access boundary, including inactive profiles.
      for (const permission of [PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.CONSENT_MEDIA_VIEW]) {
        if ((await resolveRequestAnyPermission([permission], tenantId)).kind !== "granted") return null;
      }
      return readPersonConsentMailStatus(prisma, tenantId, person.id);
    })(),
    membershipMediaDecision(person.id).catch(() => "Status nicht verfügbar"),
    domainPermissions.canViewContact ? prisma.personExternalIdentity.findMany({
      where: { tenantId, personId: person.id, source: { startsWith: "CLUBCORNER:" }, passNumber: { not: null } },
      select: { passNumber: true },
    }) : [],
  ]);
  const sfvNumbers = [...new Set(federationIds.map(row => row.passNumber?.trim()).filter(Boolean))];
  const nationality = nationalityLabel(person.nationality);
  const mediaLabel = mediaStatus === "Zugestimmt" ? "Ja"
    : mediaStatus === "Nicht zugestimmt" ? "Nein"
    : mediaStatus === "Widerrufen" ? "Nein (widerrufen)"
    : mediaStatus === "Keine eindeutige Antwort" ? "Offen"
    : mediaStatus === "Prüfung erforderlich" ? "In Prüfung"
    : "Unklar";
  const fullName = person.displayName || `${person.firstName} ${person.lastName}`;

  // Resolve permissions
  const resolver = createEffectivePermissionResolver(prisma);
  const { platform, tenant } = tenantId
    ? await resolver.getEffectivePermissions({ userId: currentUserId, tenantId })
    : { platform: [] as string[], tenant: [] as string[] };

  const allPerms = [...platform, ...tenant];
  const canViewAccount = canSeeRoleMemberIdentities(allPerms);
  const canOpenTeams = [PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TEAMS_MANAGE, PERMISSIONS.TEAMS_DELETE]
    .some(permission => allPerms.includes(permission));
  const canManage = allPerms.includes(PERMISSIONS.PEOPLE_MANAGE);
  const canDelete = allPerms.includes(PERMISSIONS.PEOPLE_DELETE);
  const commentTenant = currentUserId && await canUserAccessPersonInternalComments(tenantId,currentUserId) ? await getActiveTenant() : null;

  // domainPermissions already resolved above (alongside assessment fetch).

  // Use only current assignments and the already loaded club teams.
  const currentAssignments = assignments.filter(a =>
    a.status === "ACTIVE" && (!a.seasonId || a.seasonId === activeSeason?.id)
  );
  const currentPlayers = squadMemberships.filter(m =>
    m.teamSeason.season.isActive && ["ACTIVE", "INJURED", "ABSENT"].includes(m.status)
  );
  const currentTrainers = trainerMemberships.filter(m =>
    m.teamSeason.season.isActive && m.status === "ACTIVE"
  );
  const teamIds = new Set([
    ...currentPlayers.map(m => m.teamSeason.team.id),
    ...currentTrainers.map(m => m.teamSeason.team.id),
    ...currentAssignments.map(a => a.teamId),
  ]);
  // Positions belong to the tenant's roster entry, not the person or a global sport list.
  const positionsByTeam = new Map<string, Set<string>>();
  for (const { teamSeason, positionLabel, shirtNumber } of currentPlayers) {
    const position = normalizeOptionalPresentationLabel(positionLabel);
    if (!position && shirtNumber == null) continue;
    const positions = positionsByTeam.get(teamSeason.team.id) ?? new Set<string>();
    if (position) positions.add(position);
    if (shirtNumber != null) positions.add(`#${shirtNumber}`);
    positionsByTeam.set(teamSeason.team.id, positions);
  }
  const headerTeams = teams.filter(team => teamIds.has(team.id));
  const membershipDay = membershipDayForTenant(new Date(), activeTenantContext?.timezone);
  const club = (await clubLabels(tenantId, membershipDay, id)).get(id);
  const headerCapacities = [...new Set([
    ...(club?.functions ?? []),
    ...(club?.external.map(t=>t+" · Extern") ?? []),
    ...(currentPlayers.length || club?.player ? ["Spieler/in"] : []),
    ...currentTrainers.map(m => normalizeOptionalPresentationLabel(m.roleLabel) ?? "Trainer/in"),
    ...currentAssignments.filter(a => a.functionKey).map(a => getPersonFunctionLabel(a.functionKey)),
  ].map(label => normalizeOptionalPresentationLabel(label))
    .filter((label): label is string => Boolean(label)))];
  const missingTeam = person.isActive && !headerTeams.length && !club?.external.length && (club?.player || currentAssignments.some(a =>
    ["SPIELER", "TRAINER", "CO_TRAINER", "TORWARTTRAINER"].includes(a.functionKey ?? "")
  ));
  const currentMemberships = personMemberships.filter(m =>
    m.tenantId === tenantId && m.status === "ACTIVE" &&
    membershipPeriodOnDay(m, membershipDay) === "current"
  );
  const categories: Record<string, string> = {
    ACTIVE_MEMBER: "Aktivmitglied", PASSIVE_MEMBER: "Passivmitglied",
    HONORARY_MEMBER: "Ehrenmitglied", OTHER: "Sonstige Mitgliedschaft",
  };
  const membershipLabels = club?.memberships ?? [...new Set(currentMemberships.map(m => m.category?.name ?? categories[m.membershipType]).filter(Boolean))];
  const since = currentMemberships.flatMap(m => m.startsAt ? [m.startsAt.getUTCFullYear()] : []);
  const gender = normalizePersonGender(person.gender);

  // ── AccessRolesCard data — moved to Zugang tab ──────────────────────────────
  let accessRolesCard: {
    linkedUser: { id: string; email: string } | null;
    isActiveTenantMember: boolean;
    roles: { id: string; key: string; name: string; isSystem: boolean; isArchived: boolean; activeAssigneeCount: number }[];
    assignedRoleIds: string[];
    canAssign: boolean;
    canOpenAccessMatrix?: boolean;
    canonicalRoleKey?: string;
  } | null = null;

  if (!person.user && canViewAccount) {
    const canAssign = tenantId
      ? TENANT_ROLES_ASSIGN.some((key) => allPerms.includes(key))
      : false;
    accessRolesCard = {
      linkedUser: null,
      isActiveTenantMember: false,
      roles: [],
      assignedRoleIds: [],
      canAssign,
    };
  } else if (person.user && tenantId && canViewAccount) {
    const canView = TENANT_ROLES_VIEW.some((key) => allPerms.includes(key));
    const canAssign = TENANT_ROLES_ASSIGN.some((key) => allPerms.includes(key));
    if (canView) {
      const [roles, assignment] = await Promise.all([
        getTenantRolesOverview(tenantId),
        getTenantRoleAssignmentForUser(tenantId, person.user.id),
      ]);
      // Only expose the direct canonical editor link to the same live, unimpersonated operator
      // that can open the access matrix. Ordinary role managers retain their existing workflow.
      const actorId = session.user.actorUserId ?? session.user.id;
      const potentialMatrix = assignment?.isActiveMember && !session.user.isImpersonating &&
        actorId === currentUserId && actorId === session.user.id &&
        (allPerms.includes(PERMISSIONS.USERS_MANAGE) || allPerms.includes(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS));
      const activeTenant = potentialMatrix ? await getActiveTenant() : null;
      const canOpenAccessMatrix = !!activeTenant && activeTenant.id===tenantId &&
        !!await prisma.$transaction(tx=>readAccessMatrixOperator(tx,{
          tenantId,tenantKey:activeTenant.key,userId:actorId,
        }),{isolationLevel:"Serializable"}).catch(()=>null);
      accessRolesCard = {
        linkedUser: { id: person.user.id, email: person.user.email },
        isActiveTenantMember: assignment?.isActiveMember ?? false,
        roles: roles.map((r) => ({
          id: r.id,
          key: r.key,
          name: r.name,
          isSystem: r.isSystem,
          isArchived: r.isArchived,
          activeAssigneeCount: r.userCount,
        })),
        assignedRoleIds: assignment?.roleIds ?? [],
        canAssign,
        canOpenAccessMatrix,
        canonicalRoleKey: canOpenAccessMatrix && activeTenant ? getTenantClubAdminRoleKey(activeTenant.key) : undefined,
      };
    }
  }

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        title={fullName}
        headerBadge={
          <Badge variant={person.isActive ? "success" : "default"}>
            {person.isActive ? "Aktiv" : "Inaktiv"}
          </Badge>
        }
        breadcrumbs={[
          { label: "Personen", href: "/dashboard/persons" },
          { label: fullName },
        ]}
        headerActions={
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <Link
                href={`/dashboard/persons/${person.id}/edit`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <Pencil className="h-3.5 w-3.5" />
                Bearbeiten
              </Link>
            ) : null}
          </div>
        }
        headerClassName="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 shadow-sm"
        headerLeading={<PersonHeaderPhotoAdmin personId={person.id} personName={fullName} initialImageUrl={person.imageUrl} canManage={canManage} large/>}
        headerIdentityDetails={
          <div className="space-y-2 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--muted)]">
              {person.dateOfBirth?<span className="flex items-center gap-1.5"><Calendar className="h-4 w-4" aria-hidden/>{calculateAge(person.dateOfBirth)} Jahre</span>:null}
              {gender && <PersonSemanticPill label={gender} size="sm" tone="neutral" className="min-w-0 max-w-full" />}
              {nationality && <span title="Nationalität" className="min-w-0">{nationality}</span>}
              {domainPermissions.canViewContact&&person.city?<span>{person.city}</span>:null}
              {domainPermissions.canViewContact&&person.email?<a href={`mailto:${person.email}`} className="flex min-w-0 items-center gap-1.5 hover:underline"><ProductDomainSceIcon name="communication" size={16}/><span className="min-w-0 break-all">{person.email}</span></a>:null}
              {domainPermissions.canViewContact&&person.phone?<a href={`tel:${person.phone}`} className="flex items-center gap-1.5 hover:underline"><Phone className="h-4 w-4" aria-hidden/>{person.phone}</a>:null}
            </div>
            <div className="flex flex-wrap items-center gap-2 empty:hidden [&>span]:max-w-full">
              {headerCapacities.map(cap => <PersonSemanticPill key={cap} label={cap} size="sm" />)}
              {headerTeams.map(team => {
                const positions = [...(positionsByTeam.get(team.id) ?? [])];
                const teamLabel = [team.name, ...positions].join(" · ");
                const pill = <PersonSemanticPill label={teamLabel} size="sm" className="max-w-full normal-case" />;
                return canOpenTeams ? (
                  <Link key={team.id} href={`/dashboard/teams/${encodeURIComponent(team.id)}`}
                    prefetch={false} aria-label={`Team ${teamLabel} öffnen`}
                    className="inline-flex min-h-8 max-w-full items-center rounded-full hover:underline focus-visible:ring-2">
                    {pill}
                  </Link>
                ) : <span key={team.id}>{pill}</span>;
              })}
              {sfvNumbers.map(number => <PersonSemanticPill key={`sfv-${number}`} label={`SFV-Nr. ${number}`} tone="neutral" size="sm" className="normal-case" />)}
              {membershipLabels.map(label => Object.hasOwn(club?.membershipColors ?? {},label) ? <MembershipCategoryPill key={label} name={label} colorHex={club!.membershipColors![label]} /> : <PersonSemanticPill key={label} label={label} tone="neutral" size="sm" />)}
              {since.length > 0 && <PersonSemanticPill label={`Mitglied seit ${Math.min(...since)}`} tone="neutral" size="sm" />}
              {mediaStatus && (
                <span title={mediaStatus} className={`inline-flex max-w-full rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  mediaLabel === "Ja" ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : mediaLabel.startsWith("Nein") ? "border-red-200 bg-red-50 text-red-900"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
                }`}>Medienfreigabe · {mediaLabel}</span>
              )}
              {missingTeam && canManage && <PersonSemanticPill label="Keine Teamzuordnung" tone="warning" size="sm" />}
            </div>
            {consentMailStatus && <PersonConsentMailStatus status={consentMailStatus} />}
          </div>
        }
      >
        <PersonDetailTabs
          person={{ ...personDetailForViewer(person, { canViewGuardian: domainPermissions.canViewContact, canViewAccount }), assignments, squadMemberships, trainerMemberships }}
          canViewAccount={canViewAccount}
          canManage={canManage}
          canDelete={canDelete}
          orgUnits={orgUnits.map((ou) => ({ id: ou.id, name: ou.name }))}
          teams={teams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName }))}
          activeSeason={activeSeason}
          accessRolesCard={accessRolesCard}
          domainPermissions={domainPermissions}
          memberships={personMemberships}
          membershipDay={membershipDay}
          assessments={personAssessments}
          criteria={tenantCriteria}
          documents={personDocuments}
          familyContacts={domainPermissions.canViewContact ? <PersonFamilyContacts personId={person.id} tenantId={tenantId}/> : null}
          mediaReview={<ConsentAuthorityReviewPanel personId={person.id} compact status={mediaStatus}/>}
          internalComments={commentTenant?.id === tenantId && currentUserId ? <PersonInternalComments tenantSlug={commentTenant.key} personId={person.id} currentUserId={currentUserId}/> : null}
          sidebar={
            <>
              <ContextRelatedTasksPanel contextType="PERSON" contextId={person.id} />
              <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <summary className="cursor-pointer text-sm font-semibold">Verwaltung</summary>
                <div className="mt-3 space-y-3">
                  <MetadataCard fields={[{label:"Erstellt",value:formatDate(person.createdAt)},{label:"Zuletzt geändert",value:formatDate(person.updatedAt)}]}/>
                  {canDelete?<PersonDeleteButton personId={person.id} personName={fullName}/>:null}
                </div>
              </details>
            </>
          }
        />

      </DetailPagePattern>
    </PageShell>
  );
}
