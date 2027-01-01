"use client";

import { lazy, Suspense, useState } from "react";
import { useDeferredDisclosure } from "./useDeferredDisclosure";
import { TeamVisibilityToggleRows } from "./TeamVisibilityToggleRows";
import { allowRoutePrefetch } from "@/lib/nav/route-prefetch-policy";

const loadVisibility = () => import("./TeamVisibilityControls");
const TeamVisibilityControls = lazy(() => loadVisibility().catch(() => ({
  default: function Unavailable() { return <p role="alert" className="text-sm">Sichtbarkeit konnte nicht geladen werden. Bitte Seite neu laden.</p>; },
})));
function warmVisibility() { if (allowRoutePrefetch()) void loadVisibility().catch(() => undefined); }
const loadingVisibility = <p role="status" className="min-h-11 text-sm text-[var(--text-2)]">Sichtbarkeit wird geladen …</p>;

type Props = {
  teamId: string;
  teamSeasonId: string | null;
  seasonName?: string;
  seasonActive: boolean;
  websiteEnabledForTeam: boolean;
  infoboardEnabledForTeam: boolean;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  canManage: boolean;
};

/**
 * TEAM-COCKPIT-PREMIUM-01D: shared workspace header controls — visibility
 * toggles preserved in the stable team context across all cockpit routes.
 */
export default function TeamCockpitVisibilityBar(props: Props) {
  return <ScopedVisibility key={JSON.stringify([props.teamId,props.teamSeasonId,props.seasonActive,props.websiteVisible,props.infoboardVisible,props.websiteEnabledForTeam,props.infoboardEnabledForTeam])} {...props}/>;
}

function ScopedVisibility({
  teamId,
  teamSeasonId,
  seasonName,
  seasonActive,
  websiteEnabledForTeam,
  infoboardEnabledForTeam,
  websiteVisible,
  infoboardVisible,
  canManage,
}: Props) {
  const [requested, attachDisclosure, onToggle] = useDeferredDisclosure();
  const [visible,setVisible]=useState({
    websiteVisible:seasonActive && websiteEnabledForTeam && websiteVisible,
    infoboardVisible:seasonActive && infoboardEnabledForTeam && infoboardVisible,
  });
  return (
    <details
      ref={attachDisclosure} onToggle={onToggle}
      className="min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] open:shadow-sm"
      data-testid="team-cockpit-header-bar"
    >
      <summary onPointerEnter={canManage ? warmVisibility : undefined} onFocus={canManage ? warmVisibility : undefined} className="min-h-11 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] px-4 py-3 text-sm font-semibold marker:text-[var(--sce-primary)]">Sichtbarkeit
        <span className="ml-2 inline-flex flex-wrap gap-1 align-middle text-xs font-normal" data-testid="team-cockpit-channel-state">
          {seasonActive ? <>
            <span className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5">Intern</span>
            <span className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5">Web {visible.websiteVisible ? "an" : "aus"}</span>
            <span className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5">Board {visible.infoboardVisible ? "an" : "aus"}</span>
          </> : <span className="text-[var(--text-2)]">Keine Veröffentlichung</span>}
        </span>
      </summary>
      <div className="space-y-2 px-3 pb-3">
        <p className="text-xs text-[var(--text-2)]">
          {seasonName ?? "Keine aktuelle Team-Saison"}
          {canManage && seasonActive ? " · Änderungen werden sofort gespeichert." : ""}
        </p>
        {!canManage ? <div data-testid="team-visibility-controls" className="space-y-2"><TeamVisibilityToggleRows website={visible.websiteVisible} infoboard={visible.infoboardVisible} websiteDisabled infoboardDisabled /></div> : requested ? <Suspense fallback={loadingVisibility}><TeamVisibilityControls
          key={JSON.stringify([teamSeasonId, websiteVisible, infoboardVisible, websiteEnabledForTeam, infoboardEnabledForTeam])}
          teamId={teamId}
          teamSeasonId={teamSeasonId ?? undefined}
          websiteVisible={seasonActive && websiteEnabledForTeam && websiteVisible}
          infoboardVisible={seasonActive && infoboardEnabledForTeam && infoboardVisible}
          websiteBlocked={!websiteEnabledForTeam}
          infoboardBlocked={!infoboardEnabledForTeam}
          canManage={canManage && seasonActive && Boolean(teamSeasonId)}
          onVisibilityChange={setVisible}
        /></Suspense> : loadingVisibility}
        {canManage && seasonActive && (!websiteEnabledForTeam || !infoboardEnabledForTeam) && (
          <p className="text-xs text-[var(--text-2)]">Team-Freigaben werden in den Team-Einstellungen verwaltet.</p>
        )}
      </div>
    </details>
  );
}
