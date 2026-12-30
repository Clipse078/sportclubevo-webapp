"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import SquadEditor, { type Destination } from "./SquadEditor";
import { Check, Pencil, Plus, Share2, UserMinus, X } from "lucide-react";
import { useRosterFilter } from "./roster/useRosterFilter";
import { RosterReleaseActions } from "./roster/RosterReleaseActions";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";
import {PersonPreview} from "@/components/shared/PersonPreview";
import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import TeamRosterRemoveDialog from "@/components/admin/teams/roster/TeamRosterRemoveDialog";
import {
  enablePersonCapacity,
  fetchRosterPersonContext,
} from "@/components/admin/teams/roster/roster-onboarding-client";
import { getCanonicalSeasonLabel } from "@/lib/teams/jahrgang-rules";
import { evaluatePlayerBirthYearEligibility } from "@/lib/teams/player-birth-year-eligibility";
import {
  formatAllowedBirthYearsLabel,
  presentRosterBirthYearEligibility,
} from "@/lib/teams/roster-eligibility-presentation";
import TeamRosterEligibilityNotice from "@/components/admin/teams/roster/TeamRosterEligibilityNotice";
import PlayerReleasePlanningSheet from "@/components/admin/teams/PlayerReleasePlanningSheet";
import {
  mapRosterFetchErrorMessage,
  squadMembershipStatusHint,
} from "@/lib/teams/roster-onboarding-messages";
import type { RosterPersonOnboardingContext } from "@/lib/teams/roster-onboarding-queries";

export type SquadMember = {
  version?: string;
  showInMatchPlan?: boolean;
  id: string;
  status: string;
  shirtNumber: number | null;
  positionLabel: string | null;
  isCaptain: boolean;
  isViceCaptain: boolean;
  isWebsiteVisible: boolean;
  sortOrder: number;
  remarks: string | null;
  person: {
    id: string;
    firstName: string;
    imageUrl?: string | null;
    lastName: string;
    displayName: string | null;
    email: string | null;
    phone: string | null;
    dateOfBirth?: string | null;
  };
};

type Props = {
  targets?: Destination[];
  teamId: string;
  canManage: boolean;
  canManagePeople?: boolean;
  sectionId?: string;
  teamSeason: {
    id: string;
    displayName: string;
    shortName: string | null;
    status: string;
    squadWebsiteVisible: boolean;
    season: {
      id: string;
      key: string;
      name: string;
      startDate: string;
      endDate: string;
      isActive: boolean;
    };
    teamAgeGroup?: string | null;
    playerSquadMembers: SquadMember[];
  };
};

const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktiv" },
  { value: "INACTIVE", label: "Inaktiv" },
  { value: "INJURED", label: "Verletzt" },
  { value: "ABSENT", label: "Abwesend" },
  { value: "ARCHIVED", label: "Archiviert" },
];

const fieldClass =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--blue)]/30";
const labelClass = "block text-xs font-medium text-[var(--text-2)] mb-1.5";
const rosterContextNoticeClass =
  "rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-3 text-sm";

function getPersonName(person: {
  firstName: string;
  lastName: string;
  displayName: string | null;
}) {
  return person.displayName || `${person.firstName} ${person.lastName}`;
}

function getBirthYear(dateOfBirth?: string | null) {
  if (!dateOfBirth) {
    return null;
  }

  const date = new Date(dateOfBirth);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.getUTCFullYear();
}

function formatBirthDate(dateOfBirth?: string | null) {
  if (!dateOfBirth) {
    return null;
  }

  const date = new Date(dateOfBirth);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleDateString("de-CH");
}

function releaseIds(rows: SquadMember[]) {
  return new Set(rows.filter(canSelectForRelease).map(row => row.person.id));
}

function canSelectForRelease(row: SquadMember) {
  return CURRENT_ROSTER_PLAYER_STATUSES.some(status => status === row.status);
}

export default function TeamSquadManagementCard(props: Props) {
  const scope = JSON.stringify([props.teamId, props.teamSeason.id, props.teamSeason.status, props.canManage, props.canManagePeople]);
  return <SeasonSquad key={scope} {...props} />;
}

function SeasonSquad({
  teamId,
  canManage,
  targets,
  canManagePeople = false,
  sectionId,
  teamSeason,
}: Props) {
  const router = useRouter();
  const [editor, setEditor] = useState<SquadMember | null>(null);
  const [notice, setNotice] = useState("");
  const activeMembers = teamSeason.playerSquadMembers.filter((m) => m.status === "ACTIVE");
  const releasableMembers = teamSeason.playerSquadMembers.filter(canSelectForRelease);
  const playerCount = teamSeason.playerSquadMembers.length;

  const saisonLabel = useMemo(() => {
    return getCanonicalSeasonLabel(teamSeason.season.startDate) ?? teamSeason.season.name;
  }, [teamSeason.season.startDate, teamSeason.season.name]);

  const allowedBirthYearsLabel = useMemo(() => {
    const evaluation = evaluatePlayerBirthYearEligibility({
      categoryCode: teamSeason.teamAgeGroup,
      seasonStartDate: teamSeason.season.startDate,
      birthDate: null,
    });

    return formatAllowedBirthYearsLabel(evaluation.allowedBirthYears);
  }, [teamSeason.teamAgeGroup, teamSeason.season.startDate]);

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [selectedPerson, setSelectedPerson] = useState<PersonPickerResult | null>(null);
  const [personContext, setPersonContext] = useState<RosterPersonOnboardingContext | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const [assignStatus, setAssignStatus] = useState("ACTIVE");
  const [shirtNumber, setShirtNumber] = useState("");
  const [positionLabel, setPositionLabel] = useState("");
  const [isCaptain, setIsCaptain] = useState(false);
  const [isViceCaptain, setIsViceCaptain] = useState(false);
  const [isWebsiteVisible, setIsWebsiteVisible] = useState(true);
  const [sortOrder, setSortOrder] = useState("0");
  const [remarks, setRemarks] = useState("");

  const [assignLoading, setAssignLoading] = useState(false);
  const [capacityLoading, setCapacityLoading] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignMessage, setAssignMessage] = useState<string | null>(null);

  const [releaseSelectMode, setReleaseSelectMode] = useState(false);
  const [selectedReleasePersonIds, setSelectedReleasePersonIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [releasePlanningOpen, setReleasePlanningOpen] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const roster = useRosterFilter(teamSeason.playerSquadMembers, STATUS_OPTIONS, "Spieler",
    releaseSelectMode ? selectedReleasePersonIds : undefined);
  const selectedIds = useMemo(() => [...selectedReleasePersonIds], [selectedReleasePersonIds]);
  const eligible = new Set(releasableMembers.map(row => row.person.id));
  const matchedIds = releaseIds(roster.matches);
  const stale = selectedIds.filter(id => !eligible.has(id)).length;
  const hidden = selectedIds.filter(id => eligible.has(id) && !matchedIds.has(id)).length;
  const outsidePage = selectedIds.length - roster.results.filter(row =>
    canSelectForRelease(row) && selectedReleasePersonIds.has(row.person.id)).length;
  const canPlan = releaseSelectMode && selectedIds.length > 0 && !stale && !hidden;
  function cancelRelease() {
    setReleasePlanningOpen(false);
    setReleaseSelectMode(false);
    setSelectedReleasePersonIds(new Set());
    if (roster.reviewing) roster.reset();
  }


  const [removeTarget, setRemoveTarget] = useState<SquadMember | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const activeSquadPersonIds = useMemo(
    () => activeMembers.map((member) => member.person.id),
    [activeMembers],
  );

  const selectedPersonEligibility = useMemo(() => {
    if (!selectedPerson) {
      return null;
    }

    const evaluation = evaluatePlayerBirthYearEligibility({
      categoryCode: teamSeason.teamAgeGroup,
      seasonStartDate: teamSeason.season.startDate,
      birthDate: selectedPerson.dateOfBirth,
    });

    return presentRosterBirthYearEligibility({
      kind: evaluation.kind,
      allowedBirthYears: evaluation.allowedBirthYears,
      birthYear: evaluation.birthYear,
      personId: selectedPerson.id,
      canEditPerson: canManagePeople,
      returnTo: `/dashboard/teams/${teamId}/kader`,
    });
  }, [
    canManagePeople,
    selectedPerson,
    teamId,
    teamSeason.season.startDate,
    teamSeason.teamAgeGroup,
  ]);

  const blockAssignBecauseEligibility = selectedPersonEligibility != null;

  const seasonMutable = teamSeason.status === "ACTIVE";

  useEffect(() => {
    if (!selectedPerson || !addSheetOpen) {
      setPersonContext(null);
      setContextError(null);
      return;
    }

    let cancelled = false;
    setContextLoading(true);
    setContextError(null);

    fetchRosterPersonContext({
      teamId,
      teamSeasonId: teamSeason.id,
      personId: selectedPerson.id,
    })
      .then((context) => {
        if (!cancelled) {
          setPersonContext(context);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setContextError(err instanceof Error ? err.message : "Kontext konnte nicht geladen werden.");
          setPersonContext(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setContextLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [addSheetOpen, selectedPerson, teamId, teamSeason.id]);

  function resetAddForm() {
    setAddSheetOpen(false);
    setSelectedPerson(null);
    setPersonContext(null);
    setContextError(null);
    setShirtNumber("");
    setPositionLabel("");
    setIsCaptain(false);
    setIsViceCaptain(false);
    setIsWebsiteVisible(true);
    setSortOrder("0");
    setRemarks("");
    setAssignStatus("ACTIVE");
    setAssignError(null);
    setAssignMessage(null);
  }

  const blockAssignBecauseActive =
    personContext?.squadMembership?.status === "ACTIVE";

  async function handleEnablePlayerCapacity() {
    if (!selectedPerson || !canManagePeople) {
      return;
    }

    setCapacityLoading(true);
    setAssignError(null);
    try {
      const updated = await enablePersonCapacity({
        personId: selectedPerson.id,
        capacity: "player",
      });
      setSelectedPerson(updated);
      setAssignMessage("Spieler-Kapazität aktiviert. Sie können die Person jetzt dem Kader hinzufügen.");
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : "Kapazität konnte nicht aktiviert werden.");
    } finally {
      setCapacityLoading(false);
    }
  }

  async function handleAssign() {
    if (!canManage || !selectedPerson || !seasonMutable) {
      setAssignError(
        seasonMutable
          ? "Bitte zuerst eine Person auswählen."
          : "Kaderänderungen sind für diese Team-Saison nicht möglich.",
      );
      return;
    }

    if (blockAssignBecauseActive) {
      setAssignError("Diese Person ist bereits im Kader dieser Saison.");
      return;
    }

    setAssignLoading(true);
    setAssignError(null);
    setAssignMessage(null);
    setRemoveError(null);

    try {
      const response = await fetch(
        `/api/teams/${teamId}/team-seasons/${teamSeason.id}/squad-members`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            personId: selectedPerson.id,
            status: assignStatus,
            shirtNumber: shirtNumber.trim(),
            positionLabel,
            isCaptain,
            isViceCaptain,
            isWebsiteVisible,
            sortOrder: sortOrder.trim(),
            remarks,
          }),
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          mapRosterFetchErrorMessage(
            data?.error,
            "Spieler konnte dem Kader nicht hinzugefügt werden.",
          ),
        );
      }

      setAssignMessage(data?.message ?? "Spieler erfolgreich hinzugefügt.");
      resetAddForm();
      router.refresh();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setAssignLoading(false);
    }
  }

  async function handleRemoveConfirm() {
    if (!canManage || !removeTarget) {
      return;
    }

    const member = removeTarget;
    setRemovingMemberId(member.id);
    setRemoveError(null);

    try {
      const response = await fetch(
        `/api/teams/${teamId}/team-seasons/${teamSeason.id}/squad-members/${member.id}`,
        { method: "DELETE" },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          mapRosterFetchErrorMessage(
            data?.error,
            "Spieler konnte nicht aus dem Kader entfernt werden.",
          ),
        );
      }

      setRemoveTarget(null);
      router.refresh();
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setRemovingMemberId(null);
    }
  }

  const membershipHint = personContext?.squadMembership
    ? squadMembershipStatusHint(personContext.squadMembership.status)
    : null;

  return (
    <section
      id={sectionId}
      className="min-w-0 scroll-mt-20 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm target:ring-2 target:ring-inset target:ring-[var(--sce-primary)] sm:p-6"
      data-testid="team-squad-section"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--foreground)]">
            Kader · {saisonLabel}
          </h3>
          <p className="mt-0.5 text-sm text-[var(--muted)]">{playerCount} Spieler · {activeMembers.length} aktiv</p>
        </div>

        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:w-full">
          {canManage && seasonMutable && (releasableMembers.length > 0 || releaseSelectMode) ? (
            <Button
              variant={releaseSelectMode ? "primary" : "secondary"}
              className="min-h-11 max-w-full whitespace-normal rounded-xl"
              iconLeft={<Share2 className="h-3.5 w-3.5" />}
              onClick={() => {
                if (releaseSelectMode) {
                  cancelRelease();
                } else {
                  setReleaseSelectMode(true);
                }
              }}
              data-testid="team-squad-release-select-toggle"
            >
              {releaseSelectMode ? "Auswahl abbrechen" : "Für andere Teams freigeben"}
            </Button>
          ) : null}
          {canManage && seasonMutable && playerCount > 0 ? (
            <Button
              variant="primary"
              className="min-h-11 max-w-full whitespace-normal rounded-xl max-sm:order-first"
              iconLeft={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setAddSheetOpen(true)}
              data-testid="team-squad-add-button"
            >
              Spieler hinzufügen
            </Button>
          ) : null}
        </div>
      </div>

      {!seasonMutable ? (
        <p className="mt-3 text-sm text-[var(--muted)]">
          Diese Team-Saison ist nicht aktiv — Kaderänderungen sind hier nicht möglich.
        </p>
      ) : null}

      {allowedBirthYearsLabel ? (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Erlaubte Jahrgänge: {allowedBirthYearsLabel}
        </p>
      ) : null}

      <Sheet
        open={addSheetOpen}
        onClose={resetAddForm}
        title="Spieler hinzufügen"
        description={`Person dem Kader für ${saisonLabel} zuordnen.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={resetAddForm}>
              Abbrechen
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={assignLoading}
              disabled={
                !selectedPerson ||
                blockAssignBecauseActive ||
                blockAssignBecauseEligibility ||
                !seasonMutable
              }
              onClick={handleAssign}
              data-testid="team-squad-add-confirm"
            >
              {personContext?.squadMembership &&
              ["INACTIVE", "ARCHIVED"].includes(personContext.squadMembership.status)
                ? "Wieder zum Kader hinzufügen"
                : "Spieler hinzufügen"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--muted)]">
            Bestehende Personen suchen und auswählen. Neue Personen erfassen Sie unter{" "}
            <Link href="/dashboard/persons" className="font-medium text-[var(--blue)] hover:underline">
              People & Access
            </Link>
            .
          </p>

          <PeoplePicker
            mode="player"
            teamSeasonId={teamSeason.id}
            excludeIds={activeSquadPersonIds}
            selected={selectedPerson}
            onSelect={setSelectedPerson}
            onClearSelected={() => setSelectedPerson(null)}
            placeholder="Suche nach Name oder Geburtsjahr…"
          />

          {selectedPerson ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] px-3 py-3">
                <AdminAvatar name={getPersonName(selectedPerson)} imageSrc={selectedPerson.imageUrl} size="md" />
                <div>
                  <p className="text-sm font-semibold text-[var(--foreground)]">
                    {getPersonName(selectedPerson)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    Geburtsdatum: {formatBirthDate(selectedPerson.dateOfBirth) ?? "nicht gesetzt"}
                    {getBirthYear(selectedPerson.dateOfBirth)
                      ? ` · ${getBirthYear(selectedPerson.dateOfBirth)}`
                      : ""}
                  </p>
                </div>
              </div>

              {contextLoading ? (
                <p className="text-xs text-[var(--muted)]">Prüfe Kader-Status…</p>
              ) : null}
              {contextError ? (
                <p className="text-sm text-[var(--sce-danger)]">{contextError}</p>
              ) : null}

              {membershipHint ? (
                <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-2)]">
                  {membershipHint}
                </p>
              ) : null}

              {selectedPersonEligibility ? (
                <TeamRosterEligibilityNotice presentation={selectedPersonEligibility} />
              ) : null}

              {personContext && !personContext.person.isPlayer ? (
                <div className={rosterContextNoticeClass}>
                  <p className="font-medium text-[var(--foreground)]">Keine Spieler-Kapazität</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Diese Person ist nicht als Spieler/in markiert und kann so nicht dem Kader
                    hinzugefügt werden.
                  </p>
                  {canManagePeople ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3"
                      loading={capacityLoading}
                      onClick={handleEnablePlayerCapacity}
                      data-testid="team-squad-enable-player-capacity"
                    >
                      Als Spieler aktivieren
                    </Button>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      Bitte Kapazität unter People & Access anpassen (people.manage).
                    </p>
                  )}
                </div>
              ) : null}

              {personContext && personContext.otherActivePlayerSquads.length > 0 ? (
                <div className="text-xs text-[var(--muted)]">
                  <p className="font-medium text-[var(--text-2)]">Aktuell auch im Kader:</p>
                  <ul className="mt-1 list-inside list-disc">
                    {personContext.otherActivePlayerSquads.map((row) => (
                      <li key={row.teamId}>
                        {row.teamName} ({row.seasonLabel})
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {!blockAssignBecauseActive &&
              !blockAssignBecauseEligibility &&
              personContext?.person.isPlayer !== false ? (
                <>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <label className="block">
                      <span className={labelClass}>Status</span>
                      <select
                        value={assignStatus}
                        onChange={(event) => setAssignStatus(event.target.value)}
                        className={fieldClass}
                      >
                        {STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className={labelClass}>Rückennummer</span>
                      <input
                        type="number"
                        value={shirtNumber}
                        onChange={(event) => setShirtNumber(event.target.value)}
                        className={fieldClass}
                      />
                    </label>

                    <label className="block">
                      <span className={labelClass}>Position</span>
                      <input
                        type="text"
                        value={positionLabel}
                        onChange={(event) => setPositionLabel(event.target.value)}
                        className={fieldClass}
                      />
                    </label>

                    <label className="block">
                      <span className={labelClass}>Sortierung</span>
                      <input
                        type="number"
                        value={sortOrder}
                        onChange={(event) => setSortOrder(event.target.value)}
                        className={fieldClass}
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className={labelClass}>Bemerkungen</span>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(event) => setRemarks(event.target.value)}
                      className={fieldClass}
                    />
                  </label>

                  <div className="space-y-2">
                    <SwitchToggle
                      id="team-squad-add-captain"
                      label="Captain"
                      checked={isCaptain}
                      onChange={(checked) => {
                        setIsCaptain(checked);
                        if (checked) setIsViceCaptain(false);
                      }}
                    />
                    <SwitchToggle
                      id="team-squad-add-vice-captain"
                      label="Vize-Captain"
                      checked={isViceCaptain}
                      onChange={(checked) => {
                        setIsViceCaptain(checked);
                        if (checked) setIsCaptain(false);
                      }}
                    />
                    <SwitchToggle
                      id="team-squad-add-website-visible"
                      label="Auf Website anzeigen"
                      checked={isWebsiteVisible}
                      onChange={setIsWebsiteVisible}
                    />
                  </div>
                </>
              ) : null}

              {assignError ? (
                <p className="text-sm font-medium text-[var(--sce-danger)]">{assignError}</p>
              ) : null}
              {assignMessage ? (
                <p className="text-sm font-medium text-emerald-600">{assignMessage}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </Sheet>

      <TeamRosterRemoveDialog
        open={removeTarget != null}
        title="Spieler aus Kader entfernen"
        description={
          removeTarget
            ? `«${getPersonName(removeTarget.person)}» aus dem Kader ${saisonLabel} entfernen?`
            : ""
        }
        confirmLabel="Aus Kader entfernen"
        loading={removingMemberId != null}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleRemoveConfirm}
      />

      {removeError ? (
        <p className="mt-3 text-sm font-medium text-[var(--sce-danger)]">{removeError}</p>
      ) : null}

      {editor && targets && (
        <SquadEditor member={editor} season={saisonLabel} name={getPersonName(editor.person)}
          targets={targets} url={"/api/teams/" + teamId + "/team-seasons/" + teamSeason.id + "/squad-members/" + editor.id}
          onClose={() => setEditor(null)}
          onSaved={message => { setNotice(message); setEditor(null); router.refresh(); }} />
      )}
      {notice && <p role="status" className="mt-3 rounded-xl bg-[var(--surface-2)] p-3 text-sm">{notice}</p>}
      {playerCount === 0 ? (
        <div className="mt-4" data-testid="team-squad-empty">
          <p className="text-sm text-[var(--muted)]">
            Noch keine Spieler im Kader der Saison {saisonLabel}.
          </p>
          {canManage && seasonMutable ? (
            <Button
              variant="primary"
              size="sm"
              className="mt-3 min-h-11 rounded-xl"
              iconLeft={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setAddSheetOpen(true)}
              data-testid="team-squad-empty-add-button"
            >
              Spieler hinzufügen
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 divide-y divide-[var(--border)]" data-testid="team-squad-list">
          {roster.controls}
          {releaseSelectMode && (
            <RosterReleaseActions page={releaseIds(roster.results)} matches={matchedIds}
              key={roster.scopeKey}
              selected={selectedReleasePersonIds} onChange={setSelectedReleasePersonIds}
              excluded={roster.matches.filter(row => !canSelectForRelease(row)).length} reviewing={roster.reviewing} />
          )}
          {releaseSelectMode && selectedIds.length > 0 && (
            <button type="button" className="min-h-11 w-full text-left text-sm font-medium text-[var(--sce-primary)] md:hidden"
              onClick={() => summary.current?.focus()}>
              Zur Auswahl ({selectedIds.length}){hidden > 0 && ` · ${hidden} ausserhalb des Filters`}
            </button>
          )}
          {roster.results.map((member) => {
            const releasable = canSelectForRelease(member);
            const releaseSelected = selectedReleasePersonIds.has(member.person.id);
            return (
            <div
              key={member.id}
              className="flex min-w-0 flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:[&>div:last-child]:max-w-[55%] [&>div:last-child]:max-sm:pl-1"
            >
              <div className="flex min-w-0 items-center gap-3">
                {releaseSelectMode && releasable ? (
                  <button
                    type="button"
                    className={`flex size-11 shrink-0 items-center justify-center rounded border ${
                      releaseSelected
                        ? "border-[var(--sce-primary)] bg-[var(--sce-primary)] text-white"
                        : "border-[var(--border)] bg-[var(--surface)]"
                    }`}
                    aria-pressed={releaseSelected}
                    aria-label={`${getPersonName(member.person)} für Freigabe auswählen`}
                    onClick={() => {
                      setSelectedReleasePersonIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(member.person.id)) next.delete(member.person.id);
                        else next.add(member.person.id);
                        return next;
                      });
                    }}
                    data-testid={`team-squad-release-select-${member.person.id}`}
                  >
                    {releaseSelected ? <Check className="h-4 w-4" aria-hidden /> : null}
                  </button>
                ) : null}
                {member.status==="ACTIVE"?<PersonPreview layout="block" identityKey={member.person.id} name={getPersonName(member.person)} imageUrl={member.person.imageUrl} size={32} contextLabel={"Spieler/in"} assignments={[teamSeason.displayName+" · "+teamSeason.season.name]} profileHref={canManagePeople?`/dashboard/persons/${member.person.id}`:undefined} primaryAction={<div className="min-w-0">
                  <Link
                    href={`/dashboard/persons/${member.person.id}`}
                    className="block text-sm font-semibold text-[var(--foreground)] [overflow-wrap:anywhere] hover:underline"
                  >
                    {getPersonName(member.person)}
                  </Link>
                  <p className="mt-1 text-xs text-[var(--muted)] empty:hidden [overflow-wrap:anywhere]">
                    {[
                      getBirthYear(member.person.dateOfBirth)?.toString() ?? null,
                      member.positionLabel ?? null,
                      member.shirtNumber != null ? `Nr. ${member.shirtNumber}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {canManage && member.remarks?.trim() && (
                    <details className="mt-1 text-sm">
                      <summary className="min-h-11 cursor-pointer rounded-lg py-3 font-medium text-[var(--sce-primary)] focus-visible:outline-2">Interne Bemerkung</summary>
                      <p className="whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-3 [overflow-wrap:anywhere]">{member.remarks}</p>
                    </details>
                  )}
                </div>}/>:<><AdminAvatar name={getPersonName(member.person)} imageSrc={member.person.imageUrl} size="sm" /><div className="min-w-0">
                  <Link
                    href={`/dashboard/persons/${member.person.id}`}
                    className="block text-sm font-semibold text-[var(--foreground)] [overflow-wrap:anywhere] hover:underline"
                  >
                    {getPersonName(member.person)}
                  </Link>
                  <p className="mt-1 text-xs text-[var(--muted)] empty:hidden [overflow-wrap:anywhere]">
                    {[
                      getBirthYear(member.person.dateOfBirth)?.toString() ?? null,
                      member.positionLabel ?? null,
                      member.shirtNumber != null ? `Nr. ${member.shirtNumber}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {canManage && member.remarks?.trim() && (
                    <details className="mt-1 text-sm">
                      <summary className="min-h-11 cursor-pointer rounded-lg py-3 font-medium text-[var(--sce-primary)] focus-visible:outline-2">Interne Bemerkung</summary>
                      <p className="whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-3 [overflow-wrap:anywhere]">{member.remarks}</p>
                    </details>
                  )}
                </div></>}
              </div>

              <div className="flex flex-wrap items-center gap-2 max-sm:[&>button:first-of-type]:ml-auto">
                <AdminStatusPill
                  label={roster.statusLabel(member.status)}
                  tone={member.status === "ACTIVE" ? "success" : "muted"}
                />
                {member.isCaptain ? (
                  <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text-2)]">
                    Captain
                  </span>
                ) : null}
                {member.isViceCaptain ? (
                  <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text-2)]">
                    Vice-Captain
                  </span>
                ) : null}
                {canManage && seasonMutable && targets && member.version && !releaseSelectMode && member.status !== "ARCHIVED" && (
                  <Button variant="ghost" className="min-h-11 min-w-11" aria-label={getPersonName(member.person) + " bearbeiten"}
                    onClick={() => { setNotice(""); setEditor(member); }}>
                    <Pencil aria-hidden size={16} /><span className="hidden lg:inline">Bearbeiten</span>
                  </Button>
                )}
                {canManage && seasonMutable && !releaseSelectMode ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 hover:text-[var(--sce-danger)]"
                    title="Aus dieser Saison entfernen"
                    loading={removingMemberId === member.id}
                    aria-label={getPersonName(member.person) + " entfernen"}
                    onClick={() => setRemoveTarget(member)}
                  >
                    <UserMinus aria-hidden className="size-4" />
                  </Button>
                ) : null}
              </div>
            </div>
          );
          })}
        </div>
      )}

      {releaseSelectMode ? (
        <div
          className="md:sticky md:bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-sm"
          ref={summary} tabIndex={-1} role="group" aria-label="Auswahl für Freigaben"
          data-testid="team-squad-release-action-bar"
        >
          <div role="status" className="min-w-0 text-sm font-medium text-[var(--text-1)]">
            {selectedIds.length} Spieler ausgewählt
            {hidden > 0 && <p className="text-xs">{hidden} ausserhalb des Filters</p>}
            {!hidden && !stale && outsidePage > 0 && <p className="text-xs">{outsidePage} auf anderen Seiten</p>}
            {stale > 0 && <p>{stale} nicht mehr wählbar. Bitte Auswahl neu beginnen.</p>}
          </div>
            {selectedIds.length > 0 && !stale && (
              <Button variant="secondary" className="min-h-11" aria-pressed={roster.reviewing && !hidden}
                onClick={() => roster.reset(!roster.reviewing || hidden > 0)}>
                {roster.reviewing && !hidden ? "Ganzes Kader" : "Auswahl anzeigen"}
              </Button>
            )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<X className="h-3.5 w-3.5" />}
              className="min-h-11"
              onClick={cancelRelease}
            >
              Abbrechen
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="min-h-11"
              disabled={!canPlan}
              onClick={() => setReleasePlanningOpen(true)}
              data-testid="team-squad-release-plan-open"
            >
              Freigaben planen
            </Button>
          </div>
        </div>
      ) : null}

      {releasePlanningOpen && canPlan && <PlayerReleasePlanningSheet
        key={JSON.stringify(selectedIds)}
        open
        onClose={cancelRelease}
        teamId={teamId}
        teamSeasonId={teamSeason.id}
        personIds={selectedIds}
        personImages={Object.fromEntries(releasableMembers.map(row => [row.person.id, row.person.imageUrl]))}
        personLabels={Object.fromEntries(
          releasableMembers.map((member) => [member.person.id, getPersonName(member.person)]),
        )}
        entryPoint="TEAM_KADER"
        onCompleted={() => router.refresh()}
      />}
    </section>
  );
}
