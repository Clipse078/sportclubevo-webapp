"use client";

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { useEffect, useId, useMemo, useState } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { SCE_FORM_CONTROL_MICRO_UX_MARKERS } from "@/lib/design-system/sce-form-control-micro-ux";
import { useRouter } from "next/navigation";
import { EventReviewNotice, EventVisibilityFields, EventFormActions } from "./EventFormSections";
import AdminSurfaceCard from "@/components/admin/shared/AdminSurfaceCard";

type SeasonItem = {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
  startDate: string;
  endDate: string;
};

type TeamItem = {
  id: string;
  name: string;
  slug: string;
  category: string;
  genderGroup: string | null;
  ageGroup: string | null;
  sortOrder: number;
  isActive: boolean;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  activeSeason: {
    seasonKey: string;
    seasonName: string;
    displayName: string;
    shortName: string | null;
    status: string;
  } | null;
};

type SeasonsResponse = {
  currentSeasonKey: string | null;
  nextSeasonKey: string | null;
  seasons: SeasonItem[];
};

function formatTeamLabel(team: TeamItem) {
  const suffix = [team.ageGroup, team.genderGroup].filter(Boolean).join(" / ");
  return suffix ? team.name + " · " + suffix : team.name;
}

function formatWeekdayLabel(startAt: string) {
  if (!startAt) {
    return "dem gewählten Wochentag";
  }

  const date = new Date(startAt);

  if (Number.isNaN(date.getTime())) {
    return "dem gewählten Wochentag";
  }

  return new Intl.DateTimeFormat("de-CH", { weekday: "long" }).format(date);
}

export default function TrainingEventCreateForm() {
  const router = useRouter();
  const recurrenceSwitchId = useId();

  const [seasonId, setSeasonId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [title, setTitle] = useState("Training");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [meetingTime, setMeetingTime] = useState("");
  const [remarks, setRemarks] = useState("");

  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceUntil, setRecurrenceUntil] = useState("");

  const [websiteVisible, setWebsiteVisible] = useState(true);
  const [infoboardVisible, setInfoboardVisible] = useState(true);
  const [homepageVisible, setHomepageVisible] = useState(false);
  const [wochenplanVisible, setWochenplanVisible] = useState(true);
  const [trainingsplanVisible, setTrainingsplanVisible] = useState(true);
  const [teamPageVisible, setTeamPageVisible] = useState(true);

  const [seasonOptions, setSeasonOptions] = useState<SeasonItem[]>([]);
  const [teamOptions, setTeamOptions] = useState<TeamItem[]>([]);
  const [loadingSeasons, setLoadingSeasons] = useState(true);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSeasons() {
      setLoadingSeasons(true);

      try {
        const response = await fetch("/api/seasons", {
          method: "GET",
          cache: "no-store",
        });

        const data = (await response.json().catch(() => null)) as SeasonsResponse | null;

        if (!response.ok) {
          throw new Error((data as { error?: string } | null)?.error ?? "Saisons konnten nicht geladen werden.");
        }

        if (!active || !data) {
          return;
        }

        const seasons = Array.isArray(data.seasons) ? data.seasons : [];
        setSeasonOptions(seasons);

        const preferred =
          seasons.find((season) => season.isActive) ??
          seasons[0] ??
          null;

        setSeasonId(preferred?.id ?? "");
      } catch (err) {
        if (!active) {
          return;
        }

        setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
      } finally {
        if (active) {
          setLoadingSeasons(false);
        }
      }
    }

    loadSeasons();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadTeams() {
      setLoadingTeams(true);

      try {
        const response = await fetch("/api/teams", {
          method: "GET",
          cache: "no-store",
        });

        const data = (await response.json().catch(() => null)) as TeamItem[] | { error?: string } | null;

        if (!response.ok) {
          throw new Error((data as { error?: string } | null)?.error ?? "Teams konnten nicht geladen werden.");
        }

        if (!active) {
          return;
        }

        const teams = Array.isArray(data) ? data : [];
        setTeamOptions(teams);

        const firstTeam = teams[0] ?? null;
        setTeamId((current) => current || firstTeam?.id || "");
      } catch (err) {
        if (!active) {
          return;
        }

        setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
      } finally {
        if (active) {
          setLoadingTeams(false);
        }
      }
    }

    loadTeams();

    return () => {
      active = false;
    };
  }, []);

  const selectedTeam = useMemo(() => {
    return teamOptions.find((team) => team.id === teamId) ?? null;
  }, [teamId, teamOptions]);

  const recurrenceWeekdayLabel = useMemo(() => {
    return formatWeekdayLabel(startAt);
  }, [startAt]);

  useEffect(() => {
    if (!selectedTeam) {
      return;
    }

    setTitle((current) => {
      if (!current || current === "Training") {
        return selectedTeam.name + " Training";
      }
      return current;
    });
  }, [selectedTeam]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "TRAINING",
          source: "MANUAL",
          seasonId,
          teamId,
          title,
          description: description || null,
          location: location || null,
          startAt,
          endAt: endAt || null,
          meetingTime: meetingTime || null,
          remarks: remarks || null,
          isRecurring,
          recurrenceUntil: isRecurring ? recurrenceUntil || null : null,
          websiteVisible,
          infoboardVisible,
          homepageVisible,
          wochenplanVisible,
          trainingsplanVisible,
          teamPageVisible,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error ?? "Training konnte nicht zur Prüfung eingereicht werden.");
      }

      const occurrenceCount =
        typeof data?.occurrenceCount === "number" && data.occurrenceCount > 0
          ? String(data.occurrenceCount)
          : "1";

      router.push("/dashboard/events?submitted=1&count=" + encodeURIComponent(occurrenceCount));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminSurfaceCard className="min-w-0 p-4 sm:p-6 [overflow-wrap:anywhere]">
      <form onSubmit={handleSubmit} className="space-y-6">
        <EventReviewNotice>
          Neue Trainings werden zuerst zur Prüfung eingereicht. Die Veröffentlichung erfolgt erst nach Freigabe.
        </EventReviewNotice>

        <div className="grid min-w-0 gap-x-5 gap-y-4 md:grid-cols-2 [&>*]:min-w-0 [&_input]:min-h-11 [&_select]:min-h-11 [&_select]:max-w-full">
          <label className="block space-y-2">
            <span className="fca-label">Saison</span>
            <select
              value={seasonId}
              onChange={(event) => setSeasonId(event.target.value)}
              className="fca-select"
              required
              disabled={loadingSeasons}
            >
              <option value="">
                {loadingSeasons ? "Saisons laden..." : "Bitte wählen"}
              </option>
              {seasonOptions.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.name}
                  {season.isActive ? " (aktuell)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-2">
            <span className="fca-label">Team</span>
            <select
              value={teamId}
              onChange={(event) => setTeamId(event.target.value)}
              className="fca-select"
              required
              disabled={loadingTeams}
            >
              <option value="">
                {loadingTeams ? "Teams laden..." : "Bitte wählen"}
              </option>
              {teamOptions.map((team) => (
                <option key={team.id} value={team.id}>
                  {formatTeamLabel(team)}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-2">
            <span className="fca-label">Titel</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="fca-input"
              required
            />
          </label>

          <label className="block space-y-2">
            <span className="fca-label">Ort</span>
            <input
              type="text"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              className="fca-input"
              placeholder="z. B. Sportplatz im Brüel"
            />
          </label>

          <fieldset className="min-w-0">
            <legend className="fca-label mb-2">Start</legend>
            <SceClockField withDate
              aria-label="Start"
              value={startAt}
              onChange={(clockText) => setStartAt(clockText)}
              className="fca-input"
              required
            />
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="fca-label mb-2">Ende</legend>
            <SceClockField withDate
              aria-label="Ende"
              value={endAt}
              onChange={(clockText) => setEndAt(clockText)}
              className="fca-input"
            />
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="fca-label mb-2">Treffpunkt Zeit</legend>
            <SceClockField withDate
              aria-label="Treffpunkt Zeit"
              value={meetingTime}
              onChange={(clockText) => setMeetingTime(clockText)}
              className="fca-input"
            />
          </fieldset>

          <div className="fca-section-card p-4">
            <p className="text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
              Team Kontext
            </p>
            <div className="mt-3 space-y-2 text-sm text-[var(--text-2)]">
              <p>{selectedTeam ? selectedTeam.name : "-"}</p>
              <p>{selectedTeam?.ageGroup ?? "-"}</p>
              <p>{selectedTeam?.genderGroup ?? "-"}</p>
            </div>
          </div>

          <div className="fca-section-card p-4 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                  Wiederholung
                </p>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  Optional: Training wöchentlich wiederholen, ähnlich wie in Outlook.
                </p>
              </div>

              <label
                htmlFor={recurrenceSwitchId}
                className="fca-toggle-row"
                {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.BINARY_SETTING_ROW]: "true" }}
              >
                <span className="fca-label">Serientermin</span>
                <SwitchThumb
                  id={recurrenceSwitchId}
                  checked={isRecurring}
                  onChange={setIsRecurring}
                  aria-label="Serientermin"
                />
              </label>
            </div>

            {isRecurring ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--text-2)]">
                  Wiederholt sich wöchentlich an <span className="font-semibold">{recurrenceWeekdayLabel}</span>.
                </div>

                <label className="block space-y-2">
                  <span className="fca-label">Serien-Enddatum</span>
                  <input
                    type="date"
                    value={recurrenceUntil}
                    onChange={(event) => setRecurrenceUntil(event.target.value)}
                    className="fca-input"
                    required={isRecurring}
                  />
                </label>
              </div>
            ) : null}
          </div>

          <label className="block space-y-2 md:col-span-2">
            <span className="fca-label">Beschreibung</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="fca-textarea min-h-[120px]"
            />
          </label>

          <label className="block space-y-2 md:col-span-2">
            <span className="fca-label">Bemerkungen</span>
            <input
              type="text"
              value={remarks}
              onChange={(event) => setRemarks(event.target.value)}
              className="fca-input"
            />
          </label>
        </div>

        <EventVisibilityFields>
          <Toggle label="Website sichtbar" value={websiteVisible} onChange={setWebsiteVisible} />
          <Toggle label="Infoboard sichtbar" value={infoboardVisible} onChange={setInfoboardVisible} />
          <Toggle label="Homepage sichtbar" value={homepageVisible} onChange={setHomepageVisible} />
          <Toggle label="Wochenplan sichtbar" value={wochenplanVisible} onChange={setWochenplanVisible} />
          <Toggle label="Trainingsplan sichtbar" value={trainingsplanVisible} onChange={setTrainingsplanVisible} />
          <Toggle label="Teamseite sichtbar" value={teamPageVisible} onChange={setTeamPageVisible} />
        </EventVisibilityFields>

        {error ? (
          <div role="alert" className="fca-status-box fca-status-box-error">{error}</div>
        ) : null}

        <EventFormActions>
          <button
            type="submit"
            disabled={
              submitting ||
              loadingSeasons ||
              loadingTeams ||
              !seasonId ||
              !teamId ||
              (isRecurring && !recurrenceUntil)
            }
            className="fca-button-primary"
          >
            {submitting ? "Wird zur Prüfung eingereicht..." : "Training zur Prüfung einreichen"}
          </button>

          <button
            type="button"
            onClick={() => router.push("/dashboard/events")}
            className="fca-button-secondary"
          >
            Abbrechen
          </button>
        </EventFormActions>
      </form>
    </AdminSurfaceCard>
  );
}

function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const switchId = useId();
  return (
    <div
      className="fca-toggle-row"
      {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.BINARY_SETTING_ROW]: "true" }}
    >
      <label htmlFor={switchId} className="fca-label cursor-pointer">
        {label}
      </label>
      <SwitchThumb
        id={switchId}
        checked={value}
        onChange={onChange}
        aria-label={label}
      />
    </div>
  );
}
