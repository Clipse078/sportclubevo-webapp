"use client";

import { AudienceChoiceList } from "./AudienceChoiceList";
import type { sponsorChoices } from "./sponsor-choices";

type Props = {
  choices: ReturnType<typeof sponsorChoices>;
  orgIds: string[];
  contactIds: string[];
  onOrgs: (ids: string[]) => void;
  onContacts?: (ids: string[]) => void;
  disabled: boolean;
};

export function SponsorAudienceFields({ choices, orgIds, contactIds, onOrgs, onContacts, disabled }: Props) {
  const saved = new Set(contactIds);
  return (
    <div className="min-w-0 space-y-3">
      <p className="text-sm text-[var(--text-2)]">
        Eine Organisation umfasst alle aktiven Kontakte.
        {onContacts && " Direkte Kontakte bleiben bei Abwahl der Organisation ausgewählt."}
      </p>
      <AudienceChoiceList label="Organisationen" options={choices.companies} selected={orgIds}
        change={onOrgs} limit={500} disabled={disabled} />
      {(onContacts || contactIds.length > 0) && (
        <AudienceChoiceList label={onContacts ? "Direkte Kontakte" : "Gespeicherte Kontakte (schreibgeschützt)"}
          contacts options={onContacts ? choices.contacts : choices.contacts.filter(row => saved.has(row.id))}
          selected={contactIds} change={onContacts ?? (() => {})} limit={500} disabled={disabled || !onContacts} />
      )}
    </div>
  );
}
