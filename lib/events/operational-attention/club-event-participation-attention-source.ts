/**
 * SCE-EVENTS-AUDIENCE-01 — Events DomainOperationalAttentionSource (outstanding participation).
 */

import type {
  DomainOperationalAttentionEvaluationContext,
  DomainOperationalAttentionItem,
  DomainOperationalAttentionSource,
} from "@/lib/domain-attention/types";
import { buildDomainOperationalAttentionId } from "@/lib/domain-attention/source-identity";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import {
  buildResolvedEventParticipationAnchorFromKnown,
  countNotRespondedParticipantsByContextEventId,
} from "@/lib/participation/batch-not-responded-participation-counts";
import {
  buildClubEventAudienceCandidateId,
  EVENTS_DOMAIN_KEY,
  EVENTS_TEILNAHME_REGISTRY_KEY,
} from "@/lib/events/domain-audience/club-event-audience-candidates";
import {
  isClubEventRelevantForParticipationAttention,
  isClubEventType,
} from "@/lib/events/domain-audience/club-event-relevance";
import { canDiscoverClubEventAudience, assertClubEventParticipationReminderSend } from "@/lib/events/domain-audience/club-event-authorization";
import { clubEventAudienceEventWhere } from "@/lib/events/club-event-participation-audience-policy";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { getVeranstaltungHref } from "@/lib/events/veranstaltung-navigation";

export const CLUB_EVENT_PARTICIPATION_OUTSTANDING_ATTENTION_KIND =
  "participation-outstanding" as const;

export const CLUB_EVENT_PARTICIPATION_REMINDER_ACTION_KEY =
  "events.participation.remind-not-responded" as const;

function formatAttentionTitle(eventTitle: string): string {
  return `Vereinsanlass · ${eventTitle.trim()}`;
}

export const clubEventParticipationOutstandingAttentionSource: DomainOperationalAttentionSource =
  {
    domainKey: EVENTS_DOMAIN_KEY,
    requiredPermissions: [PERMISSIONS.EVENTS_VIEW],
    async canDiscover(ctx) {
      return canDiscoverClubEventAudience(ctx);
    },
    async evaluateAttention(
      ctx: DomainOperationalAttentionEvaluationContext,
    ): Promise<DomainOperationalAttentionItem[]> {
      if (!await canDiscoverClubEventAudience(ctx)) {
        return [];
      }

      const events = await prisma.event.findMany({
        where: {
          ...clubEventAudienceEventWhere(ctx.tenantId),
          participationResponseDueAt: { not: null },
          status: { in: ["SCHEDULED", "LIVE"] },
        },
        select: {
          id: true,
          title: true,
          startAt: true,
          endAt: true,
          status: true,
          type: true,
          participationResponseDueAt: true,
        },
        orderBy: [{ startAt: "asc" }],
        take: 40,
      });

      const relevantEvents = events.filter((event) => {
        if (!isClubEventType(event.type)) return false;
        return isClubEventRelevantForParticipationAttention({
          type: event.type,
          status: event.status,
          startAt: event.startAt,
          endAt: event.endAt,
          now: ctx.now,
          participationResponseDueAt: event.participationResponseDueAt,
        });
      });

      const anchors = relevantEvents.map((event) =>
        buildResolvedEventParticipationAnchorFromKnown({
          tenantId: ctx.tenantId,
          teamId: "",
          teamSeasonId: "",
          title: event.title,
          startAt: event.startAt,
          participationEvent: { eventKind: "CLUB_EVENT", eventId: event.id },
        }),
      );

      const outstandingByEventId = await countNotRespondedParticipantsByContextEventId(anchors);

      if (!await canDiscoverClubEventAudience(ctx)) return [];
      // A permitted count is read access only. Do not present send actions
      // to a viewer, or a manager whose live communication right was denied.
      let canRemind = false;
      if ([...outstandingByEventId.values()].some(count => count > 0)) {
        try {
          await assertClubEventParticipationReminderSend(ctx);
          canRemind = true;
        } catch (error) {
          if (!(error instanceof TeamCommunicationForbiddenError)) throw error;
        }
      }
      const items: DomainOperationalAttentionItem[] = [];

      for (const event of relevantEvents) {
        const outstandingCount = outstandingByEventId.get(event.id) ?? 0;
        if (outstandingCount === 0) continue;

        const candidateId = buildClubEventAudienceCandidateId({
          eventId: event.id,
          preset: "NOT_RESPONDED",
        });

        const deferredAudience = {
          sourceKey: EVENTS_TEILNAHME_REGISTRY_KEY,
          candidateId,
          displayLabel: "Veranstaltungsteilnahme – Rückmeldung ausstehend",
        };

        items.push({
          id: buildDomainOperationalAttentionId({
            domainKey: EVENTS_DOMAIN_KEY,
            attentionKind: CLUB_EVENT_PARTICIPATION_OUTSTANDING_ATTENTION_KIND,
            contextEntityType: "club-event",
            contextEntityId: event.id,
          }),
          tenantId: ctx.tenantId,
          domainKey: EVENTS_DOMAIN_KEY,
          attentionKind: CLUB_EVENT_PARTICIPATION_OUTSTANDING_ATTENTION_KIND,
          contextEntityType: "club-event",
          contextEntityId: event.id,
          title: formatAttentionTitle(event.title),
          summary: `${outstandingCount} Rückmeldung${outstandingCount === 1 ? "" : "en"} ausstehend`,
          severity: "info",
          count: outstandingCount,
          dueAt: event.participationResponseDueAt?.toISOString() ?? null,
          deepLink: getVeranstaltungHref(event.id),
          optionalDomainAudience: deferredAudience,
          actions: canRemind ? [
            {
              actionKey: CLUB_EVENT_PARTICIPATION_REMINDER_ACTION_KEY,
              label: "Erinnerung senden",
              executionKind: "COMMUNICATION_SEND",
              requiredPermissions: [
                PERMISSIONS.EVENTS_MANAGE,
                PERMISSIONS.COMMUNICATION_CLUB_SEND,
              ],
              domainAudience: deferredAudience,
              href: getVeranstaltungHref(event.id),
            },
          ] : [],
        });
      }

      return items;
    },
  };

export async function evaluateClubEventParticipationOperationalAttention(
  ctx: DomainOperationalAttentionEvaluationContext,
): Promise<DomainOperationalAttentionItem[]> {
  return clubEventParticipationOutstandingAttentionSource.evaluateAttention(ctx);
}
