"use client";

import { useId, useState, useTransition } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import type { NotificationPreferenceDto } from "@/lib/notifications/preference-service";

const TYPE_LABELS: Record<string, string> = {
  SPONSOR_CONTRACT_EXPIRY: "Sponsoringvertrag läuft aus",
  TASK_ASSIGNED: "Neue Aufgabe",
  SUBTASK_ASSIGNED: "Neue Unteraufgabe",
  TASK_DUE_SOON: "Aufgabe bald fällig",
  TASK_OVERDUE: "Aufgabe überfällig",
  TASK_DEADLINE_CHANGED: "Frist geändert",
  TASK_REMINDER: "Aufgaben-Erinnerung",
  TASK_MENTION: "Erwähnung in Aufgabe",
  TASK_COMMENT: "Kommentar in Aufgabe",
  PARTICIPATION_REMINDER: "Teilnahme-Erinnerung",
  PARTICIPATION_OVERDUE: "Teilnahme-Antwort ausstehend",
  REQUIREMENT_ASSIGNED: "Neue Anforderung",
  REQUIREMENT_REMINDER: "Anforderungs-Erinnerung",
  REQUIREMENT_OVERDUE: "Anforderung überfällig",
  REQUIREMENT_CHANGED: "Anforderung geändert",
  REQUIREMENT_CANCELLED: "Anforderung aufgehoben",
  PLAYER_RELEASE_TARGETED: "Spielerfreigabe für dein Team",
};

type Props = {
  initialPreferences: NotificationPreferenceDto[];
};

function ChannelSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <SwitchThumb
      id={id}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      aria-label={label}
    />
  );
}

export default function NotificationPreferencesSection({ initialPreferences }: Props) {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function updatePreference(
    notificationType: string,
    patch: Partial<Pick<NotificationPreferenceDto, "inAppEnabled" | "emailEnabled">>,
  ) {
    const current = preferences.find((p) => p.notificationType === notificationType);
    if (!current) return;

    const next = {
      ...current,
      ...patch,
    };

    setPreferences((rows) =>
      rows.map((row) => (row.notificationType === notificationType ? next : row)),
    );

    startTransition(async () => {
      setMessage(null);
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!res.ok) {
        setMessage("Einstellungen konnten nicht gespeichert werden.");
        setPreferences(initialPreferences);
        return;
      }
      setMessage("Benachrichtigungseinstellungen gespeichert.");
    });
  }

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--sce-surface-standard)] p-4 sm:p-5">
      <h2 className="text-base font-semibold text-[var(--foreground)]">Benachrichtigungen</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Wähle, welche Updates zu Aufgaben du in der App und per E-Mail erhältst.
      </p>

      {message ? <p className="mt-3 text-sm text-[var(--text-2)]">{message}</p> : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-left text-[var(--muted)]">
              <th className="py-2 pr-1 sm:pr-4 font-medium">Ereignis</th>
              <th className="py-2 px-1 sm:px-4 font-medium whitespace-nowrap">In-App</th>
              <th className="py-2 pl-1 sm:pl-4 font-medium whitespace-nowrap">E-Mail</th>
            </tr>
          </thead>
          <tbody>
            {preferences.map((row) => (
              <tr key={row.notificationType} className="border-b border-[var(--border)] last:border-0">
                <td className="py-3 pr-1 sm:pr-4 font-medium text-[var(--foreground)]">
                  {TYPE_LABELS[row.notificationType] ?? row.notificationType}
                </td>
                <td className="py-3 px-1 sm:px-4">
                  <ChannelSwitch
                    checked={row.inAppEnabled}
                    disabled={pending}
                    label={`In-App für ${TYPE_LABELS[row.notificationType] ?? row.notificationType}`}
                    onChange={(inAppEnabled) =>
                      updatePreference(row.notificationType, { inAppEnabled })
                    }
                  />
                </td>
                <td className="py-3 pl-1 sm:pl-4">
                  <ChannelSwitch
                    checked={row.emailEnabled}
                    disabled={pending}
                    label={`E-Mail für ${TYPE_LABELS[row.notificationType] ?? row.notificationType}`}
                    onChange={(emailEnabled) =>
                      updatePreference(row.notificationType, { emailEnabled })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
