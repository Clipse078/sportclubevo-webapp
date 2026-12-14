import "server-only";

import type { ActorContext } from "@/lib/visibility/actor-context";
import { canSeeMeeting } from "@/lib/meetings/queries";
import { buildActorContext } from "@/lib/visibility/actor-context";
import { loadOrgUnitIds, loadTargetGroupIds } from "@/lib/org/queries";
import { prisma } from "@/lib/db/prisma";
import { parseMeetingLinkedRefs } from "@/lib/meetings/meeting-protocol-linked-refs";
import { buildMeetingTraktandumDeepLink } from "@/lib/meetings/meeting-traktandum-navigation";
import { buildCanonicalAgendaDisplayOrderMap } from "@/lib/meetings/agenda-display-order";
import type { MeetingOutcomeOrigin, MeetingOutcomeOriginLink } from "@/lib/meetings/meeting-outcome-origin-types";

async function hydrateMeetingActor(actor: ActorContext) {
  if (!actor.tenantId || !actor.userId) {
    return actor;
  }
  const [orgUnitIds, targetGroupIds] = await Promise.all([
    loadOrgUnitIds(actor.userId, actor.tenantId),
    loadTargetGroupIds(actor.userId, actor.tenantId),
  ]);
  return buildActorContext(
    { id: actor.userId, roleKeys: [], permissionKeys: [...actor.permissionKeys] },
    orgUnitIds,
    targetGroupIds,
    actor.tenantId,
  );
}

export async function resolveMeetingActionOrigin(
  actor: ActorContext,
  meeting: {
    id: string;
    slug: string;
    title: string;
    visibilityScope: string;
    createdByUserId: string | null;
    visibleRoleRefs: unknown;
    visibleUserRefs: unknown;
    visibleTeamRefs: unknown;
    visibleOrgUnitRefs: unknown;
    visiblePersonRefs: unknown;
    visibleTargetGroupRefs: unknown;
  },
  linkedRefs: unknown,
  agendaItems: Array<{ id: string; orderIndex: number }> = [],
): Promise<MeetingOutcomeOrigin | null> {
  const refs = parseMeetingLinkedRefs(linkedRefs);
  if (!refs.agendaItemId && !refs.decisionId) {
    return null;
  }

  const hydrated = await hydrateMeetingActor(actor);
  const meetingVisible = canSeeMeeting(meeting, hydrated);
  const links: MeetingOutcomeOriginLink[] = [];

  links.push({
    label: meetingVisible ? meeting.title : "Sitzung",
    href: meetingVisible ? `/vereinsleitung/meetings/${encodeURIComponent(meeting.slug)}` : null,
    restricted: !meetingVisible,
  });

  if (!meetingVisible) {
    return { links };
  }

  let agendaItem: { id: string; title: string; orderIndex: number } | null = null;
  if (refs.agendaItemId) {
    agendaItem = await prisma.meetingAgendaItem.findFirst({
      where: {
        id: refs.agendaItemId,
        meetingId: meeting.id,
        meeting: { tenantId: actor.tenantId ?? undefined },
      },
      select: { id: true, title: true, orderIndex: true },
    });
  }

  const displayOrder =
    agendaItem != null && agendaItems.length > 0
      ? buildCanonicalAgendaDisplayOrderMap(agendaItems)
      : null;
  const position = agendaItem && displayOrder ? displayOrder.get(agendaItem.id) ?? null : null;

  if (agendaItem && position != null) {
    links.push({
      label: `Traktandum ${position}: ${agendaItem.title}`,
      href: buildMeetingTraktandumDeepLink(meeting.slug, agendaItem.id),
      restricted: false,
    });
  }

  if (refs.decisionId) {
    const decision = await prisma.meetingDecision.findFirst({
      where: {
        id: refs.decisionId,
        meetingId: meeting.id,
        meeting: { tenantId: actor.tenantId ?? undefined },
      },
      select: { id: true, title: true },
    });
    if (decision) {
      links.push({
        label: decision.title,
        href: null,
        restricted: false,
      });
    }
  }

  return links.length > 0 ? { links } : null;
}

export async function loadMeetingActionOriginMap(
  actor: ActorContext,
  meeting: Parameters<typeof resolveMeetingActionOrigin>[1],
  actions: Array<{ id: string; linkedRefs?: unknown }>,
  agendaItems: Array<{ id: string; orderIndex: number; title: string }>,
  decisions: Array<{ id: string; title: string }>,
): Promise<Record<string, MeetingOutcomeOrigin>> {
  // Use only the collections from this meeting's guarded detail load.
  const entries = actions.map(action => ({
    id: action.id, refs: parseMeetingLinkedRefs(action.linkedRefs),
  })).filter(({ refs }) => refs.agendaItemId || refs.decisionId);
  if (!entries.length) return {};

  const visible = canSeeMeeting(meeting, await hydrateMeetingActor(actor));
  const positions = buildCanonicalAgendaDisplayOrderMap(agendaItems);
  const byAgenda = new Map(agendaItems.map(item => [item.id, item.title]));
  const byDecision = new Map(decisions.map(item => [item.id, item.title]));
  return Object.fromEntries(entries.map(({ id, refs }) => {
    const links: MeetingOutcomeOriginLink[] = [{
      label: visible ? meeting.title : "Sitzung",
      href: visible ? "/vereinsleitung/meetings/" + encodeURIComponent(meeting.slug) : null,
      restricted: !visible,
    }];
    if (visible && refs.agendaItemId) {
      const position = positions.get(refs.agendaItemId);
      if (position != null) links.push({
        label: "Traktandum " + position + ": " + byAgenda.get(refs.agendaItemId),
        href: buildMeetingTraktandumDeepLink(meeting.slug, refs.agendaItemId),
        restricted: false,
      });
    }
    if (visible && refs.decisionId) {
      const label = byDecision.get(refs.decisionId);
      if (label != null) links.push({ label, href: null, restricted: false });
    }
    return [id, { links }];
  }));
}
