import type { Prisma } from "@prisma/client";
import type { Session } from "next-auth";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";

export function seasonEditor(user: Session["user"]) {
  const { id: userId, activeTenantId: tenantId, activeMembershipId: membershipId } = user;
  if (!userId || !tenantId || !membershipId || user.isImpersonating ||
      (user.actorUserId && user.actorUserId !== userId) ||
      (user.effectiveUserId && user.effectiveUserId !== userId)) return null;
  return { userId, tenantId, membershipId };
}

type Editor = NonNullable<ReturnType<typeof seasonEditor>>;
const forbidden = () => NextResponse.json({ error: "Keine Berechtigung für diese Änderung." }, { status: 403 });
const missing = () => NextResponse.json({ error: "Team-Saison nicht gefunden." }, { status: 404 });

/** Recheck the initiating membership after parsing. Both editors save history in this transaction. */
export async function saveSeasonChange(
  editor: Editor,
  apply: (tx: Prisma.TransactionClient) => Promise<NextResponse>,
) {
  const { userId, tenantId, membershipId } = editor;
  try {
    return await prisma.$transaction(async tx => {
      const [club] = await tx.$queryRaw<{ key: string }[]>`
        SELECT c.key FROM "TenantMembership" m
        JOIN "User" u ON u.id = m."userId" AND u."isActive"
        JOIN "Tenant" c ON c.id = m."tenantId" AND c.status = 'ACTIVE'
        WHERE m.id = ${membershipId} AND m."isActive"
          AND m."tenantId" = ${tenantId} AND m."userId" = ${userId}
        FOR SHARE`;
      if (!club) return forbidden();
      const rights = await readFreshRecordSources(tx, { userId, tenantId, tenantKey: club.key });
      if (!rights?.tenant.includes(PERMISSIONS.TEAMS_MANAGE) || rights.denied.has(PERMISSIONS.TEAMS_MANAGE)) {
        return forbidden();
      }
      return apply(tx);
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "Gleichzeitige Änderung. Bitte neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Team-Saison konnte nicht gespeichert werden." }, { status: 500 });
  }
}

const profile = z.object({
  displayName: z.string().trim().min(1),
  shortName: z.string().trim().nullable().transform(value => value || null).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]),
  websiteVisible: z.boolean().optional(),
  infoboardVisible: z.boolean().optional(),
  activatePrivateDraft: z.literal(true).optional(),
}).strict();

const snapshot = {
  id: true, teamId: true, seasonId: true, displayName: true, shortName: true,
  status: true, websiteVisible: true, infoboardVisible: true,
} as const;

/** Both historical profile URLs must preserve any omitted optional field. */
export async function patchSeasonProfile(
  request: Request, user: Session["user"], teamSeasonId: string, teamId?: string,
) {
  const editor = seasonEditor(user);
  if (!editor) return forbidden();
  if (!teamSeasonId || teamId === "") return missing();
  const parsed = profile.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Angaben zur Team-Saison." }, { status: 400 });
  }
  const where = { id: teamSeasonId, teamId, team: { tenantId: editor.tenantId } };
  const result = await saveSeasonChange(editor, async tx => {
    const existing = await tx.teamSeason.findFirst({
      where, select: { ...snapshot, team: { select: { name: true, slug: true } } },
    });
    if (!existing) return missing();
    const { team, ...beforeJson } = existing;
    const { activatePrivateDraft, ...profileData } = parsed.data;
    if (activatePrivateDraft) {
      const links = await tx.teamSeasonOrgUnit.findMany({ where: { teamSeasonId, tenantId: editor.tenantId }, orderBy: { displayOrder: "asc" }, select: { isPrimary: true, orgUnit: { select: { tenantId: true, status: true } } } });
      if (existing.status !== "INACTIVE" || profileData.status !== "ACTIVE" || profileData.websiteVisible !== false || profileData.infoboardVisible !== false || profileData.displayName !== existing.displayName || !links[0]?.isPrimary || links.filter(link => link.isPrimary).length !== 1 || links.some(link => link.orgUnit.tenantId !== editor.tenantId || link.orgUnit.status !== "ACTIVE")) {
        return NextResponse.json({ error: "Entwurf oder Organisationszuordnung geändert. Bitte prüfen." }, { status: 409 });
      }
    }
    const updated = await tx.teamSeason.update({
      where: { ...where, teamId: existing.teamId }, data: profileData, include: { season: true },
    });
    const afterJson = Object.fromEntries(
      (Object.keys(snapshot) as (keyof typeof snapshot)[]).map(key => [key, updated[key]]),
    );
    await writeAuditRecord(tx, {
      actorUserId: editor.userId, tenantId: editor.tenantId,
      moduleKey: "teams", entityType: "TeamSeason", entityId: teamSeasonId, action: "UPDATE",
      beforeJson, afterJson,
      metadataJson: {
        seasonKey: updated.season.key, seasonName: updated.season.name,
        teamName: team.name, teamSlug: team.slug, fields: Object.keys(parsed.data),
      },
    });
    return NextResponse.json({
      message: teamId ? "Team-Saison erfolgreich aktualisiert." : "Team Season erfolgreich gespeichert.",
      teamSeason: updated,
    });
  });
  if (result.ok) {
    revalidatePath("/dashboard/teams");
    if (teamId) revalidatePath(`/dashboard/teams/${teamId}`, "layout");
  }
  return result;
}
