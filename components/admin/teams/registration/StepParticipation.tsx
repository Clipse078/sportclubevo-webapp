"use client";

import { Trophy, Star, Smile, MoreHorizontal } from "lucide-react";
import { TrainingSceIcon } from "@/components/icons/domain-sce-icon-components";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { cn } from "@/lib/cn";
import type { ParticipationType, WizardFormData } from "./types";
import { PARTICIPATION_TYPES } from "./types";

type Props = {
  participationType: WizardFormData["participationType"];
  onParticipationTypeChange: (value: ParticipationType) => void;
  tournamentOnly: boolean;
  standingsEnabled: boolean;
  onTournamentOnlyChange: (value: boolean) => void;
  onStandingsEnabledChange: (value: boolean) => void;
};

const TYPE_ICONS: Record<ParticipationType, React.ReactNode> = {
  COMPETITION: <Trophy className="h-5 w-5" />,
  TRAINING: <TrainingSceIcon className="h-5 w-5" />,
  DEVELOPMENT: <Star className="h-5 w-5" />,
  RECREATIONAL: <Smile className="h-5 w-5" />,
  OTHER: <MoreHorizontal className="h-5 w-5" /> };

/**
 * StepParticipation — Step 4 of the Team registration wizard (TEAM-CREATE-02).
 *
 * Select seasonal participation and the views available for the team.
 *
 * German UI. Provider-independent.
 */
export default function StepParticipation({
  participationType,
  onParticipationTypeChange,
  tournamentOnly,
  standingsEnabled,
  onTournamentOnlyChange,
  onStandingsEnabledChange,
}: Props) {
  return (
    <div
      className="space-y-3"
      role="group"
      aria-labelledby="participation-heading"
    >
      <p id="participation-heading" className="sr-only">
        Teilnahme und Sportangebot
      </p>

      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
      {PARTICIPATION_TYPES.map((type) => {
        const isSelected = participationType === type.value;
        const Icon = TYPE_ICONS[type.value];

        return (
          <label
            key={type.value}
            htmlFor={`participation-${type.value}`}
            className={cn(
              "flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-[var(--sce-primary)] focus-within:ring-offset-2",
              "transition-colors hover:bg-[var(--surface-2)]",
              isSelected
                ? "border-[var(--sce-primary)] bg-[color-mix(in_srgb,var(--sce-primary)_4%,transparent)]"
                : "border-[var(--border)] bg-[var(--surface)]",
            )}
          >
            {/* Icon */}
            <div
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                isSelected
                  ? "bg-[color-mix(in_srgb,var(--sce-primary)_12%,transparent)] text-[var(--sce-primary)]"
                  : "bg-[var(--surface-2)] text-[var(--text-3)]",
              )}
              aria-hidden="true"
            >
              {Icon}
            </div>

            {/* Content */}
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-sm font-semibold",
                  isSelected
                    ? "text-[var(--foreground)]"
                    : "text-[var(--text-2)]",
                )}
              >
                {type.label}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-2)]">
                {type.description}
              </p>
            </div>

            {/* Radio indicator */}
            <div className="mt-1 shrink-0">
              <input
                id={`participation-${type.value}`}
                type="radio"
                name="participationType"
                value={type.value}
                checked={isSelected}
                onChange={() => onParticipationTypeChange(type.value)}
                className="sr-only"
              />
              <div
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors",
                  isSelected
                    ? "border-[var(--sce-primary)]"
                    : "border-[var(--border-strong)]",
                )}
                aria-hidden="true"
              >
                {isSelected && (
                  <div className="h-2.5 w-2.5 rounded-full bg-[var(--sce-primary)]" />
                )}
              </div>
            </div>
          </label>
        );
      })}
      </div>
      <fieldset className="mt-5 min-w-0 space-y-2 rounded-xl border border-[var(--border)] px-4 pb-4 pt-2">
        <legend className="px-1 text-sm font-semibold">Sportangebot</legend>
        <SwitchToggle
          id="register-tournament-only"
          label="Turniere statt Einzelspiele"
          description="Blendet Einzelspiele, Resultate und Ranglisten im Team-Cockpit und auf der Teamseite aus."
          checked={tournamentOnly}
          onChange={onTournamentOnlyChange}
        />
        <SwitchToggle
          id="register-standings-enabled"
          label="Rangliste zulassen"
          description={
            tournamentOnly
              ? "Im Turniermodus ist die Rangliste ausgeblendet."
              : "Die Rangliste erscheint, wenn passende Ligadaten verfügbar sind."
          }
          checked={standingsEnabled && !tournamentOnly}
          disabled={tournamentOnly}
          onChange={onStandingsEnabledChange}
        />
      </fieldset>
    </div>
  );
}
